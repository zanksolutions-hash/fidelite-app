// Comptes : création des commerces et de leur responsable (super-admin), employés
// (responsable ou super-admin, pour le compte d'un commerce), mots de passe provisoires. Supabase Auth ne crée de compte qu'avec la clé
// secrète : c'est pour cela que ces opérations passent par ici et pas par le navigateur.
import { adminClient, audit, BusinessError, caller, fail, json, serve, type Caller } from "../_shared/http.ts";
import { credentialsEmail, firstError, MAX_STAFF, merchantInput, staffInput } from "../_shared/inputs.ts";
import { generatePassword } from "../_shared/passwords.ts";
import { sendMail } from "../_shared/mail.ts";
import { APP_NAME, APP_URL } from "../_shared/env.ts";

type Body = Record<string, unknown> & { action?: string };

serve(async (req) => {
  if (req.method !== "POST") return fail("Méthode non permise", "METHOD", 405);
  const me = await caller(req);
  if (!me) return fail("Session expirée : reconnectez-vous.", "AUTH", 401);
  const body = ((await req.json().catch(() => ({}))) ?? {}) as Body;
  const handlers: Record<string, (me: Caller, b: Body) => Promise<Response>> = {
    create_merchant: adminOnly(createMerchant),
    reset_owner: adminOnly(resetOwner),
    delete_merchant: adminOnly(deleteMerchant),
    create_staff: staffManager(createStaff),
    reset_staff: staffManager(resetStaff),
    delete_staff: staffManager(deleteStaff),
  };
  const h = handlers[String(body.action)];
  return h ? h(me, body) : fail("Action inconnue", "ACTION");
});

const adminOnly = (f: (me: Caller, b: Body) => Promise<Response>) => (me: Caller, b: Body) =>
  me.role === "super_admin" ? f(me, b) : Promise.resolve(fail("Accès refusé", "FORBIDDEN", 403));
/**
 * Employés : le responsable gère ceux de son commerce ; le super-admin ceux du commerce passé
 * en merchantId (à distance, depuis la fiche du commerçant).
 */
const staffManager = (f: (me: Caller, b: Body, merchantId: string) => Promise<Response>) => async (me: Caller, b: Body) => {
  if (me.role === "owner" && me.merchant_id && me.merchantActive) return f(me, b, me.merchant_id);
  if (me.role === "super_admin") {
    const id = uuid(b.merchantId);
    const { data } = id ? await db().from("merchants").select("id").eq("id", id).maybeSingle() : { data: null };
    return data ? f(me, b, data.id) : fail("Commerce introuvable.", "NOT_FOUND");
  }
  return fail("Accès refusé", "FORBIDDEN", 403);
};

const db = () => adminClient();
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

/** Crée le compte Auth et sa fiche profiles ; supprime le compte Auth si la fiche échoue. */
async function createAccount(p: { email: string; name: string; role: "owner" | "staff"; merchantId: string }) {
  const tempPassword = generatePassword();
  const { data, error } = await db().auth.admin.createUser({ email: p.email, password: tempPassword, email_confirm: true });
  if (error || !data.user) {
    if (/already|exists|registered/i.test(error?.message ?? "")) throw new BusinessError("Un compte existe déjà avec cet e-mail.", "EMAIL_TAKEN");
    throw error ?? new Error("createUser");
  }
  // L'identifiant prénom.nom est posé par la base (déclencheur profiles_username).
  const { data: row, error: e2 } = await db()
    .from("profiles")
    .insert({ id: data.user.id, email: p.email, name: p.name, role: p.role, merchant_id: p.merchantId, must_change_password: true })
    .select("username")
    .single();
  if (e2) {
    await db().auth.admin.deleteUser(data.user.id);
    if (e2.code === "23505") throw new BusinessError("Un compte existe déjà avec cet e-mail.", "EMAIL_TAKEN");
    throw e2;
  }
  return { userId: data.user.id, tempPassword, username: row.username as string };
}

/** Nouveau mot de passe provisoire : l'ancien ne marche plus, choix obligatoire à la connexion. */
async function newTempPassword(userId: string) {
  const tempPassword = generatePassword();
  const { error } = await db().auth.admin.updateUserById(userId, { password: tempPassword });
  if (error) throw error;
  await db().from("profiles").update({ must_change_password: true }).eq("id", userId);
  return tempPassword;
}

async function mailCredentials(merchantName: string, name: string, email: string, username: string, tempPassword: string) {
  return sendMail(credentialsEmail({ appName: APP_NAME(), appUrl: APP_URL(), merchantName, name, email, username, tempPassword }));
}

async function createMerchant(me: Caller, b: Body) {
  const parsed = merchantInput.safeParse(b);
  if (!parsed.success) return fail(firstError(parsed.error));
  const input = parsed.data;
  const { data: m, error } = await db()
    .from("merchants")
    .insert({ name: input.name, slug: input.slug, email: input.email, phone: input.phone || null })
    .select("id, name")
    .single();
  if (error) {
    if (error.code === "23505") return fail("Cette adresse de page (slug) est déjà utilisée.", "SLUG_TAKEN");
    throw error;
  }
  let account;
  try {
    account = await createAccount({ email: input.ownerEmail, name: input.ownerName, role: "owner", merchantId: m.id });
  } catch (e) {
    await db().from("merchants").delete().eq("id", m.id);
    throw e;
  }
  await audit({ action: "merchant.create", actorId: me.id, merchantId: m.id, targetType: "Merchant", targetId: m.id, details: { name: m.name, slug: input.slug } });
  const mailed = await mailCredentials(m.name, input.ownerName, input.ownerEmail, account.username, account.tempPassword);
  return json({ ok: true, merchantId: m.id, email: input.ownerEmail, username: account.username, tempPassword: account.tempPassword, mailed });
}

async function resetOwner(me: Caller, b: Body) {
  const merchantId = uuid(b.merchantId);
  if (!merchantId) return fail("Commerce introuvable.", "NOT_FOUND");
  const { data: owner } = await db()
    .from("profiles")
    .select("id, name, email, username, merchants(name)")
    .eq("merchant_id", merchantId)
    .eq("role", "owner")
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!owner) return fail("Ce commerce n'a pas de responsable.", "NOT_FOUND");
  const tempPassword = await newTempPassword(owner.id);
  await audit({ action: "merchant.reset_password", actorId: me.id, merchantId, targetType: "User", targetId: owner.id });
  const merchantName = (owner as unknown as { merchants: { name: string } }).merchants.name;
  const mailed = await mailCredentials(merchantName, owner.name, owner.email, owner.username, tempPassword);
  return json({ ok: true, email: owner.email, username: owner.username, tempPassword, mailed });
}

/** Suppression définitive : comptes Auth, images, puis le commerce (cascade sur le reste). Le journal reste. */
async function deleteMerchant(me: Caller, b: Body) {
  const merchantId = uuid(b.merchantId);
  if (!merchantId) return fail("Commerce introuvable.", "NOT_FOUND");
  const { data: m } = await db().from("merchants").select("id, name, slug").eq("id", merchantId).maybeSingle();
  if (!m) return fail("Commerce introuvable.", "NOT_FOUND");
  // Confirmation : il faut retaper l'adresse (slug) du commerce.
  if (String(b.confirm ?? "").trim() !== m.slug) return fail(`Tapez « ${m.slug} » pour confirmer.`, "CONFIRM");
  const [{ count: customers }, { count: cards }] = await Promise.all([
    db().from("customers").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId),
    db().from("cards").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId),
  ]);
  await audit({ action: "merchant.delete", actorId: me.id, merchantId, targetType: "Merchant", targetId: merchantId, details: { name: m.name, slug: m.slug, customers, cards } });
  const { data: users } = await db().from("profiles").select("id").eq("merchant_id", merchantId);
  for (const u of users ?? []) await db().auth.admin.deleteUser(u.id);
  const { data: files } = await db().storage.from("images").list(merchantId, { limit: 1000 });
  if (files?.length) await db().storage.from("images").remove(files.map((f) => `${merchantId}/${f.name}`));
  const { error } = await db().from("merchants").delete().eq("id", merchantId);
  if (error) throw error;
  return json({ ok: true });
}

async function createStaff(me: Caller, b: Body, merchantId: string) {
  const parsed = staffInput.safeParse(b);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { count } = await db().from("profiles").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId).eq("role", "staff");
  if ((count ?? 0) >= MAX_STAFF) return fail(`${MAX_STAFF} employés au plus.`, "LIMIT");
  const { userId, tempPassword, username } = await createAccount({ ...parsed.data, role: "staff", merchantId });
  await audit({ action: "staff.create", actorId: me.id, merchantId, targetType: "User", targetId: userId, details: { name: parsed.data.name } });
  // Créé par le super-admin : l'employé reçoit ses accès par e-mail.
  let mailed = false;
  if (me.role === "super_admin") {
    const { data: m } = await db().from("merchants").select("name").eq("id", merchantId).single();
    mailed = await mailCredentials(m!.name, parsed.data.name, parsed.data.email, username, tempPassword);
  }
  return json({ ok: true, userId, email: parsed.data.email, username, tempPassword, mailed });
}

async function staffOf(merchantId: string, b: Body) {
  const id = uuid(b.userId);
  if (!id) return null;
  const { data } = await db().from("profiles").select("id, email, username").eq("id", id).eq("merchant_id", merchantId).eq("role", "staff").maybeSingle();
  return data;
}

async function resetStaff(me: Caller, b: Body, merchantId: string) {
  const staff = await staffOf(merchantId, b);
  if (!staff) return fail("Employé introuvable.", "NOT_FOUND");
  const tempPassword = await newTempPassword(staff.id);
  await audit({ action: "staff.reset_password", actorId: me.id, merchantId, targetType: "User", targetId: staff.id });
  return json({ ok: true, email: staff.email, username: staff.username, tempPassword });
}

async function deleteStaff(me: Caller, b: Body, merchantId: string) {
  const staff = await staffOf(merchantId, b);
  if (!staff) return fail("Employé introuvable.", "NOT_FOUND");
  await audit({ action: "staff.delete", actorId: me.id, merchantId, targetType: "User", targetId: staff.id });
  const { error } = await db().auth.admin.deleteUser(staff.id);
  if (error) throw error;
  return json({ ok: true });
}

import { beforeAll, describe, expect, it } from "vitest";
import { as, db, rpc, seed } from "./db";

let s: Awaited<ReturnType<typeof seed>>;
beforeAll(async () => {
  s = await seed();
});

const lastScanAgo = async (cardId: string, seconds: number) =>
  (await db()).query("update public.cards set last_scan_at = now() - make_interval(secs => $2) where id = $1", [cardId, seconds]);

describe("scan", () => {
  it("lecture d'une carte de son commerce, refus d'une carte d'un autre", async () => {
    const r = await rpc(s.a.staff, "scan_lookup", [s.a.card.serial]);
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ firstName: "Léa", balance: 0, threshold: 3, rewardReady: false, recentSeconds: null });
    expect(await rpc(s.a.staff, "scan_lookup", [s.b.card.serial])).toEqual({ ok: false, code: "NOT_FOUND" });
    expect(await rpc(s.a.staff, "scan_lookup", ["pas un code!"])).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("tampons jusqu'à la récompense, double scan, carte pleine, récompense", async () => {
    const r1 = await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "stamp", null, s.a.location, false]);
    expect(r1).toMatchObject({ ok: true, data: { delta: 1, balance: 1, rewardReady: false } });
    // Moins de 10 s après : confirmation demandée
    expect(await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "stamp", null, null, false])).toEqual({ ok: false, code: "DUPLICATE" });
    expect((await rpc(s.a.staff, "scan_lookup", [s.a.card.serial])).data?.recentSeconds).toBeGreaterThan(0);
    expect(await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "stamp", null, null, true])).toMatchObject({ ok: true, data: { balance: 2 } });
    await lastScanAgo(s.a.card.id, 11);
    expect(await rpc(s.a.owner, "scan_apply", [s.a.card.serial, "stamp", null, null, false])).toMatchObject({ ok: true, data: { balance: 3, rewardReady: true } });
    await lastScanAgo(s.a.card.id, 11);
    expect(await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "stamp", null, null, false])).toEqual({ ok: false, code: "FULL" });
    expect(await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "points", 5, null, false])).toEqual({ ok: false, code: "WRONG_TYPE" });
    expect(await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "reward", null, null, true])).toMatchObject({ ok: true, data: { delta: -3, balance: 0 } });
    expect(await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "reward", null, null, true])).toEqual({ ok: false, code: "NOT_ENOUGH" });

    const tx = await as<{ type: string; author_id: string; location_id: string | null }>(s.a.owner, "select type, author_id, location_id from public.transactions where card_id = $1 order by created_at", [s.a.card.id]);
    expect(tx.map((t) => t.type)).toEqual(["stamp", "stamp", "stamp", "reward"]);
    expect(tx[0]).toMatchObject({ author_id: s.a.staff.id, location_id: s.a.location });
    const [{ rewards_redeemed }] = await as<{ rewards_redeemed: number }>(s.a.owner, "select rewards_redeemed from public.cards where id = $1", [s.a.card.id]);
    expect(rewards_redeemed).toBe(1);
  });

  it("file Wallet : une entrée par passage, récompense atteinte signalée", async () => {
    const { rows } = await (await db()).query("select reward_reached from private.wallet_queue where card_id = $1 order by id", [s.a.card.id]);
    expect(rows.map((r) => r.reward_reached)).toEqual([false, false, true, false]);
  });

  it("points selon le montant, arrondis vers le bas", async () => {
    expect(await rpc(s.b.staff, "scan_apply", [s.b.card.serial, "points", 12.5, null, false])).toMatchObject({ ok: true, data: { delta: 12, balance: 12 } });
    const [t] = await as<{ note: string }>(s.b.owner, "select note from public.transactions where card_id = $1", [s.b.card.id]);
    expect(t.note).toBe("12,50 €");
    for (const v of [0, -3, 20000, 0.4]) expect(await rpc(s.b.staff, "scan_apply", [s.b.card.serial, "points", v, null, true])).toEqual({ ok: false, code: "INVALID_AMOUNT" });
  });

  it("point de vente d'un autre commerce ignoré", async () => {
    await lastScanAgo(s.b.card.id, 11);
    await rpc(s.b.staff, "scan_apply", [s.b.card.serial, "points", 3, s.a.location, false]);
    const [t] = await as<{ location_id: string | null }>(s.b.owner, "select location_id from public.transactions where card_id = $1 order by created_at desc limit 1", [s.b.card.id]);
    expect(t.location_id).toBeNull();
  });

  it("un employé d'un commerce ne scanne pas la carte d'un autre", async () => {
    expect(await rpc(s.a.staff, "scan_apply", [s.b.card.serial, "stamp", null, null, true])).toEqual({ ok: false, code: "NOT_FOUND" });
    expect(await rpc(s.b.staff, "scan_apply", [s.a.card.serial, "points", 10, null, true])).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("anonyme et super-admin ne scannent pas", async () => {
    await expect(rpc("anon", "scan_apply", [s.a.card.serial, "stamp", null, null, true])).rejects.toThrow(/permission denied/);
    await expect(rpc(s.admin, "scan_apply", [s.a.card.serial, "stamp", null, null, true])).rejects.toThrow(/FORBIDDEN/);
  });

  it("deux scans simultanés de la même carte : un seul ajout", async () => {
    const { Client } = await import("pg");
    const url = (await db()) as unknown as { connectionParameters: { host: string; port: number; user: string; database: string } };
    const conn = async () => {
      const c = new Client({ ...url.connectionParameters, password: "postgres" });
      await c.connect();
      await c.query("begin; set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: s.a.staff.id })]);
      return c;
    };
    await lastScanAgo(s.a.card.id, 11);
    const [c1, c2] = [await conn(), await conn()];
    const r1 = await c1.query("select public.scan_apply($1, 'stamp') as r", [s.a.card.serial]);
    const p2 = c2.query("select public.scan_apply($1, 'stamp') as r", [s.a.card.serial]); // attend le verrou de c1
    await c1.query("commit");
    const r2 = await p2;
    await c2.query("commit");
    await c1.end();
    await c2.end();
    expect(r1.rows[0].r.ok).toBe(true);
    expect(r2.rows[0].r).toEqual({ ok: false, code: "DUPLICATE" });
  });

  it("60 scans par minute et par compte", async () => {
    const c = await db();
    await c.query("delete from private.rate_hits");
    await c.query("insert into private.rate_hits (key, window_start, hits) values ($1, to_timestamp(floor(extract(epoch from now()) / 60) * 60), 60)", [`scan:${s.b.staff.id}`]);
    expect(await rpc(s.b.staff, "scan_apply", [s.b.card.serial, "points", 1, null, true])).toEqual({ ok: false, code: "RATE" });
    expect(await rpc(s.b.owner, "scan_apply", [s.b.card.serial, "points", 1, null, true])).toMatchObject({ ok: true });
  });
});

describe("correction du solde", () => {
  it("responsable seulement, motif obligatoire, journalisée", async () => {
    await expect(rpc(s.a.staff, "correct_balance", [s.a.card.id, 2, "Oubli"])).rejects.toThrow(/FORBIDDEN/);
    expect(await rpc(s.a.owner, "correct_balance", [s.a.card.id, 2, " "])).toEqual({ ok: false, code: "NOTE" });
    expect(await rpc(s.a.owner, "correct_balance", [s.a.card.id, 9, "Oubli de tampon"])).toEqual({ ok: false, code: "RANGE" });
    expect(await rpc(s.a.owner, "correct_balance", [s.b.card.id, 2, "Oubli de tampon"])).toEqual({ ok: false, code: "NOT_FOUND" });
    const before = (await as<{ balance: number }>(s.a.owner, "select balance from public.cards where id = $1", [s.a.card.id]))[0].balance;
    expect(await rpc(s.a.owner, "correct_balance", [s.a.card.id, before, "Oubli de tampon"])).toEqual({ ok: false, code: "SAME" });
    expect(await rpc(s.a.owner, "correct_balance", [s.a.card.id, 2, "Oubli de tampon"])).toEqual({ ok: true, data: { balance: 2 } });
    const [t] = await as<{ type: string; delta: number; note: string }>(s.a.owner, "select type, delta, note from public.transactions where card_id = $1 order by created_at desc limit 1", [s.a.card.id]);
    expect(t).toEqual({ type: "correction", delta: 2 - before, note: "Oubli de tampon" });
    expect(await as(s.admin, "select 1 from public.audit_logs where action = 'card.correct' and target_id = $1", [s.a.card.id])).toHaveLength(1);
  });
});

describe("abonnement", () => {
  it("essai de 7 jours créé avec le commerce", async () => {
    const [sub] = await as<{ days: number }>(s.a.owner, "select extract(day from trial_ends_at - m.created_at)::int as days from public.subscriptions join public.merchants m on m.id = merchant_id");
    expect(sub.days).toBe(7);
  });

  it("virement : prolonge la fin d'accès d'un mois (fin de mois respectée)", async () => {
    const c = await db();
    await c.query("update public.subscriptions set trial_ends_at = '2027-01-31T00:00:00Z', paid_until = null where merchant_id = $1", [s.a.id]);
    const r = await rpc(s.admin, "record_payment", [s.a.id, 1470, "2026-12-11", "monthly", null, "Virement BE"]);
    expect(r).toMatchObject({ ok: true, data: { periodEnd: "2027-02-28" } });
    const r2 = await rpc(s.admin, "record_payment", [s.a.id, 16170, "2026-12-12", "yearly", null, null]);
    expect(r2.data?.periodEnd).toBe("2028-02-28");
    expect(await as(s.a.owner, "select amount_cents from public.payments order by amount_cents")).toEqual([{ amount_cents: 1470 }, { amount_cents: 16170 }]);
  });

  it("commerce en lecture seule : virement compté depuis le jour du paiement", async () => {
    const c = await db();
    await c.query("update public.subscriptions set trial_ends_at = now() - interval '30 days', paid_until = null where merchant_id = $1", [s.b.id]);
    const today = new Date().toISOString().slice(0, 10);
    const r = await rpc(s.admin, "record_payment", [s.b.id, 1470, today, "monthly", null, null]);
    const expected = new Date(`${today}T00:00:00Z`);
    expected.setUTCMonth(expected.getUTCMonth() + 1);
    expect(r.data?.periodEnd).toBe(expected.toISOString().slice(0, 10));
  });

  it("lecture seule après 14 jours de grâce : scan, programme, points de vente, inscription bloqués", async () => {
    const c = await db();
    await c.query("update public.subscriptions set trial_ends_at = now() - interval '15 days', paid_until = null where merchant_id = $1", [s.b.id]);
    expect(await rpc(s.b.staff, "scan_apply", [s.b.card.serial, "points", 5, null, true])).toEqual({ ok: false, code: "READONLY" });
    expect(await rpc(s.b.owner, "correct_balance", [s.b.card.id, 1, "Oubli de points"])).toEqual({ ok: false, code: "READONLY" });
    expect(await as(s.b.owner, "update public.programs set name = 'Bloqué' returning 1")).toHaveLength(0);
    await expect(as(s.b.owner, "insert into public.locations (merchant_id, name, address) values ($1, 'X', 'Y')", [s.b.id])).rejects.toThrow(/row-level security/);
    expect(await rpc("service", "signup_customer", [s.b.slug, "Max", null])).toEqual({ ok: false, code: "READONLY" });
    // Encore lisible
    expect(await as(s.b.owner, "select 1 from public.cards")).toHaveLength(1);
    expect((await rpc(s.b.staff, "scan_lookup", [s.b.card.serial])).ok).toBe(true);
    // Pendant la grâce : tout marche
    await c.query("update public.subscriptions set trial_ends_at = now() - interval '13 days' where merchant_id = $1", [s.b.id]);
    expect((await rpc(s.b.owner, "scan_apply", [s.b.card.serial, "points", 5, null, true])).ok).toBe(true);
  });

  it("dates corrigées par le super-admin, journalisées", async () => {
    await rpc(s.admin, "set_billing_dates", [s.b.id, "2027-06-30", null]);
    const [sub] = await as<{ d: string }>(s.b.owner, "select to_char(trial_ends_at at time zone 'UTC', 'YYYY-MM-DD') as d from public.subscriptions");
    expect(sub.d).toBe("2027-06-30");
    expect(await as(s.admin, "select 1 from public.audit_logs where action = 'billing.dates' and merchant_id = $1", [s.b.id])).toHaveLength(1);
  });
});

describe("pages publiques", () => {
  it("programme public : rien de privé", async () => {
    const r = await rpc<Record<string, unknown>>("anon", "public_program", [s.a.slug]);
    expect(r).toMatchObject({ merchant: { name: `Commerce ${s.a.slug}` }, open: true, program: { type: "stamps" } });
    expect(JSON.stringify(r)).not.toMatch(/exemple\.test/);
    expect(await rpc("anon", "public_program", ["inconnu"])).toBeNull();
  });

  it("carte par jeton privé, pas par serial", async () => {
    const r = await rpc<Record<string, unknown>>("anon", "card_by_token", [s.a.card.apple_auth_token]);
    expect(r).toMatchObject({ firstName: "Léa", serial: s.a.card.serial });
    expect(await rpc("anon", "card_by_token", [s.a.card.serial])).toBeNull();
    expect(await rpc("anon", "card_by_token", ["x"])).toBeNull();
  });

  it("inscription : nouvelle carte, puis même e-mail = carte existante", async () => {
    const r = await rpc("service", "signup_customer", [s.a.slug, " Max ", "MAX@Exemple.test"]);
    expect(r).toMatchObject({ ok: true, data: { existing: false, email: "max@exemple.test" } });
    const again = await rpc("service", "signup_customer", [s.a.slug, "Max", "max@exemple.test"]);
    expect(again).toMatchObject({ ok: true, data: { existing: true, token: r.data?.token } });
    expect(await rpc("service", "signup_customer", [s.a.slug, "", null])).toEqual({ ok: false, code: "FIRST_NAME" });
    expect(await rpc("service", "signup_customer", [s.a.slug, "Max", "pas-un-email"])).toEqual({ ok: false, code: "EMAIL" });
    const sans = await rpc("service", "signup_customer", [s.a.slug, "Sans e-mail", null]);
    expect(sans.data?.existing).toBe(false);
  });

  it("récupération par e-mail : seulement les cartes de ce commerce", async () => {
    const r = await rpc<{ tokens: string[] }>("service", "cards_for_email", [s.a.slug, `lea.${s.b.slug}@exemple.test`]);
    expect(r.tokens).toEqual([]);
    const r2 = await rpc<{ tokens: string[] }>("service", "cards_for_email", [s.a.slug, `LEA.${s.a.slug}@exemple.test`]);
    expect(r2.tokens).toEqual([s.a.card.apple_auth_token]);
  });

  it("effacement : client, cartes et passages supprimés", async () => {
    const r = await rpc("service", "signup_customer", [s.a.slug, "Zoé", null]);
    const token = r.data?.token as string;
    expect(await rpc("service", "delete_card_data", [token])).toMatchObject({ ok: true, data: { merchantId: s.a.id } });
    expect(await rpc("anon", "card_by_token", [token])).toBeNull();
    expect(await as(s.a.owner, "select 1 from public.customers where first_name = 'Zoé'")).toHaveLength(0);
  });
});

describe("images", () => {
  it("le responsable dépose dans le dossier de son commerce seulement", async () => {
    await as(s.a.owner, "insert into storage.objects (bucket_id, name) values ('images', $1)", [`${s.a.id}/logo-1.png`]);
    await expect(as(s.a.owner, "insert into storage.objects (bucket_id, name) values ('images', $1)", [`${s.b.id}/logo-1.png`])).rejects.toThrow(/row-level security/);
    await expect(as(s.a.staff, "insert into storage.objects (bucket_id, name) values ('images', $1)", [`${s.a.id}/logo-2.png`])).rejects.toThrow(/row-level security/);
    await expect(as(s.a.owner, "insert into storage.objects (bucket_id, name) values ('images', 'logo.png')")).rejects.toThrow(/row-level security/);
    await expect(as("anon", "insert into storage.objects (bucket_id, name) values ('images', $1)", [`${s.a.id}/x.png`])).rejects.toThrow(/row-level security/);
    expect(await as(s.a.owner, "delete from storage.objects where name like $1 returning 1", [`${s.b.id}/%`])).toHaveLength(0);
  });

  it("chemins d'images du programme limités au dossier du commerce", async () => {
    await expect(as(s.a.owner, "update public.programs set logo_path = $1", [`${s.b.id}/logo-1.png`])).rejects.toThrow(/check constraint/);
  });
});

describe("mot de passe", () => {
  it("password_changed ne touche que son propre profil", async () => {
    await rpc(s.a.staff, "password_changed");
    const rows = await as<{ id: string; must_change_password: boolean }>(s.a.owner, "select id, must_change_password from public.profiles order by id");
    expect(rows.find((r) => r.id === s.a.staff.id)?.must_change_password).toBe(false);
    expect(rows.find((r) => r.id === s.a.owner.id)?.must_change_password).toBe(true);
  });
});

describe("inscription au comptoir", () => {
  it("QR à usage unique : tampon offert, prénom visible par le commerce seulement", async () => {
    const start = await rpc(s.a.staff, "counter_start");
    expect(start).toMatchObject({ ok: true, data: { slug: s.a.slug } });
    const token = start.data?.token as string;
    expect(await rpc(s.a.owner, "counter_status", [token])).toMatchObject({ ok: true, data: { used: false, expired: false } });
    expect(await rpc(s.b.owner, "counter_status", [token])).toEqual({ ok: false, code: "NOT_FOUND" });

    const r = await rpc("service", "signup_customer", [s.a.slug, "Inès", null, token]);
    expect(r).toMatchObject({ ok: true, data: { existing: false, welcome: true } });
    const [card] = await as<{ balance: number }>("service", "select balance from public.cards where apple_auth_token = $1", [r.data?.token]);
    expect(card.balance).toBe(1);
    expect(await rpc(s.a.owner, "counter_status", [token])).toMatchObject({ ok: true, data: { used: true, firstName: "Inès", existing: false } });
    expect(await rpc(s.a.owner, "merchant_today")).toMatchObject({ customers: expect.any(Number), visits: expect.any(Number) });

    // Déjà utilisé : nouvelle carte, mais sans tampon offert
    const again = await rpc("service", "signup_customer", [s.a.slug, "Paul", null, token]);
    expect(again.data?.welcome).toBe(false);
    // QR d'un autre commerce : ignoré
    const other = (await rpc(s.b.owner, "counter_start")).data?.token as string;
    expect((await rpc("service", "signup_customer", [s.a.slug, "Hugo", null, other])).data?.welcome).toBe(false);
    // Programme à points : inscription par le QR, sans point offert
    const pts = await rpc("service", "signup_customer", [s.b.slug, "Nora", null, other]);
    expect(pts.data?.welcome).toBe(false);
    expect(await rpc(s.b.owner, "counter_status", [other])).toMatchObject({ data: { used: true, firstName: "Nora" } });
  });

  it("QR expiré : ignoré", async () => {
    const token = (await rpc(s.a.owner, "counter_start")).data?.token as string;
    await (await db()).query("update private.counter_tokens set expires_at = now() - interval '1 second' where token = $1", [token]);
    expect(await rpc(s.a.owner, "counter_status", [token])).toMatchObject({ data: { used: false, expired: true } });
    expect((await rpc("service", "signup_customer", [s.a.slug, "Tom", null, token])).data?.welcome).toBe(false);
  });

  it("e-mail déjà inscrit : la tablette le sait", async () => {
    const token = (await rpc(s.a.owner, "counter_start")).data?.token as string;
    await rpc("service", "signup_customer", [s.a.slug, "Eva", "eva@exemple.test"]);
    expect((await rpc("service", "signup_customer", [s.a.slug, "Eva", "eva@exemple.test", token])).data?.existing).toBe(true);
    expect(await rpc(s.a.owner, "counter_status", [token])).toMatchObject({ data: { used: true, existing: true } });
  });

  it("refusé sans compte de commerce", async () => {
    await expect(rpc("anon", "counter_start")).rejects.toThrow();
  });
});

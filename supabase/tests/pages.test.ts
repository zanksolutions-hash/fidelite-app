import { beforeAll, describe, expect, it } from "vitest";
import { as, db, rpc, seed } from "./db";

let s: Awaited<ReturnType<typeof seed>>;
beforeAll(async () => {
  s = await seed();
});

describe("tableau de bord", () => {
  it("chiffres de son commerce seulement, responsable seulement", async () => {
    await rpc(s.a.staff, "scan_apply", [s.a.card.serial, "stamp", null, null, false]);
    const st = await rpc<Record<string, unknown>>(s.a.owner, "merchant_stats", []);
    expect(st.customers).toBe(1);
    expect(st.visits30).toBe(1);
    expect(st.locations).toBe(1);
    expect(Object.values(st.days as Record<string, number>)).toEqual([1]);
    const other = await rpc<Record<string, unknown>>(s.b.owner, "merchant_stats", []);
    expect(other.visits30).toBe(0);
    await expect(rpc(s.a.staff, "merchant_stats", [])).rejects.toThrow(/FORBIDDEN/);
    await expect(rpc("anon", "merchant_stats", [])).rejects.toThrow();
  });
});

describe("clients", () => {
  it("liste, recherche (jokers neutralisés), fiche de son commerce seulement", async () => {
    const all = await rpc<{ total: number; rows: { first_name: string; card_id: string }[] }>(s.a.owner, "list_clients", [null, false, 1]);
    expect(all.total).toBe(1);
    expect(all.rows[0].first_name).toBe("Léa");
    expect((await rpc<{ total: number }>(s.a.owner, "list_clients", ["lé", false, 1])).total).toBe(1);
    expect((await rpc<{ total: number }>(s.a.owner, "list_clients", ["%", false, 1])).total).toBe(0);
    const d = await rpc(s.a.owner, "client_detail", [s.a.customer]);
    expect(d.ok).toBe(true);
    expect(JSON.stringify(d)).not.toContain(s.a.card.apple_auth_token);
    expect((await rpc(s.b.owner, "client_detail", [s.a.customer])).code).toBe("NOT_FOUND");
    const tx = await rpc<unknown[]>(s.a.owner, "export_transactions", []);
    expect(tx.length).toBeGreaterThan(0);
    expect((await rpc<unknown[]>(s.b.owner, "export_transactions", [])).length).toBe(0);
  });
});

describe("actus", () => {
  it("limite par 24 h, cartes Apple à recharger", async () => {
    const c = await db();
    await c.query("update public.programs set news_daily_limit = 1 where merchant_id = $1", [s.b.id]);
    const before = (await c.query("select updated_at from public.cards where id = $1", [s.b.card.id])).rows[0].updated_at;
    expect((await rpc(s.b.owner, "create_news", ["  Fermé   lundi  "])).ok).toBe(true);
    const [n] = (await c.query("select body from public.news where merchant_id = $1", [s.b.id])).rows;
    expect(n.body).toBe("Fermé lundi");
    const after = (await c.query("select updated_at from public.cards where id = $1", [s.b.card.id])).rows[0].updated_at;
    expect(after.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect((await rpc(s.b.owner, "create_news", ["Encore une"])).code).toBe("NEWS_LIMIT");
    const q = await rpc<{ left: number; next_at: string }>(s.b.owner, "news_quota", []);
    expect(q.left).toBe(0);
    expect(q.next_at).toBeTruthy();
    await expect(rpc(s.b.staff, "create_news", ["Non"])).rejects.toThrow(/FORBIDDEN/);
  });
});

describe("version des cartes et file Wallet", () => {
  it("platform ne change pas la version, le solde oui ; file prise par service_role seulement", async () => {
    const c = await db();
    const v0 = (await c.query("select updated_at from public.cards where id = $1", [s.a.card.id])).rows[0].updated_at;
    await c.query("update public.cards set platform = 'apple' where id = $1", [s.a.card.id]);
    const v1 = (await c.query("select updated_at from public.cards where id = $1", [s.a.card.id])).rows[0].updated_at;
    expect(v1.getTime()).toBe(v0.getTime());
    await expect(rpc(s.a.owner, "wallet_take", [s.a.id])).rejects.toThrow();
    await rpc(s.a.owner, "queue_merchant_refresh", []);
    const taken = await rpc<{ merchant_id: string; all: boolean; cards: string[] }[]>("service", "wallet_take", [s.a.id]);
    expect(taken).toHaveLength(1);
    expect(taken[0].all).toBe(true);
    expect(await rpc("service", "wallet_take", [s.a.id])).toEqual([]);
    const v2 = (await as<{ updated_at: Date }>("service", "select updated_at from public.cards where id = $1", [s.a.card.id]))[0].updated_at;
    expect(v2.getTime()).toBeGreaterThan(v1.getTime());
  });
});

describe("pages de l'étape 3", () => {
  it("export clients du commerce seulement, journalisé", async () => {
    const rows = await rpc<{ id: string }[]>(s.a.owner, "export_clients", []);
    expect(rows.map((r) => r.id)).toEqual([s.a.customer]);
    expect((await rpc<{ id: string }[]>(s.b.owner, "export_clients", [])).some((r) => r.id === s.a.customer)).toBe(false);
    const c = await db();
    expect((await c.query("select count(*)::int as n from public.audit_logs where merchant_id = $1 and action = 'export.clients'", [s.a.id])).rows[0].n).toBe(1);
    await expect(rpc(s.a.staff, "export_clients", [])).rejects.toThrow(/FORBIDDEN/);
  });

  it("admin : vue d'ensemble et fiche, refusées aux commerçants", async () => {
    const o = await rpc<{ merchants: { id: string }[] }>(s.admin, "admin_overview", []);
    expect(o.merchants.map((m) => m.id)).toEqual(expect.arrayContaining([s.a.id, s.b.id]));
    const m = await rpc<{ slug: string; users: unknown[]; logs: unknown[] }>(s.admin, "admin_merchant", [s.a.id]);
    expect(m.users.length).toBe(2);
    await expect(rpc(s.a.owner, "admin_overview", [])).rejects.toThrow();
    await expect(rpc(s.a.owner, "admin_merchant", [s.b.id])).rejects.toThrow();
  });

  it("identifiant prénom.nom : sans accents, unique, connexion seulement avec le bon mot de passe", async () => {
    const c = await db();
    const add = async (name: string) => {
      const [u] = (await c.query("insert into auth.users (email, encrypted_password) values ($1, extensions.crypt('secret-123', extensions.gen_salt('bf'))) returning id", [`${crypto.randomUUID()}@exemple.test`])).rows;
      const [p] = (await c.query("insert into public.profiles (id, email, name, role, merchant_id) select id, email, $2, 'staff', $3 from auth.users where id = $1 returning username, email", [u.id, name, s.a.id])).rows;
      return p as { username: string; email: string };
    };
    const one = await add("Léa Dubois-Hénin");
    const two = await add("Léa Dubois-Hénin");
    expect(one.username).toBe("lea.dubois-henin");
    expect(two.username).toBe("lea.dubois-henin2");
    const login = async (u: string, pw: string) => (await c.query("select public.login_email($1, $2) as e", [u, pw])).rows[0].e;
    expect(await login("Lea.Dubois-Henin", "secret-123")).toBe(one.email);
    expect(await login("lea.dubois-henin", "mauvais")).toBeNull();
    expect(await login("personne.inconnue", "secret-123")).toBeNull();
    await expect(rpc(s.a.owner, "login_email", ["lea.dubois-henin", "secret-123"])).rejects.toThrow();
  });

  it("CRM admin : tableau de bord, utilisation, notes, journal ; refusés aux commerçants", async () => {
    const d = await rpc<{ merchants: { id: string; scans30: number }[]; days: { day: string; scans: number }[] }>(s.admin, "admin_dashboard", []);
    expect(d.days).toHaveLength(30);
    expect(d.merchants.map((m) => m.id)).toEqual(expect.arrayContaining([s.a.id, s.b.id]));
    expect(await rpc(s.admin, "admin_add_note", [s.a.id, "Appelé, très content."])).toMatchObject({ ok: true });
    const u = await rpc<{ notes: { id: string; body: string }[]; days: unknown[] }>(s.admin, "admin_merchant_usage", [s.a.id]);
    expect(u.notes[0].body).toBe("Appelé, très content.");
    expect(u.days).toHaveLength(30);
    await rpc(s.a.owner, "track_login", []);
    const j = await rpc<{ action: string; merchant_id: string }[]>(s.admin, "admin_journal", [s.a.id, null]);
    expect(j.some((l) => l.action === "user.login")).toBe(true);
    expect(j.every((l) => l.merchant_id === s.a.id)).toBe(true);
    await rpc(s.admin, "admin_delete_note", [u.notes[0].id]);
    for (const fn of ["admin_dashboard", "admin_journal"]) await expect(rpc(s.a.owner, fn, fn === "admin_journal" ? [null, null] : [])).rejects.toThrow();
    await expect(rpc(s.a.owner, "admin_merchant_usage", [s.a.id])).rejects.toThrow();
    await expect(rpc(s.a.owner, "admin_add_note", [s.a.id, "x"])).rejects.toThrow();
    await expect(as(s.a.owner, "select * from public.merchant_notes")).rejects.toThrow();
  });

  it("cartes actives : créées ou passées en caisse depuis 12 mois", async () => {
    const c = await db();
    const count = async () => (await rpc<{ activeCards: number }>(s.admin, "admin_merchant", [s.a.id])).activeCards;
    const before = await count();
    const { rows } = await c.query("select id from public.cards where merchant_id = $1 limit 1", [s.a.id]);
    await c.query("update public.cards set created_at = now() - interval '13 months', last_scan_at = null where id = $1", [rows[0].id]);
    expect(await count()).toBe(before - 1);
    await c.query("update public.cards set last_scan_at = now() - interval '2 months' where id = $1", [rows[0].id]);
    expect(await count()).toBe(before);
    expect((await rpc<{ activeCards: number }>(s.a.owner, "merchant_today", [])).activeCards).toBe(before);
  });

  it("card_changed : son commerce ou l'admin, actions connues seulement", async () => {
    await rpc(s.a.owner, "card_changed", [s.a.id, "program.update", null]);
    await rpc(s.admin, "card_changed", [s.a.id, "image.update", "logo"]);
    await expect(rpc(s.b.owner, "card_changed", [s.a.id, "program.update", null])).rejects.toThrow();
    await expect(rpc(s.a.owner, "card_changed", [s.a.id, "merchant.delete", null])).rejects.toThrow();
  });

  it("10 points de vente au plus", async () => {
    const c = await db();
    await c.query("delete from public.locations where merchant_id = $1", [s.b.id]);
    for (let i = 0; i < 10; i++) await c.query("insert into public.locations (merchant_id, name, address) values ($1, $2, 'Rue 1')", [s.b.id, `L${i}`]);
    await expect(c.query("insert into public.locations (merchant_id, name, address) values ($1, 'L11', 'Rue 1')", [s.b.id])).rejects.toThrow(/MAX_LOCATIONS/);
  });

  it("page de la carte : commerce, version de la bande, actu récente, rien si commerce suspendu", async () => {
    const c = await db();
    await c.query("insert into public.news (merchant_id, body) values ($1, 'Fermé lundi')", [s.a.id]);
    const r = await rpc<{ merchant: { id: string }; version: number; news: { body: string } | null }>("anon", "card_by_token", [s.a.card.apple_auth_token]);
    expect(r.merchant.id).toBe(s.a.id);
    expect(r.version).toBeGreaterThan(0);
    expect(r.news?.body).toBe("Fermé lundi");
    await c.query("update public.merchants set status = 'suspended' where id = $1", [s.a.id]);
    expect(await rpc("anon", "card_by_token", [s.a.card.apple_auth_token])).toBeNull();
    await c.query("update public.merchants set status = 'active' where id = $1", [s.a.id]);
  });
});

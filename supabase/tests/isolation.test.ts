import { beforeAll, describe, expect, it } from "vitest";
import { as, db, rpc, seed } from "./db";

// Séparation entre commerces : un compte ne voit et ne modifie que son commerce.
let s: Awaited<ReturnType<typeof seed>>;
beforeAll(async () => {
  s = await seed();
});

const TABLES = ["merchants", "profiles", "locations", "programs", "customers", "cards", "transactions", "news", "subscriptions", "payments"];

describe("lecture", () => {
  it.each(TABLES)("%s : le responsable de A ne voit rien de B", async (t) => {
    const col = t === "merchants" ? "id" : "merchant_id";
    const rows = await as(s.a.owner, `select 1 from public.${t} where ${col} = $1`, [s.b.id]);
    expect(rows).toHaveLength(0);
  });

  it("le responsable voit ses clients, cartes et passages", async () => {
    expect(await as(s.a.owner, "select id from public.cards")).toEqual([{ id: s.a.card.id }]);
    expect(await as(s.a.owner, "select id from public.customers")).toEqual([{ id: s.a.customer }]);
  });

  it("l'employé ne lit ni clients ni cartes, mais voit le programme et les points de vente", async () => {
    expect(await as(s.a.staff, "select 1 from public.cards")).toHaveLength(0);
    expect(await as(s.a.staff, "select 1 from public.customers")).toHaveLength(0);
    expect(await as(s.a.staff, "select 1 from public.programs")).toHaveLength(1);
    expect(await as(s.a.staff, "select 1 from public.locations")).toHaveLength(1);
  });

  it("l'employé ne voit que son propre profil", async () => {
    expect(await as(s.a.staff, "select id from public.profiles")).toEqual([{ id: s.a.staff.id }]);
  });

  it("le responsable voit les profils de son commerce seulement", async () => {
    const rows = await as<{ id: string }>(s.a.owner, "select id from public.profiles");
    expect(rows.map((r) => r.id).sort()).toEqual([s.a.owner.id, s.a.staff.id].sort());
  });

  it("le super-admin voit tout, le journal compris", async () => {
    expect((await as(s.admin, "select 1 from public.merchants where id in ($1, $2)", [s.a.id, s.b.id])).length).toBe(2);
    await as(s.admin, "select 1 from public.audit_logs");
  });

  it("un anonyme ne lit aucune table", async () => {
    for (const t of TABLES) await expect(as("anon", `select 1 from public.${t}`)).rejects.toThrow(/permission denied/);
    await expect(as("anon", "select 1 from public.apple_registrations")).rejects.toThrow(/permission denied/);
  });

  it("aucun compte ne lit les inscriptions d'appareils Apple ni le journal (sauf super-admin)", async () => {
    await expect(as(s.a.owner, "select 1 from public.apple_registrations")).rejects.toThrow(/permission denied/);
    expect(await as(s.a.owner, "select 1 from public.audit_logs")).toHaveLength(0);
  });

  it("un commerce suspendu ne voit plus rien", async () => {
    const c = await db();
    await c.query("update public.merchants set status = 'suspended' where id = $1", [s.b.id]);
    expect(await as(s.b.owner, "select 1 from public.cards")).toHaveLength(0);
    expect(await as(s.b.owner, "select 1 from public.programs")).toHaveLength(0);
    await expect(rpc(s.b.staff, "scan_lookup", [s.b.card.serial])).rejects.toThrow(/FORBIDDEN/);
    await c.query("update public.merchants set status = 'active' where id = $1", [s.b.id]);
  });
});

describe("écriture", () => {
  it("aucune écriture directe sur les cartes, clients, passages, abonnements", async () => {
    await expect(as(s.a.owner, "update public.cards set balance = 99")).rejects.toThrow(/permission denied/);
    await expect(as(s.a.owner, "insert into public.transactions (merchant_id, card_id, type, delta, balance_after) values ($1, $2, 'stamp', 1, 1)", [s.a.id, s.a.card.id])).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(s.a.owner, "update public.subscriptions set paid_until = now() + interval '10 years'")).rejects.toThrow(/permission denied/);
    await expect(as(s.a.owner, "delete from public.customers")).rejects.toThrow(/permission denied/);
    await expect(as(s.a.owner, "update public.profiles set role = 'super_admin'")).rejects.toThrow(/permission denied/);
  });

  it("le responsable ne modifie pas le commerce ni le programme d'un autre", async () => {
    expect(await as(s.a.owner, "update public.merchants set name = 'Piraté' where id = $1 returning id", [s.b.id])).toHaveLength(0);
    expect(await as(s.a.owner, "update public.merchants set name = 'Mon nom' where id = $1 returning id", [s.a.id])).toHaveLength(0);
    expect(await as(s.a.owner, "update public.programs set name = 'Piraté' where merchant_id = $1 returning 1", [s.b.id])).toHaveLength(0);
    await expect(as(s.a.owner, "update public.programs set merchant_id = $1 where merchant_id = $2", [s.b.id, s.a.id])).rejects.toThrow(/row-level security/);
  });

  it("le responsable modifie son programme ; l'employé non", async () => {
    expect(await as(s.a.owner, "update public.programs set name = 'Carte café' returning name")).toEqual([{ name: "Carte café" }]);
    expect(await as(s.a.staff, "update public.programs set name = 'Employé' returning name")).toHaveLength(0);
  });

  it("points de vente : le responsable ajoute chez lui, pas chez l'autre", async () => {
    await as(s.a.owner, "insert into public.locations (merchant_id, name, address) values ($1, 'Gare', 'Place de la Gare 2')", [s.a.id]);
    await expect(as(s.a.owner, "insert into public.locations (merchant_id, name, address) values ($1, 'Pirate', 'x')", [s.b.id])).rejects.toThrow(/row-level security/);
    await expect(as(s.a.staff, "insert into public.locations (merchant_id, name, address) values ($1, 'Employé', 'x')", [s.a.id])).rejects.toThrow(/row-level security/);
    expect(await as(s.a.owner, "delete from public.locations where merchant_id = $1 returning 1", [s.b.id])).toHaveLength(0);
  });

  it("le super-admin modifie le programme d'un commerce (assistant)", async () => {
    expect(await as(s.admin, "update public.programs set reward_text = 'Un croissant' where merchant_id = $1 returning 1", [s.b.id])).toHaveLength(1);
  });

  it("les fonctions du super-admin sont refusées aux autres", async () => {
    await expect(rpc(s.a.owner, "set_merchant_status", [s.b.id, "suspended"])).rejects.toThrow(/FORBIDDEN/);
    await expect(rpc(s.a.owner, "record_payment", [s.a.id, 1470, "2026-12-11", "monthly", null, null])).rejects.toThrow(/FORBIDDEN/);
    await expect(rpc(s.a.owner, "set_billing_dates", [s.a.id, "2030-01-01", null])).rejects.toThrow(/FORBIDDEN/);
  });

  it("les fonctions réservées aux Edge Functions sont refusées à l'API", async () => {
    for (const who of ["anon", s.a.owner] as const) {
      await expect(rpc(who, "signup_customer", [s.a.slug, "Max", null])).rejects.toThrow(/permission denied/);
      await expect(rpc(who, "cards_for_email", [s.a.slug, "lea@exemple.test"])).rejects.toThrow(/permission denied/);
      await expect(rpc(who, "delete_card_data", [s.a.card.apple_auth_token])).rejects.toThrow(/permission denied/);
      await expect(rpc(who, "rate_hit", ["x", 1, 60])).rejects.toThrow(/permission denied/);
    }
  });

  it("le schéma private n'est pas lisible par l'API", async () => {
    await expect(as(s.a.owner, "select * from private.wallet_queue")).rejects.toThrow(/permission denied/);
    await expect(as("anon", "select * from private.rate_hits")).rejects.toThrow(/permission denied/);
  });
});

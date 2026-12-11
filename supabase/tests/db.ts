import { Client } from "pg";
import { inject } from "vitest";

// Accès à la base de test. `as(user)` exécute une requête comme l'API Supabase le ferait :
// rôle authenticated (ou anon, ou service_role) et jeton JWT dont « sub » est l'utilisateur.
export type Who = { id: string } | "anon" | "service";

let client: Client | undefined;
export async function db() {
  if (!client) {
    client = new Client({ connectionString: inject("pgUrl") });
    await client.connect();
  }
  return client;
}

export async function as<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await db();
  await c.query("begin");
  try {
    if (who === "anon") await c.query("set local role anon");
    else if (who === "service") await c.query("set local role service_role");
    else {
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who.id, role: "authenticated" })]);
    }
    const r = await c.query(sql, params);
    await c.query("commit");
    return r.rows as T[];
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}

export type RpcResult = { ok: boolean; code?: string; data?: Record<string, unknown> };

/** Appel d'une fonction RPC (renvoie sa valeur, souvent { ok, code, data }). */
export async function rpc<T = RpcResult>(who: Who, fn: string, args: unknown[] = []): Promise<T> {
  const ph = args.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await as<{ r: T }>(who, `select public.${fn}(${ph}) as r`, args);
  return row.r;
}

export type Shop = Awaited<ReturnType<typeof seed>>["a"];

/** Deux commerces (tampons et points) avec responsable, employé, programme, client, carte, point de vente. */
export async function seed() {
  const c = await db();
  const n = Math.random().toString(36).slice(2, 8);
  const mk = async (slug: string, type: "stamps" | "points") => {
    const [m] = (await c.query("insert into public.merchants (name, slug, email) values ($1, $2, $3) returning id", [`Commerce ${slug}`, slug, `${slug}@exemple.test`])).rows;
    const user = async (role: string) => {
      const email = `${role}.${slug}@exemple.test`;
      const [u] = (await c.query("insert into auth.users (email) values ($1) returning id", [email])).rows;
      await c.query("insert into public.profiles (id, email, name, role, merchant_id) values ($1, $2, $3, $4, $5)", [u.id, email, role, role, m.id]);
      return { id: u.id as string };
    };
    await c.query(
      "insert into public.programs (merchant_id, type, name, reward_text, stamps_required, points_required) values ($1, $2, 'Fidélité', 'Un café offert', 3, 100)",
      [m.id, type],
    );
    const [cu] = (await c.query("insert into public.customers (merchant_id, first_name, email, consent_at) values ($1, 'Léa', $2, now()) returning id", [m.id, `lea.${slug}@exemple.test`])).rows;
    const [card] = (
      await c.query(
        "insert into public.cards (merchant_id, customer_id, serial, apple_auth_token) values ($1, $2, private.token(20), private.token(24)) returning id, serial, apple_auth_token",
        [m.id, cu.id],
      )
    ).rows;
    const [loc] = (await c.query("insert into public.locations (merchant_id, name, address) values ($1, 'Centre', 'Rue de la Station 1, 7120 Estinnes') returning id", [m.id])).rows;
    return {
      id: m.id as string,
      slug,
      owner: await user("owner"),
      staff: await user("staff"),
      customer: cu.id as string,
      card: card as { id: string; serial: string; apple_auth_token: string },
      location: loc.id as string,
    };
  };
  const a = await mk(`a-${n}`, "stamps");
  const b = await mk(`b-${n}`, "points");
  const [adm] = (await c.query("insert into auth.users (email) values ($1) returning id", [`admin.${n}@exemple.test`])).rows;
  await c.query("insert into public.profiles (id, email, name, role) values ($1, $2, 'Admin', 'super_admin')", [adm.id, `admin.${n}@exemple.test`]);
  return { a, b, admin: { id: adm.id as string } };
}

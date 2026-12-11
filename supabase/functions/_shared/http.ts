import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.ts";

// Outils communs des Edge Functions : CORS, réponses JSON, client « service » (contourne
// les règles RLS : chaque fonction vérifie elle-même qui appelle) et compte appelant.

export const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
};

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
/** Erreur métier lisible par l'utilisateur (le navigateur affiche « error »). */
export const fail = (error: string, code = "INVALID", status = 400) => json({ ok: false, code, error }, status);

export class BusinessError extends Error {
  constructor(
    message: string,
    public code = "INVALID",
  ) {
    super(message);
  }
}

/** Clé « secrète » du projet : nouvelle clé sb_secret_… si elle existe, sinon l'ancienne service_role. */
function secretKey() {
  const keys = env("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const k = JSON.parse(keys) as Record<string, string>;
      if (k.default) return k.default;
    } catch {
      /* format inattendu : on retombe sur l'ancienne clé */
    }
  }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

let admin: SupabaseClient | undefined;
export function adminClient() {
  admin ??= createClient(env("SUPABASE_URL"), secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

export type Caller = { id: string; email: string; name: string; role: "super_admin" | "owner" | "staff"; merchant_id: string | null; merchantActive: boolean };

/** Compte connecté d'après le jeton Authorization (vérifié par Supabase Auth), ou null. */
export async function caller(req: Request): Promise<Caller | null> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const db = adminClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: p } = await db.from("profiles").select("id, email, name, role, merchant_id, merchants(status)").eq("id", data.user.id).maybeSingle();
  if (!p) return null;
  const m = (p as unknown as { merchants?: { status: string } | null }).merchants;
  return { id: p.id, email: p.email, name: p.name, role: p.role, merchant_id: p.merchant_id, merchantActive: !m || m.status === "active" };
}

/** Adresse IP du client (limites anti-abus), sans la conserver ailleurs. */
export const clientIp = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";

/** Limite d'appels (table private.rate_hits) : true si l'appel est permis. */
export async function rateOk(key: string, max: number, seconds: number) {
  const { data, error } = await adminClient().rpc("rate_hit", { p_key: key, p_max: max, p_seconds: seconds });
  if (error) {
    console.error("rate_hit", error);
    return true;
  }
  return data === true;
}

/** Journal d'audit (table audit_logs). */
export async function audit(e: { action: string; actorId?: string | null; merchantId?: string | null; targetType?: string; targetId?: string; details?: unknown }) {
  const { error } = await adminClient()
    .from("audit_logs")
    .insert({ action: e.action, actor_id: e.actorId ?? null, merchant_id: e.merchantId ?? null, target_type: e.targetType ?? null, target_id: e.targetId ?? null, details: e.details ?? null });
  if (error) console.error("audit", error);
}

/** Enveloppe une fonction : CORS, erreurs métier en 400, erreurs inattendues en 500. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof BusinessError) return fail(e.message, e.code);
      console.error(e);
      return fail("Erreur inattendue. Réessayez dans un instant.", "SERVER", 500);
    }
  });
}

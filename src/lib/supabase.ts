import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Client Supabase du navigateur. L'adresse du projet et la clé publiable sont publiques
// (elles sont dans chaque page) : la sécurité vient des règles RLS et des fonctions SQL.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

let client: SupabaseClient | undefined;

export function supabase() {
  if (!client) {
    if (!SUPABASE_URL || !KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY manquent (.env.local).");
    client = createClient(SUPABASE_URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "zf-session" } });
  }
  return client;
}

/** Adresse publique d'une image du bucket « images » (logo, icône, bannière). */
export const imageUrl = (path: string | null | undefined) => (path ? `${SUPABASE_URL}/storage/v1/object/public/images/${path}` : null);

/** Adresse d'une Edge Function (liens directs : carte Apple, Google Wallet). */
export const functionUrl = (name: string, sub = "") => `${SUPABASE_URL}/functions/v1/${name}${sub}`;

export type RpcResult<T> = { ok: true; data: T } | { ok: false; code: string };

/** Appel d'une fonction SQL qui renvoie { ok, code, data } ; les erreurs réseau deviennent code NETWORK. */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<RpcResult<T>> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) {
    console.error(fn, error);
    // Exceptions levées par la fonction (FORBIDDEN, NOT_FOUND, DATE…) ou panne réseau.
    return { ok: false, code: /^[A-Z_]+$/.test(error.message) ? error.message : "NETWORK" };
  }
  // Fonctions « métier » : { ok, code? , data? } ; les autres renvoient directement leur valeur.
  if (data && typeof data === "object" && "ok" in data) return data as RpcResult<T>;
  return { ok: true, data: data as T };
}

/** Appel d'une Edge Function avec le jeton de la session ; réponse { ok, code?, error?, ... }. */
export async function callFunction<T = Record<string, unknown>>(name: string, body: Record<string, unknown>): Promise<({ ok: true } & T) | { ok: false; code?: string; error: string }> {
  const { data, error } = await supabase().functions.invoke(name, { body });
  if (error) {
    // Réponse d'erreur métier de la fonction (400) : on lit son corps.
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const j = await ctx.json();
        if (j && typeof j.error === "string") return { ok: false, code: j.code, error: j.error };
      } catch {
        /* corps illisible */
      }
    }
    return { ok: false, error: "Service indisponible. Réessayez dans un instant." };
  }
  return data;
}

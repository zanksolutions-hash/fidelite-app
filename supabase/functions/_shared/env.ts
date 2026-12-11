// Variables et secrets des Edge Functions (Supabase > Edge Functions > Secrets).
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
export const env = (k: string): string => (D ? D.env.get(k) : (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k]) ?? "";

export const APP_NAME = () => env("APP_NAME") || "ZankFidélité";
/** Adresse des pages (GitHub Pages), sans / final. */
export const APP_URL = () => (env("APP_URL") || "http://localhost:3000").replace(/\/$/, "");
/** Adresse publique des Edge Functions (https://<projet>.supabase.co/functions/v1). */
export const FUNCTIONS_URL = () => `${env("SUPABASE_URL").replace(/\/$/, "")}/functions/v1`;
/** Adresse publique d'une image du bucket « images » (logos, bannières). */
export const publicImageUrl = (path: string) => `${env("SUPABASE_URL").replace(/\/$/, "")}/storage/v1/object/public/images/${path}`;

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cardFromRow,
  customerFromRow,
  locationFromRow,
  merchantFromRow,
  newsFromRow,
  programFromRow,
  type FullCard,
} from "./types.ts";

// Lecture des données des Edge Functions (clé de service, hors RLS) : cartes complètes pour
// générer les .pkpass et les objets Google, images du bucket « images ».

type Db = SupabaseClient;
export type MerchantBundle = FullCard["merchant"];

/** Commerce avec programme, points de vente et dernière actu (verso de la carte). */
export async function merchantBundle(db: Db, merchantId: string): Promise<MerchantBundle | null> {
  const [m, p, l, n] = await Promise.all([
    db.from("merchants").select("*").eq("id", merchantId).maybeSingle(),
    db.from("programs").select("*").eq("merchant_id", merchantId).maybeSingle(),
    db.from("locations").select("*").eq("merchant_id", merchantId).order("created_at"),
    db.from("news").select("id, body, sent_at").eq("merchant_id", merchantId).order("sent_at", { ascending: false }).limit(1),
  ]);
  if (!m.data) return null;
  return {
    ...merchantFromRow(m.data),
    program: p.data ? programFromRow(p.data) : null,
    locations: (l.data ?? []).map(locationFromRow),
    news: (n.data ?? []).map(newsFromRow),
  };
}

/** Cartes complètes, le commerce n'étant lu qu'une fois par commerce. */
export async function fullCards(db: Db, filter: { column: "id" | "serial" | "apple_auth_token" | "merchant_id"; values: string[] }, opts: { googleOnly?: boolean } = {}) {
  if (!filter.values.length) return [];
  let q = db.from("cards").select("*, customers(*)").in(filter.column, filter.values);
  if (opts.googleOnly) q = q.not("google_object_id", "is", null);
  const { data, error } = await q;
  if (error) throw error;
  const bundles = new Map<string, MerchantBundle | null>();
  const out: FullCard[] = [];
  for (const row of data ?? []) {
    if (!bundles.has(row.merchant_id)) bundles.set(row.merchant_id, await merchantBundle(db, row.merchant_id));
    const merchant = bundles.get(row.merchant_id);
    if (merchant && row.customers) out.push({ ...cardFromRow(row), customer: customerFromRow(row.customers), merchant });
  }
  return out;
}

export async function fullCard(db: Db, column: "id" | "serial" | "apple_auth_token", value: string) {
  return (await fullCards(db, { column, values: [value] }))[0] ?? null;
}

/** Octets d'une image du bucket (logo, logo carré, bannière), null si absente. */
export async function imageBytes(db: Db, path: string | null): Promise<Uint8Array | null> {
  if (!path) return null;
  const { data } = await db.storage.from("images").download(path);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

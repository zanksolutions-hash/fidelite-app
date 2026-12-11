import type { SupabaseClient } from "@supabase/supabase-js";
import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";
import { fullCard } from "./store.ts";
import type { FullCard } from "./types.ts";

// Web service PassKit (https://developer.apple.com/documentation/walletpasses) monté sur
// la fonction « wallet » (<SUPABASE_URL>/functions/v1/wallet). L'iPhone l'appelle tout seul :
//   POST   /v1/devices/:device/registrations/:passType/:serial   enregistre l'appareil
//   DELETE /v1/devices/:device/registrations/:passType/:serial   le retire (carte supprimée)
//   GET    /v1/devices/:device/registrations/:passType           cartes modifiées depuis…
//   GET    /v1/passes/:passType/:serial                          dernière version du .pkpass
//   POST   /v1/log                                               erreurs remontées par l'iPhone
// Les appels sur une carte sont protégés par son authenticationToken (« ApplePass <jeton> »).

export type WalletDeps = {
  db: SupabaseClient;
  passTypeId: string;
  buildPass: (card: FullCard) => Promise<Uint8Array>;
};

const DEVICE_RE = /^[A-Za-z0-9_-]{1,128}$/;
const SERIAL_RE = /^[A-Za-z0-9_-]{8,64}$/;
const PUSH_TOKEN_RE = /^[0-9a-fA-F]{32,200}$/;
const MAX_DEVICES_PER_CARD = 10;

const empty = (status: number) => new Response(null, { status });
const json = (status: number, body: unknown) => Response.json(body, { status });

function sameToken(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Carte dont le jeton correspond à l'en-tête Authorization, sinon null (→ 401). */
async function authorizedCard(deps: WalletDeps, req: Request, serial: string) {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("ApplePass ") || !SERIAL_RE.test(serial)) return null;
  const card = await fullCard(deps.db, "serial", serial);
  if (!card || !sameToken(auth.slice("ApplePass ".length).trim(), card.appleAuthToken)) return null;
  return card;
}

/** Date HTTP (précision à la seconde) ≥ date de la carte : l'iPhone a déjà la bonne version. */
function notModified(req: Request, updatedAt: Date) {
  const since = Date.parse(req.headers.get("if-modified-since") ?? "");
  return !Number.isNaN(since) && Math.floor(updatedAt.getTime() / 1000) * 1000 <= since;
}

export async function walletService(req: Request, path: string[], deps: WalletDeps): Promise<Response> {
  const { db } = deps;
  const [root, a, b, c, d] = path;

  if (root === "log" && path.length === 1 && req.method === "POST") {
    const body = (await req.json().catch(() => null)) as { logs?: unknown[] } | null;
    for (const line of (body?.logs ?? []).slice(0, 10)) console.warn("PassKit :", String(line).slice(0, 300));
    return empty(200);
  }

  if (root === "passes" && path.length === 3 && req.method === "GET") {
    if (a !== deps.passTypeId) return empty(404);
    const card = await authorizedCard(deps, req, b);
    if (!card) return empty(401);
    if (card.merchant.status !== "active" || !card.merchant.program) return empty(404);
    if (notModified(req, card.updatedAt)) return empty(304);
    const pkpass = await deps.buildPass(card);
    return new Response(pkpass as BodyInit, {
      headers: { "content-type": "application/vnd.apple.pkpass", "last-modified": card.updatedAt.toUTCString(), "cache-control": "no-store" },
    });
  }

  if (root !== "devices" || b !== "registrations" || !DEVICE_RE.test(a ?? "") || c !== deps.passTypeId) return empty(404);
  const device = a;

  // Liste des cartes de cet appareil modifiées depuis la dernière fois. L'étiquette
  // « lastUpdated » est l'heure en millisecondes de la carte la plus récente.
  if (path.length === 4 && req.method === "GET") {
    const tag = new URL(req.url).searchParams.get("passesUpdatedSince");
    const since = tag && /^\d{1,15}$/.test(tag) ? new Date(Number(tag)) : null;
    const { data } = await db
      .from("apple_registrations")
      .select("cards!inner(serial, updated_at, merchants!inner(status))")
      .eq("device_library_id", device)
      .eq("cards.merchants.status", "active");
    const cards = ((data ?? []) as unknown as { cards: { serial: string; updated_at: string } }[])
      .map((r) => ({ serial: r.cards.serial, at: new Date(r.cards.updated_at).getTime() }))
      .filter((c) => !since || c.at > since.getTime());
    if (!cards.length) return empty(204);
    const last = Math.max(...cards.map((c) => c.at));
    return json(200, { serialNumbers: cards.map((c) => c.serial), lastUpdated: String(last) });
  }

  if (path.length !== 5 || (req.method !== "POST" && req.method !== "DELETE")) return empty(404);
  const card = await authorizedCard(deps, req, d);
  if (!card) return empty(401);

  if (req.method === "DELETE") {
    await db.from("apple_registrations").delete().eq("device_library_id", device).eq("card_id", card.id);
    return empty(200);
  }

  const body = (await req.json().catch(() => null)) as { pushToken?: unknown } | null;
  const pushToken = typeof body?.pushToken === "string" ? body.pushToken : "";
  if (!PUSH_TOKEN_RE.test(pushToken)) return empty(400);
  if (card.merchant.status !== "active") return empty(401);

  const { data: existing } = await db.from("apple_registrations").select("id, push_token").eq("device_library_id", device).eq("card_id", card.id).maybeSingle();
  if (existing) {
    if (existing.push_token !== pushToken) await db.from("apple_registrations").update({ push_token: pushToken }).eq("id", existing.id);
    return empty(200);
  }
  // Une carte personnelle (partage interdit) n'a pas à être sur des dizaines d'appareils.
  const { count } = await db.from("apple_registrations").select("id", { count: "exact", head: true }).eq("card_id", card.id);
  if ((count ?? 0) >= MAX_DEVICES_PER_CARD) return empty(403);
  const { error } = await db.from("apple_registrations").insert({ device_library_id: device, push_token: pushToken, card_id: card.id });
  if (error) return empty(error.code === "23505" ? 200 : 500);
  // Statistiques : carte installée dans Apple Wallet (le déclencheur ne change pas la version).
  if (card.platform !== "apple") await db.from("cards").update({ platform: "apple" }).eq("id", card.id);
  return empty(201);
}

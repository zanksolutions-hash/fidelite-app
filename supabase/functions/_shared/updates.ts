import type { SupabaseClient } from "@supabase/supabase-js";
import { apnsConfig, isDeadToken, sendPassPushes, type ApnsConfig, type Transport } from "./apns.ts";
import { addClassMessage, googleConfig, patchObjectBalance, updateClassIfExists, type Fetch, type GoogleConfig } from "./google-wallet.ts";
import { fullCards, merchantBundle } from "./store.ts";

// Mise à jour des cartes déjà dans un Wallet, après un scan, une correction, un changement
// de carte ou une actu.
// Apple : la version d'une carte est cards.updated_at (le web service PassKit s'en sert pour
// dire à l'iPhone quoi recharger) ; on notifie les appareils par APNs.
// Google : on écrit directement chez Google (objet pour le solde, classe pour le design).

type Db = SupabaseClient;
type Target = { merchantId: string } | { cardIds: string[] };
type Opts = { apns?: ApnsConfig | null; transport?: Transport; google?: GoogleConfig | null; fetch?: Fetch };

const log = (what: string) => (e: unknown) => {
  console.error(what, e);
  return null;
};

/** Notifie tous les appareils Apple qui ont une des cartes visées. Retire les jetons morts. */
export async function pushToCards(db: Db, target: Target, opts: Opts = {}) {
  const cfg = opts.apns === undefined ? apnsConfig() : opts.apns;
  if (!cfg) return { sent: 0, failed: 0, removed: 0 };
  let q = db.from("apple_registrations").select("push_token, cards!inner(merchant_id)");
  q = "merchantId" in target ? q.eq("cards.merchant_id", target.merchantId) : q.in("card_id", target.cardIds);
  const { data, error } = await q;
  if (error) throw error;
  const tokens = [...new Set((data ?? []).map((r) => r.push_token as string))];
  const results = await sendPassPushes(tokens, cfg, opts.transport);
  const dead = results.filter(isDeadToken).map((r) => r.token);
  if (dead.length) await db.from("apple_registrations").delete().in("push_token", dead);
  const failed = results.filter((r) => r.status !== 200 && !isDeadToken(r));
  if (failed.length) console.warn("APNs : échecs", failed.slice(0, 5));
  return { sent: results.length - failed.length - dead.length, failed: failed.length, removed: dead.length };
}

/** Recopie le solde des cartes visées dans Google Wallet (10 requêtes à la fois). */
export async function syncGoogleCards(db: Db, target: Target, opts: Opts & { notify?: boolean } = {}) {
  const cfg = opts.google === undefined ? googleConfig() : opts.google;
  if (!cfg) return 0;
  const cards = await fullCards(
    db,
    "merchantId" in target ? { column: "merchant_id", values: [target.merchantId] } : { column: "id", values: target.cardIds },
    { googleOnly: true },
  );
  for (let i = 0; i < cards.length; i += 10) {
    await Promise.all(cards.slice(i, i + 10).map((c) => patchObjectBalance(cfg, c, opts.notify, opts.fetch)));
  }
  return cards.length;
}

/** Met à jour la classe Google du commerçant, puis le solde affiché de ses cartes. */
export async function syncGoogleMerchant(db: Db, merchantId: string, opts: Opts = {}) {
  const cfg = opts.google === undefined ? googleConfig() : opts.google;
  if (!cfg) return;
  const merchant = await merchantBundle(db, merchantId);
  if (!merchant?.program) return;
  // Pas de classe = aucun client n'a encore ajouté la carte à Google Wallet.
  if (!(await updateClassIfExists(cfg, { merchantId, merchant }, opts.fetch))) return;
  // Le libellé « 4 / 10 » dépend du programme : on le recopie aussi sur chaque carte.
  await syncGoogleCards(db, { merchantId }, { ...opts, google: cfg });
}

type QueueItem = { merchant_id: string; all: boolean; cards: string[]; rewards: string[] };

/**
 * Vide la file des cartes à mettre à jour (remplie par les fonctions SQL : scan, correction,
 * changement de carte) et prévient Apple et Google. La notification Google n'est envoyée
 * qu'à la récompense atteinte (quota de 3 par carte et par jour).
 */
export async function processQueue(db: Db, merchantId: string | null, opts: Opts = {}) {
  const { data, error } = await db.rpc("wallet_take", { p_merchant: merchantId });
  if (error) throw error;
  const items = (data ?? []) as QueueItem[];
  for (const it of items) {
    if (it.all) {
      await Promise.all([pushToCards(db, { merchantId: it.merchant_id }, opts).catch(log("APNs")), syncGoogleMerchant(db, it.merchant_id, opts).catch(log("Google Wallet"))]);
      continue;
    }
    const plain = it.cards.filter((id) => !it.rewards.includes(id));
    await Promise.all([
      pushToCards(db, { cardIds: it.cards }, opts).catch(log("APNs")),
      plain.length ? syncGoogleCards(db, { cardIds: plain }, opts).catch(log("Google Wallet")) : null,
      it.rewards.length ? syncGoogleCards(db, { cardIds: it.rewards }, { ...opts, notify: true }).catch(log("Google Wallet")) : null,
    ]);
  }
  return items.length;
}

/** Envoie une actu aux téléphones et note combien de cartes Apple et Google l'ont reçue. */
export async function deliverNews(db: Db, newsId: string, opts: Opts = {}) {
  const { data: news } = await db.from("news").select("id, merchant_id, body, sent_at, merchants(name)").eq("id", newsId).single();
  if (!news) return null;
  const google = opts.google === undefined ? googleConfig() : opts.google;
  const merchantName = (news.merchants as unknown as { name: string }).name;
  const [apple, googleCount] = await Promise.all([
    pushToCards(db, { merchantId: news.merchant_id }, opts).catch(() => ({ sent: 0 })),
    (async () => {
      if (!google) return 0;
      const ok = await addClassMessage(google, news.merchant_id, { id: news.id, header: merchantName, body: news.body, at: new Date(news.sent_at) }, opts.fetch).catch(log("Google Wallet"));
      if (!ok) return 0;
      const { count } = await db.from("cards").select("id", { count: "exact", head: true }).eq("merchant_id", news.merchant_id).not("google_object_id", "is", null);
      return count ?? 0;
    })(),
  ]);
  await db.from("news").update({ apple_count: apple.sent, google_count: googleCount }).eq("id", newsId);
  return { apple: apple.sent, google: googleCount };
}

// Mise à jour des cartes dans Apple et Google Wallet, appelée par les pages après un scan,
// une correction de solde, un changement de carte ou l'envoi d'une actu. Le travail à faire
// est lu dans la file remplie par la base : la page ne peut rien demander d'autre.
import { adminClient, caller, fail, json, rateOk, serve } from "../_shared/http.ts";
import { deliverNews, processQueue } from "../_shared/updates.ts";

const UUID = /^[0-9a-f-]{36}$/i;

serve(async (req) => {
  if (req.method !== "POST") return fail("Méthode non permise", "METHOD", 405);
  const me = await caller(req);
  if (!me) return fail("Session expirée : reconnectez-vous.", "AUTH", 401);
  const body = ((await req.json().catch(() => ({}))) ?? {}) as { merchantId?: unknown; newsId?: unknown };
  const merchantId = typeof body.merchantId === "string" && UUID.test(body.merchantId) ? body.merchantId : null;
  if (!merchantId) return fail("Commerce manquant.");
  const allowed = me.role === "super_admin" || (me.merchant_id === merchantId && me.merchantActive);
  if (!allowed) return fail("Accès refusé", "FORBIDDEN", 403);
  if (!(await rateOk(`notify:${me.id}`, 120, 60))) return fail("Trop de demandes.", "RATE", 429);

  const db = adminClient();
  const processed = await processQueue(db, merchantId);
  let news = null;
  if (typeof body.newsId === "string" && UUID.test(body.newsId) && (me.role === "owner" || me.role === "super_admin")) {
    // Une actu n'est distribuée qu'une fois, dans les 10 minutes qui suivent son envoi.
    const { data } = await db
      .from("news")
      .update({ delivered_at: new Date().toISOString() })
      .eq("id", body.newsId)
      .eq("merchant_id", merchantId)
      .is("delivered_at", null)
      .gt("sent_at", new Date(Date.now() - 10 * 60_000).toISOString())
      .select("id");
    if (data?.length) news = await deliverNews(db, body.newsId);
  }
  return json({ ok: true, processed, news });
});

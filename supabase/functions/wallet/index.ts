// Fonction publique (sans session) appelée par les téléphones, Apple et Google :
//   /wallet/v1/...                       web service PassKit (voir _shared/wallet-service.ts)
//   GET /wallet/pass/<jeton>             .pkpass de la carte (bouton « Ajouter à Apple Wallet »)
//   GET /wallet/google/<jeton>           crée la carte chez Google puis renvoie vers Google
//   GET /wallet/img/bande/<commerce>/<solde>-<version>.png   bande de la carte (Google)
//   GET /wallet/img/couleur/<hex>        logo de secours (Google en exige un)
// Le jeton est le lien privé de la carte (apple_auth_token), jamais montré en caisse.
import { appleCerts, buildApplePass, cardStrip } from "../_shared/apple-pass.ts";
import { googleConfig, saveUrl, upsertClass, upsertObject } from "../_shared/google-wallet.ts";
import { adminClient, clientIp, cors, rateOk, serve } from "../_shared/http.ts";
import { solidPng } from "../_shared/png.ts";
import { fullCard, imageBytes } from "../_shared/store.ts";
import { programFromRow } from "../_shared/types.ts";
import { walletService } from "../_shared/wallet-service.ts";

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const text = (body: string, status: number) => new Response(body, { status, headers: { ...cors, "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

serve(async (req) => {
  const url = new URL(req.url);
  // Chemin après le nom de la fonction (/functions/v1/wallet/... ou /wallet/...).
  const path = url.pathname.replace(/^.*?\/wallet(?=\/|$)/, "").split("/").filter(Boolean);
  const db = adminClient();
  const [root, a, b] = path;

  if (root === "v1") {
    const certs = appleCerts();
    if (!certs) return new Response(null, { status: 503 });
    return walletService(req, path.slice(1), { db, passTypeId: certs.passTypeId, buildPass: (card) => buildApplePass(db, card, certs) });
  }
  if (req.method !== "GET") return new Response(null, { status: 405 });

  if (root === "pass" && a && path.length === 2) {
    const certs = appleCerts();
    if (!certs) return text("Apple Wallet n'est pas encore configuré.", 503);
    if (!TOKEN_RE.test(a) || !(await rateOk(`pass:${clientIp(req)}`, 30, 60))) return text("Carte introuvable", 404);
    const card = await fullCard(db, "apple_auth_token", a);
    if (!card || !card.merchant.program || card.merchant.status !== "active") return text("Carte introuvable", 404);
    const pkpass = await buildApplePass(db, card, certs);
    return new Response(pkpass as BodyInit, {
      headers: {
        ...cors,
        "content-type": "application/vnd.apple.pkpass",
        "content-disposition": `attachment; filename="${card.merchant.slug}.pkpass"`,
        "cache-control": "no-store",
        "last-modified": card.updatedAt.toUTCString(),
      },
    });
  }

  if (root === "google" && a && path.length === 2) {
    const cfg = googleConfig();
    if (!cfg) return text("Google Wallet n'est pas encore configuré.", 503);
    if (!TOKEN_RE.test(a) || !(await rateOk(`google:${clientIp(req)}`, 30, 60))) return text("Carte introuvable", 404);
    const card = await fullCard(db, "apple_auth_token", a);
    if (!card || !card.merchant.program || card.merchant.status !== "active") return text("Carte introuvable", 404);
    try {
      await upsertClass(cfg, card);
      const googleObjectId = await upsertObject(cfg, card);
      // Version de la carte inchangée (le déclencheur ne la change que pour le solde).
      await db.from("cards").update({ google_object_id: googleObjectId, platform: "google" }).eq("id", card.id);
    } catch (e) {
      console.error("Google Wallet", e);
      return text("Google Wallet ne répond pas. Réessayez dans un instant.", 502);
    }
    return new Response(null, { status: 302, headers: { location: await saveUrl(cfg, card), "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }

  // Bande de carte : publique (Google la télécharge), elle ne montre qu'un nombre de tampons.
  if (root === "img" && a === "bande" && path.length === 4) {
    const m = /^(\d{1,6})-(\d{1,15})\.png$/.exec(path[3]);
    if (!m || !/^[0-9a-f-]{36}$/i.test(b)) return text("Introuvable", 404);
    const { data } = await db.from("programs").select("*").eq("merchant_id", b).maybeSingle();
    if (!data) return text("Introuvable", 404);
    const program = programFromRow(data);
    const required = program.type === "STAMPS" ? program.stampsRequired : program.pointsRequired;
    const png = cardStrip(program, Math.min(Number(m[1]), required), await imageBytes(db, program.stripKey));
    const current = String(program.updatedAt.getTime()) === m[2];
    return new Response(png as BodyInit, {
      headers: {
        "content-type": "image/png",
        // Ancienne version : servie quand même (le nouveau design), mais pas gardée en cache.
        "cache-control": current ? "public, max-age=31536000, immutable" : "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }

  if (root === "img" && a === "couleur" && path.length === 3 && /^[0-9a-f]{6}$/i.test(b)) {
    return new Response(solidPng(660, `#${b}`) as BodyInit, { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" } });
  }
  return text("Introuvable", 404);
});

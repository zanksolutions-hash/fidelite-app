// Fonction publique des clients finaux (sans session) :
//   signup   inscription à la carte d'un commerce (consentement obligatoire)
//   recover  lien de la carte renvoyé par e-mail (carte perdue)
//   delete   droit à l'effacement depuis la page de la carte
//   login    identifiant prénom.nom + mot de passe → e-mail du compte (puis connexion normale)
//   forgot   lien « mot de passe oublié » pour un compte commerçant, employé ou admin
// Les réponses ne révèlent jamais si une adresse est cliente d'un commerce.
import { APP_NAME, APP_URL } from "../_shared/env.ts";
import { deactivateObject, googleConfig } from "../_shared/google-wallet.ts";
import { adminClient, audit, clientIp, fail, json, rateOk, serve } from "../_shared/http.ts";
import { sendMail } from "../_shared/mail.ts";

type Body = { action?: unknown; username?: unknown; password?: unknown; slug?: unknown; firstName?: unknown; email?: unknown; consent?: unknown; token?: unknown; counter?: unknown };
type Done<T> = { ok: true; data: T } | { ok: false; code: string };

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const cardUrl = (token: string) => `${APP_URL()}/c/carte/#${token}`;

function cardMail(merchantName: string, email: string, links: string[]) {
  const texte = [
    "Bonjour,",
    "",
    `Voici le lien vers votre carte de fidélité ${merchantName} :`,
    ...links,
    "",
    "Ouvrez-le sur votre téléphone pour ajouter la carte à Apple Wallet ou Google Wallet.",
    "Ce lien est personnel : ne le partagez pas.",
    "",
    "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
  ].join("\n");
  return { a: email, sujet: `Votre carte de fidélité ${merchantName}`, texte };
}

function resetMail(email: string, token: string) {
  const texte = [
    "Bonjour,",
    "",
    `Pour choisir un nouveau mot de passe ${APP_NAME()}, ouvrez ce lien (valable 1 heure, une seule fois) :`,
    `${APP_URL()}/mot-de-passe/oublie/#t=${token}`,
    "",
    "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe ne change pas.",
  ].join("\n");
  return { a: email, sujet: `Nouveau mot de passe ${APP_NAME()}`, texte };
}

const MESSAGES: Record<string, string> = {
  NOT_FOUND: "Ce commerce n'est pas disponible.",
  READONLY: "Les inscriptions à cette carte sont fermées pour le moment.",
  FIRST_NAME: "Indiquez votre prénom (40 caractères au plus).",
  EMAIL: "E-mail invalide.",
};

serve(async (req) => {
  if (req.method !== "POST") return fail("Méthode non permise", "METHOD", 405);
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Body;
  const db = adminClient();
  const ip = clientIp(req);

  if (b.action === "signup") {
    const slug = str(b.slug);
    if (!SLUG_RE.test(slug)) return fail(MESSAGES.NOT_FOUND, "NOT_FOUND");
    if (b.consent !== true) return fail("Votre accord est nécessaire pour créer la carte.", "CONSENT");
    // QR de comptoir : les clients d'un même commerce partagent souvent son wifi, d'où une limite plus haute.
    const counter = /^[A-Za-z0-9_-]{16,64}$/.test(str(b.counter)) ? str(b.counter) : null;
    if (!(await rateOk(counter ? `signup-counter:${ip}` : `signup:${ip}`, counter ? 40 : 10, 60))) return fail("Trop de tentatives. Réessayez dans une minute.", "RATE", 429);
    const { data, error } = await db.rpc("signup_customer", { p_slug: slug, p_first_name: str(b.firstName), p_email: str(b.email) || null, p_counter: counter });
    if (error) throw error;
    const r = data as Done<{ existing: boolean; token: string; merchantName: string; email: string | null }>;
    if (!r.ok) return fail(MESSAGES[r.code] ?? "Inscription impossible.", r.code);
    if (r.data.existing) {
      // On n'ouvre pas la carte existante à n'importe qui : elle part à l'adresse inscrite.
      await sendMail(cardMail(r.data.merchantName, r.data.email!, [cardUrl(r.data.token)]));
      return json({ ok: true, sent: true });
    }
    return json({ ok: true, token: r.data.token });
  }

  if (b.action === "recover") {
    const slug = str(b.slug);
    const email = str(b.email).toLowerCase();
    if (!SLUG_RE.test(slug)) return fail(MESSAGES.NOT_FOUND, "NOT_FOUND");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return fail(MESSAGES.EMAIL, "EMAIL");
    if (!(await rateOk(`recover:${ip}`, 5, 60))) return fail("Trop de tentatives. Réessayez dans une minute.", "RATE", 429);
    const { data } = await db.rpc("cards_for_email", { p_slug: slug, p_email: email });
    const r = data as { merchantName: string; tokens: string[] } | null;
    if (r?.tokens.length) await sendMail(cardMail(r.merchantName, email, r.tokens.map(cardUrl)));
    // Même réponse dans tous les cas : on ne révèle pas qui est client.
    return json({ ok: true, sent: true });
  }

  if (b.action === "login") {
    const username = str(b.username).toLowerCase();
    const password = typeof b.password === "string" ? b.password : "";
    const wrong = () => fail("Identifiant ou mot de passe incorrect.", "LOGIN", 401);
    if (!/^[a-z0-9.-]{1,64}$/.test(username) || !password || password.length > 200) return wrong();
    // 10 essais par minute et par connexion, 10 par quart d'heure et par identifiant.
    if (!(await rateOk(`login:${ip}`, 10, 60)) || !(await rateOk(`login:${username}`, 10, 900)))
      return fail("Trop de tentatives. Réessayez dans quelques minutes.", "RATE", 429);
    const { data, error } = await db.rpc("login_email", { p_username: username, p_password: password });
    if (error) throw error;
    return data ? json({ ok: true, email: data as string }) : wrong();
  }

  if (b.action === "forgot") {
    const email = str(b.email).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return fail(MESSAGES.EMAIL, "EMAIL");
    if (!(await rateOk(`forgot:${ip}`, 5, 60))) return fail("Trop de tentatives. Réessayez dans une minute.", "RATE", 429);
    // Au plus 3 liens par heure et par compte, et même réponse dans tous les cas.
    const { data: profile } = await db.from("profiles").select("id").eq("email", email).maybeSingle();
    if (profile && (await rateOk(`forgot:${email}`, 3, 3600))) {
      const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email });
      if (error) console.error("generateLink", error.message);
      else await sendMail(resetMail(email, data.properties.hashed_token));
    }
    return json({ ok: true, sent: true });
  }

  if (b.action === "delete") {
    if (!(await rateOk(`delete:${ip}`, 10, 60))) return fail("Trop de tentatives. Réessayez dans une minute.", "RATE", 429);
    const { data: slugRow } = await db.rpc("card_by_token", { p_token: str(b.token) });
    const { data, error } = await db.rpc("delete_card_data", { p_token: str(b.token) });
    if (error) throw error;
    const r = data as Done<{ merchantId: string; googleObjectId: string | null; cardId?: string }>;
    if (!r.ok) return fail("Carte introuvable.", "NOT_FOUND", 404);
    // Google ne permet pas d'effacer une carte : elle devient inactive, sans prénom.
    const cfg = googleConfig();
    if (cfg && r.data.googleObjectId && r.data.cardId) await deactivateObject(cfg, r.data.cardId).catch((e) => console.error("Google Wallet", e));
    // Journal sans donnée personnelle : seulement le fait qu'une suppression a eu lieu.
    await audit({ action: "customer.selfDelete", merchantId: r.data.merchantId, targetType: "Customer" });
    return json({ ok: true, slug: (slugRow as { merchant?: { slug: string } } | null)?.merchant?.slug ?? null });
  }

  return fail("Action inconnue", "ACTION");
});

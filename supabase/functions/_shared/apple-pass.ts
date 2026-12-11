import type { SupabaseClient } from "@supabase/supabase-js";
import { env, FUNCTIONS_URL } from "./env.ts";
import { readPem, makePkpass, type AppleCerts } from "./pkpass.ts";
import { solidPng } from "./png.ts";
import { imageBytes } from "./store.ts";
import type { FullCard, LoyaltyProgram } from "./types.ts";
import { passJson } from "./pass-json.ts";
import { stripPng } from "./stamp-strip.ts";
import type { IconId, ThemeId } from "./card-themes.ts";

/** Certificats Apple depuis les secrets des Edge Functions. null si non configuré. */
export function appleCerts(): AppleCerts | null {
  const [passTypeId, teamId, cert, key, wwdr] = ["APPLE_PASS_TYPE_ID", "APPLE_TEAM_ID", "APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT"].map(env);
  if (!passTypeId || !teamId || !cert || !key || !wwdr) return null;
  return { passTypeId, teamId, cert: readPem(cert), key: readPem(key), wwdr: readPem(wwdr), keyPassword: env("APPLE_PASS_KEY_PASSWORD") || undefined };
}

/** Base du web service PassKit (fonction « wallet »). Apple l'exige en https : en local, pas de mise à jour. */
export function walletServiceUrl() {
  const url = FUNCTIONS_URL();
  return url.startsWith("https://") ? `${url}/wallet` : undefined;
}

/** Dernière actu, si elle a moins de 30 jours (Google l'efface aussi après 30 jours). */
export const currentNews = (card: Pick<FullCard, "merchant">, now = Date.now()) =>
  card.merchant.news?.find((n) => n.sentAt.getTime() > now - 30 * 86_400_000);

/** Bande d'une carte pour un solde donné (Apple et Google). */
export const cardStrip = (program: LoyaltyProgram, balance: number, photo: Uint8Array | null) =>
  stripPng({
    type: program.type,
    required: program.type === "STAMPS" ? program.stampsRequired : program.pointsRequired,
    balance,
    backgroundColor: program.backgroundColor,
    foregroundColor: program.foregroundColor,
    labelColor: program.labelColor,
    theme: program.theme as ThemeId,
    icon: program.stampIcon as IconId,
    photo,
  });

/**
 * Génère le .pkpass d'une carte. Les images sont stockées en haute définition (@3x) :
 * on les fournit sous les trois noms, iOS les réduit à la taille voulue.
 */
export async function buildApplePass(db: SupabaseClient, card: FullCard, certs: AppleCerts) {
  const program = card.merchant.program;
  if (!program) throw new Error("Programme absent");
  const images: Record<string, Uint8Array> = {};
  const put = (name: string, bytes: Uint8Array) => {
    images[`${name}.png`] = bytes;
    images[`${name}@2x.png`] = bytes;
    images[`${name}@3x.png`] = bytes;
  };
  const [logo, icon, strip] = await Promise.all([imageBytes(db, program.logoKey), imageBytes(db, program.iconKey), imageBytes(db, program.stripKey)]);
  put("icon", icon ?? solidPng(87, program.backgroundColor));
  if (logo) put("logo", logo);
  // Bande dessinée pour le solde (tampons ou barre), sur la bannière du commerçant s'il en a une.
  put("strip", cardStrip(program, card.balance, strip));
  const json = passJson({
    card,
    customer: card.customer,
    merchant: card.merchant,
    program,
    locations: card.merchant.locations,
    certs,
    hasLogo: !!logo,
    news: currentNews(card)?.body,
    webServiceURL: walletServiceUrl(),
  });
  return makePkpass(json, images, certs);
}

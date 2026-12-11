import { Buffer } from "node:buffer";
import { env } from "./env.ts";
import { readPem } from "./pkpass.ts";

// Notifications APNs pour les cartes Apple Wallet. La notification est vide ({}) : elle dit
// seulement à l'iPhone « une carte a changé », il vient ensuite la rechercher sur notre web
// service. Elle ne marche qu'en production (api.push.apple.com), pas en bac à sable.
//
// APNs n'accepte que HTTP/2 : fetch de Deno le négocie tout seul (Supabase Edge Functions).
//
// Deux façons de s'authentifier auprès d'Apple : clé .p8 (APNS_KEY_ID + APNS_P8, jeton JWT signé
// ici, conseillée) ou certificat de la carte (celui qui signe les .pkpass).

const APNS_HOST = "https://api.push.apple.com";

export type ApnsConfig =
  | { kind: "jwt"; topic: string; teamId: string; keyId: string; p8: string }
  | { kind: "cert"; topic: string; cert: string; key: string; passphrase?: string };

export type PushResult = { token: string; status: number; reason?: string };
/** Envoie une notification à un jeton d'appareil. Remplaçable dans les tests. */
export type Transport = (tokens: string[], headers: Record<string, string>) => Promise<PushResult[]>;

const setting = env;

/** Configuration APNs depuis les secrets, ou null si les notifications ne sont pas possibles. */
export function apnsConfig(): ApnsConfig | null {
  const topic = setting("APPLE_PASS_TYPE_ID");
  if (!topic) return null;
  const teamId = setting("APPLE_TEAM_ID");
  const keyId = setting("APNS_KEY_ID");
  const p8 = setting("APNS_P8");
  if (teamId && keyId && p8) return { kind: "jwt", topic, teamId, keyId, p8: readPem(p8) };
  const cert = setting("APPLE_PASS_CERT");
  const key = setting("APPLE_PASS_KEY");
  if (cert && key) return { kind: "cert", topic, cert: readPem(cert), key: readPem(key), passphrase: setting("APPLE_PASS_KEY_PASSWORD") || undefined };
  return null;
}

const b64url = (bytes: Uint8Array | string) =>
  Buffer.from(typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes).toString("base64url");

// Apple refuse un jeton de plus d'une heure et un renouvellement plus d'une fois par
// 20 minutes : on garde le même pendant 40 minutes.
let cachedJwt: { key: string; token: string; at: number } | null = null;
const JWT_TTL_MS = 40 * 60 * 1000;

/** Jeton JWT ES256 signé avec la clé .p8 (WebCrypto : marche en Node comme sur Workers). */
export async function apnsJwt(teamId: string, keyId: string, p8: string, now = Date.now()) {
  const cacheKey = `${teamId}:${keyId}`;
  if (cachedJwt && cachedJwt.key === cacheKey && now - cachedJwt.at < JWT_TTL_MS) return cachedJwt.token;
  const der = Buffer.from(p8.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64");
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const input = `${b64url(JSON.stringify({ alg: "ES256", kid: keyId }))}.${b64url(JSON.stringify({ iss: teamId, iat: Math.floor(now / 1000) }))}`;
  // WebCrypto renvoie déjà la signature au format JOSE (r || s, 64 octets).
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(input)));
  const token = `${input}.${b64url(sig)}`;
  cachedJwt = { key: cacheKey, token, at: now };
  return token;
}

/** fetch en HTTP/2. En mode certificat, client TLS avec le certificat de la carte (Deno.createHttpClient). */
function fetchTransport(cfg: ApnsConfig): Transport {
  return async (tokens, headers) => {
    // deno-lint-ignore no-explicit-any
    const D = (globalThis as any).Deno;
    const client = cfg.kind === "cert" && D?.createHttpClient ? D.createHttpClient({ cert: cfg.cert, key: cfg.key }) : undefined;
    try {
      return await Promise.all(
        tokens.map(async (token) => {
          try {
            const r = await fetch(`${APNS_HOST}/3/device/${token}`, { method: "POST", headers, body: "{}", ...(client ? { client } : {}) } as RequestInit);
            const text = await r.text();
            return { token, status: r.status, reason: text ? (JSON.parse(text).reason as string) : undefined };
          } catch (e) {
            return { token, status: 0, reason: (e as Error).message };
          }
        }),
      );
    } finally {
      client?.close();
    }
  };
}

/** Envoie la notification « carte modifiée » à chaque jeton. */
export async function sendPassPushes(tokens: string[], cfg: ApnsConfig, transport?: Transport): Promise<PushResult[]> {
  if (!tokens.length) return [];
  const headers: Record<string, string> = { "apns-topic": cfg.topic };
  if (cfg.kind === "jwt") headers.authorization = `bearer ${await apnsJwt(cfg.teamId, cfg.keyId, cfg.p8)}`;
  const send = transport ?? fetchTransport(cfg);
  return send(tokens, headers);
}

/** Jeton refusé définitivement par Apple : l'appareil a supprimé la carte ou l'appli. */
export const isDeadToken = (r: PushResult) => r.status === 410 || (r.status === 400 && (r.reason === "BadDeviceToken" || r.reason === "DeviceTokenNotForTopic"));

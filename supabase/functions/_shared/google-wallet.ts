import { Buffer } from "node:buffer";
import { APP_URL, env, FUNCTIONS_URL, publicImageUrl } from "./env.ts";
import { balanceText } from "./pass-json.ts";
import { rewardThreshold } from "./program.ts";
import type { FullCard } from "./types.ts";

// Google Wallet : une « classe » Loyalty par commerçant (design, récompense, points de vente)
// et un « objet » par carte client (solde, QR code). Changer la classe change toutes les
// cartes d'un coup ; le solde se met à jour par un PATCH sur l'objet.
// Authentification : compte de service Google (clé JSON), jeton OAuth signé en RS256.
// Tout passe par fetch + WebCrypto : marche dans un Worker comme dans Node.

const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer";

export type GoogleConfig = { issuerId: string; clientEmail: string; privateKey: string };
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Configuration depuis les secrets des Edge Functions. null si absente. */
export function googleConfig(): GoogleConfig | null {
  const get = env;
  const issuerId = get("GOOGLE_ISSUER_ID").trim();
  let raw = get("GOOGLE_SERVICE_ACCOUNT_JSON").trim();
  if (!issuerId || !raw) return null;
  // Le JSON peut être collé tel quel ou encodé en base64 (une ligne, plus simple dans un .env).
  if (!raw.startsWith("{")) raw = Buffer.from(raw, "base64").toString("utf8");
  const sa = JSON.parse(raw) as { client_email?: string; private_key?: string };
  if (!sa.client_email || !sa.private_key) return null;
  return { issuerId, clientEmail: sa.client_email, privateKey: sa.private_key };
}

export class GoogleWalletError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ── Signature RS256 ──────────────────────────────────────────────

const b64url = (b: Uint8Array | string) => Buffer.from(b).toString("base64url");
const keyCache = new Map<string, Promise<CryptoKey>>();

function importKey(pem: string) {
  let k = keyCache.get(pem);
  if (!k) {
    const der = Buffer.from(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64");
    k = crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    keyCache.set(pem, k);
  }
  return k;
}

/** JWT RS256 signé avec la clé du compte de service. */
export async function signJwt(claims: object, privateKey: string) {
  const data = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await importKey(privateKey), new TextEncoder().encode(data));
  return `${data}.${b64url(new Uint8Array(sig))}`;
}

// Jeton d'accès OAuth (valable 1 h), gardé 50 minutes en mémoire.
const tokenCache = new Map<string, { token: string; until: number }>();

async function accessToken(cfg: GoogleConfig, f: Fetch, now = Date.now()) {
  const hit = tokenCache.get(cfg.clientEmail);
  if (hit && hit.until > now) return hit.token;
  const iat = Math.floor(now / 1000);
  const assertion = await signJwt({ iss: cfg.clientEmail, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }, cfg.privateKey);
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  if (!res.ok) throw new GoogleWalletError(res.status, `OAuth Google : ${await res.text()}`);
  const { access_token } = (await res.json()) as { access_token: string };
  tokenCache.set(cfg.clientEmail, { token: access_token, until: now + 50 * 60_000 });
  return access_token;
}

/** Client REST minimal : renvoie la réponse, lève une erreur sauf pour les statuts tolérés. */
function client(cfg: GoogleConfig, f: Fetch = fetch) {
  return async (method: string, path: string, body?: object, allow: number[] = []) => {
    const res = await f(`${API}/${path}`, {
      method,
      headers: { authorization: `Bearer ${await accessToken(cfg, f)}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok && !allow.includes(res.status)) throw new GoogleWalletError(res.status, `Google Wallet ${method} ${path} : ${res.status} ${await res.text()}`);
    return res;
  };
}

// ── Contenu de la classe et de l'objet ───────────────────────────

export const classId = (cfg: GoogleConfig, merchantId: string) => `${cfg.issuerId}.m_${merchantId}`;
export const objectId = (cfg: GoogleConfig, cardId: string) => `${cfg.issuerId}.c_${cardId}`;

/** Adresse publique de la bande d'un commerce pour un solde (fonction « wallet », /img/bande). */
export const stripPath = (merchantId: string, balance: number, version: Date) => `${FUNCTIONS_URL()}/wallet/img/bande/${merchantId}/${balance}-${version.getTime()}.png`;

const text = (value: string) => ({ defaultValue: { language: "fr", value } });
const image = (url: string, desc: string) => ({ sourceUri: { uri: url }, contentDescription: text(desc) });

type ClassSource = Pick<FullCard, "merchantId"> & { merchant: FullCard["merchant"] };

/** Classe Loyalty d'un commerçant : tout ce qui est commun à ses cartes. */
export function loyaltyClass(cfg: GoogleConfig, src: ClassSource) {
  const { merchant } = src;
  const p = merchant.program!;
  const modules = [
    { id: "reward", header: "Récompense", body: p.rewardText },
    p.type === "POINTS" && { id: "rule", header: "Règle", body: `${p.pointsPerEuro} point${p.pointsPerEuro > 1 ? "s" : ""} par euro dépensé` },
    p.openingHours && { id: "hours", header: "Horaires", body: p.openingHours },
    p.terms && { id: "terms", header: "Conditions", body: p.terms },
  ].filter(Boolean);
  const links = [
    p.phone && { id: "phone", uri: `tel:${p.phone.replace(/[^+\d]/g, "")}`, description: p.phone },
    p.website && { id: "web", uri: /^https?:\/\//.test(p.website) ? p.website : `https://${p.website}`, description: "Site web" },
  ].filter(Boolean);
  return {
    id: classId(cfg, merchant.id),
    issuerName: merchant.name,
    programName: p.name,
    // Logo rond obligatoire : l'image carrée du commerçant, sinon un aplat de sa couleur.
    programLogo: image(p.iconKey ? publicImageUrl(p.iconKey) : `${FUNCTIONS_URL()}/wallet/img/couleur/${p.backgroundColor.slice(1)}`, merchant.name),
    heroImage: image(stripPath(merchant.id, 0, p.updatedAt), p.name),
    hexBackgroundColor: p.backgroundColor,
    countryCode: "BE",
    reviewStatus: "UNDER_REVIEW",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    textModulesData: modules,
    linksModuleData: { uris: links },
    // Notification de proximité (Google choisit la distance et le texte), 10 lieux au plus.
    merchantLocations: merchant.locations
      .filter((l) => l.latitude != null && l.longitude != null)
      .slice(0, 10)
      .map((l) => ({ latitude: l.latitude, longitude: l.longitude })),
  };
}

/** Partie de l'objet qui change avec le solde. */
export function objectBalance(card: FullCard) {
  const p = card.merchant.program!;
  const ready = card.balance >= rewardThreshold(p);
  return {
    loyaltyPoints: { label: p.type === "STAMPS" ? "Tampons" : "Points", balance: { string: balanceText(p, card.balance) } },
    // Bande propre au solde (tampons ou barre) ; la date de la carte dans l'adresse force Google à la recharger.
    heroImage: image(stripPath(card.merchantId, card.balance, p.updatedAt), p.name),
    textModulesData: ready ? [{ id: "ready", header: "Récompense disponible", body: `${p.rewardText} : à demander en caisse.` }] : [],
  };
}

/** Objet Loyalty d'une carte. Le QR ne contient que l'identifiant opaque, comme sur Apple. */
export function loyaltyObject(cfg: GoogleConfig, card: FullCard) {
  return {
    id: objectId(cfg, card.id),
    classId: classId(cfg, card.merchantId),
    state: "ACTIVE",
    accountName: card.customer.firstName,
    barcode: { type: "QR_CODE", value: card.serial },
    ...objectBalance(card),
  };
}

// ── Opérations ───────────────────────────────────────────────────

/** Crée la classe, ou la met à jour si elle existe déjà. */
export async function upsertClass(cfg: GoogleConfig, src: ClassSource, f?: Fetch) {
  const call = client(cfg, f);
  const body = loyaltyClass(cfg, src);
  const res = await call("POST", "loyaltyClass", body, [409]);
  if (res.status === 409) await call("PATCH", `loyaltyClass/${body.id}`, body);
}

/** Met la classe à jour si elle existe (aucune carte Google = rien à faire). */
export async function updateClassIfExists(cfg: GoogleConfig, src: ClassSource, f?: Fetch) {
  const body = loyaltyClass(cfg, src);
  const res = await client(cfg, f)("PATCH", `loyaltyClass/${body.id}`, body, [404]);
  return res.status !== 404;
}

/** Crée l'objet d'une carte, ou le remet à jour s'il existe. Renvoie son identifiant. */
export async function upsertObject(cfg: GoogleConfig, card: FullCard, f?: Fetch) {
  const call = client(cfg, f);
  const body = loyaltyObject(cfg, card);
  const res = await call("POST", "loyaltyObject", body, [409]);
  if (res.status === 409) await call("PATCH", `loyaltyObject/${body.id}`, body);
  return body.id;
}

/**
 * Met le solde à jour. `notify` déclenche une notification Google (3 au plus par carte et
 * par 24 h, actus comprises) : on la réserve donc au moment où la récompense est atteinte.
 */
export async function patchObjectBalance(cfg: GoogleConfig, card: FullCard, notify = false, f?: Fetch) {
  const body = { ...objectBalance(card), ...(notify ? { notifyPreference: "NOTIFY_ON_UPDATE" } : {}) };
  await client(cfg, f)("PATCH", `loyaltyObject/${objectId(cfg, card.id)}`, body, [404]);
}

/** Échappe le texte : Google interprète le HTML des messages (liens). */
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Ajoute une actu à la classe : elle apparaît sur toutes les cartes du commerce, avec une
 * notification (TEXT_AND_NOTIFY). Si Google refuse la notification (quota de 3 par carte et
 * par 24 h), l'actu est quand même posée, sans notification. Elle s'efface après 30 jours.
 * Renvoie false si la classe n'existe pas (aucune carte Google).
 */
export async function addClassMessage(cfg: GoogleConfig, merchantId: string, msg: { id: string; header: string; body: string; at: Date }, f?: Fetch) {
  const call = client(cfg, f);
  const path = `loyaltyClass/${classId(cfg, merchantId)}/addMessage`;
  const message = (messageType: string) => ({
    message: {
      id: msg.id,
      header: msg.header,
      body: escapeHtml(msg.body),
      messageType,
      displayInterval: { start: { date: msg.at.toISOString() }, end: { date: new Date(msg.at.getTime() + 30 * 86_400_000).toISOString() } },
    },
  });
  const res = await call("POST", path, message("TEXT_AND_NOTIFY"), [400, 404, 429]);
  if (res.status === 404) return false;
  if (!res.ok) {
    console.warn("Google Wallet : notification refusée, actu posée sans notification", res.status);
    await call("POST", path, message("TEXT"));
  }
  return true;
}

/** Carte supprimée par le client : elle devient inactive dans Google Wallet, sans prénom. */
export async function deactivateObject(cfg: GoogleConfig, cardId: string, f?: Fetch) {
  await client(cfg, f)("PATCH", `loyaltyObject/${objectId(cfg, cardId)}`, { state: "INACTIVE", accountName: "" }, [404]);
}

/** Lien « Ajouter à Google Wallet » : JWT court qui ne référence que l'objet déjà créé. */
export async function saveUrl(cfg: GoogleConfig, card: Pick<FullCard, "id" | "merchantId">, now = Date.now()) {
  const jwt = await signJwt(
    {
      iss: cfg.clientEmail,
      aud: "google",
      typ: "savetowallet",
      iat: Math.floor(now / 1000),
      origins: [APP_URL()],
      payload: { loyaltyObjects: [{ id: objectId(cfg, card.id), classId: classId(cfg, card.merchantId) }] },
    },
    cfg.privateKey,
  );
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/** Vide les caches (tests). */
export function resetGoogleCaches() {
  tokenCache.clear();
  keyCache.clear();
}

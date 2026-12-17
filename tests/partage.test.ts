import { createVerify, generateKeyPairSync } from "node:crypto";
import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { apnsJwt, isDeadToken, sendPassPushes } from "@shared/apns.ts";
import { classId, googleConfig, loyaltyClass, objectId, resetGoogleCaches, saveUrl, upsertClass, upsertObject, type Fetch, type GoogleConfig } from "@shared/google-wallet.ts";
import { pixelPng } from "@shared/png.ts";
import { defaultProgram } from "@shared/program.ts";
import type { FullCard } from "@shared/types.ts";
import { csvCell } from "@/lib/clients";
import { decodePng, posterPdf, textWidth, wrap } from "@/lib/poster-pdf";
import { withProgramType } from "@/lib/public-data";
import { buildStats } from "@/lib/stats";

// Code partagé par les pages et les Edge Functions, testé sans base ni réseau.

process.env.SUPABASE_URL = "https://projet.supabase.co";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const cfg: GoogleConfig = { issuerId: "3388000000012345678", clientEmail: "wallet@projet.iam.gserviceaccount.com", privateKey };

function verifyJwt(jwt: string) {
  const [h, p, s] = jwt.split(".");
  expect(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
  return JSON.parse(Buffer.from(p, "base64url").toString()) as Record<string, unknown>;
}

const merchantId = "11111111-1111-4111-8111-111111111111";
const card: FullCard = {
  id: "22222222-2222-4222-8222-222222222222",
  merchantId,
  customerId: "33333333-3333-4333-8333-333333333333",
  serial: "SERIAL-opaque-123",
  appleAuthToken: "jeton-jeton-jeton-jeton",
  balance: 4,
  platform: "none",
  googleObjectId: null,
  updatedAt: new Date(),
  customer: { id: "33333333-3333-4333-8333-333333333333", firstName: "Camille", email: null },
  merchant: {
    id: merchantId,
    name: "Boulangerie Démo",
    slug: "boulangerie-demo",
    email: "info@exemple.be",
    phone: "+32 65 00 00 00",
    status: "active",
    createdAt: new Date(),
    locations: [],
    news: [],
    program: { ...defaultProgram("Boulangerie Démo"), merchantId, logoKey: null, iconKey: null, stripKey: null, updatedAt: new Date(1_800_000_000_000) } as unknown as NonNullable<FullCard["merchant"]["program"]>,
  },
};

// Faux serveur Google : classes et objets en mémoire, chaque appel noté.
const store = new Map<string, Record<string, unknown>>();
const calls: { method: string; path: string }[] = [];
let tokenRequests = 0;
const fakeGoogle: Fetch = async (url, init = {}) => {
  if (url === "https://oauth2.googleapis.com/token") {
    tokenRequests++;
    expect(verifyJwt(new URLSearchParams(String(init.body)).get("assertion")!).scope).toBe("https://www.googleapis.com/auth/wallet_object.issuer");
    return Response.json({ access_token: "jeton-test", expires_in: 3600 });
  }
  const method = init.method ?? "GET";
  const path = url.replace("https://walletobjects.googleapis.com/walletobjects/v1/", "");
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  calls.push({ method, path });
  const [kind, id] = path.split("/");
  if (method === "POST") {
    const key = `${kind}/${body!.id}`;
    if (store.has(key)) return new Response("exists", { status: 409 });
    store.set(key, body!);
    return Response.json(body);
  }
  const key = `${kind}/${id}`;
  if (!store.has(key)) return new Response("not found", { status: 404 });
  store.set(key, { ...store.get(key), ...body });
  return Response.json(store.get(key));
};

describe("Google Wallet", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("décrit la classe avec un logo de secours et la bande servis par la fonction wallet", () => {
    const cls = loyaltyClass(cfg, card);
    expect(cls.id).toBe(`${cfg.issuerId}.m_${merchantId}`);
    expect(cls.programLogo.sourceUri.uri).toMatch(/^https:\/\/projet\.supabase\.co\/functions\/v1\/wallet\/img\/couleur\/[0-9a-f]{6}$/);
    expect(cls.heroImage.sourceUri.uri).toBe(`https://projet.supabase.co/functions/v1/wallet/img/bande/${merchantId}/0-1800000000000.png`);
  });

  it("crée la classe et l'objet puis les met à jour, avec un seul jeton OAuth", async () => {
    await upsertClass(cfg, card, fakeGoogle);
    const id = await upsertObject(cfg, card, fakeGoogle);
    expect(id).toBe(objectId(cfg, card.id));
    expect(store.get(`loyaltyObject/${id}`)!.barcode).toEqual({ type: "QR_CODE", value: card.serial });
    await upsertClass(cfg, card, fakeGoogle);
    await upsertObject(cfg, card, fakeGoogle);
    expect(calls.map((c) => `${c.method} ${c.path.split("/")[0]}`)).toEqual([
      "POST loyaltyClass",
      "POST loyaltyObject",
      "POST loyaltyClass",
      "PATCH loyaltyClass",
      "POST loyaltyObject",
      "PATCH loyaltyObject",
    ]);
    expect(tokenRequests).toBe(1);
  });

  it("signe un lien d'ajout qui ne contient que les identifiants", async () => {
    const url = await saveUrl(cfg, card);
    const claims = verifyJwt(url.split("/").pop()!);
    expect(claims).toMatchObject({ iss: cfg.clientEmail, aud: "google", typ: "savetowallet" });
    expect(claims.payload).toEqual({ loyaltyObjects: [{ id: objectId(cfg, card.id), classId: classId(cfg, merchantId) }] });
    expect(JSON.stringify(claims)).not.toContain("Camille");
  });

  it("lit la clé du compte de service en JSON ou en base64", () => {
    resetGoogleCaches();
    const json = JSON.stringify({ client_email: cfg.clientEmail, private_key: privateKey });
    process.env.GOOGLE_ISSUER_ID = cfg.issuerId;
    for (const v of [json, Buffer.from(json).toString("base64")]) {
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON = v;
      expect(googleConfig()).toEqual(cfg);
    }
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    expect(googleConfig()).toBeNull();
  });
});

describe("notifications APNs", () => {
  it("signe un jeton JWT ES256 vérifiable", async () => {
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
    const jwt = await apnsJwt("TEAM123456", "KEY1234567", `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----`, 1_800_000_000_000);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({ iss: "TEAM123456", iat: 1_800_000_000 });
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, Buffer.from(s, "base64url"), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
  });

  it("reconnaît les jetons morts et n'envoie rien sans appareil", async () => {
    expect(await sendPassPushes([], { kind: "cert", topic: "pass.be.test", cert: "", key: "" })).toEqual([]);
    expect(isDeadToken({ token: "x", status: 410 })).toBe(true);
    expect(isDeadToken({ token: "x", status: 400, reason: "BadDeviceToken" })).toBe(true);
    expect(isDeadToken({ token: "x", status: 429, reason: "TooManyRequests" })).toBe(false);
  });
});

describe("tableau de bord et exports", () => {
  it("compte par jour de Bruxelles sur 30 jours et 12 semaines", () => {
    const s = buildStats({ days: { "2026-12-10": 2, "2026-12-09": 1, "2026-12-07": 3 } } as never, new Date("2026-12-10T10:00:00Z"));
    expect(s.days).toHaveLength(30);
    expect(s.weeks).toHaveLength(12);
    expect(JSON.stringify(s.days.at(-1))).toContain("2");
  });

  it("neutralise les formules dans le CSV", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell(-2)).toBe("-2");
    expect(csvCell('a;"b"')).toBe('"a;""b"""');
    expect(csvCell(null)).toBe("");
  });

  it("affiche PDF : texte coupé, PNG décodé, table xref juste", () => {
    expect(textWidth("é", "F1", 1000)).toBe(556);
    expect(wrap("Un café offert après dix passages au comptoir", "F2", 13, 150).length).toBeGreaterThan(1);
    const img = decodePng(pixelPng(4, (x) => (x < 2 ? [255, 0, 0] : [0, 0, 255])))!;
    expect([...inflateSync(img.data).subarray(0, 12)]).toEqual([255, 0, 0, 255, 0, 0, 0, 0, 255, 0, 0, 255]);
    const pdf = posterPdf({
      merchantName: "Boulangerie (Démo)",
      programName: "Carte fidélité",
      rewardLine: "10 tampons : un café offert",
      url: "https://fidelite.exemple.be/c/?s=demo",
      backgroundColor: "#1a1a1a",
      foregroundColor: "#ffffff",
      logo: pixelPng(8, () => [200, 100, 0]),
    });
    const s = Buffer.from(pdf).toString("latin1");
    expect(s).toContain("/MediaBox [0 0 420 595]");
    const startxref = Number(/startxref\n(\d+)/.exec(s)![1]);
    const offsets = [...s.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });
});

describe("pages publiques", () => {
  it("convertit le type de la base et écarte un commerce sans carte", () => {
    expect(withProgramType({ program: { type: "stamps" } })?.program.type).toBe("STAMPS");
    expect(withProgramType({ program: { type: "points" } })?.program.type).toBe("POINTS");
    expect(withProgramType({ program: null })).toBeNull();
    expect(withProgramType(null)).toBeNull();
  });
});

describe("tarif des cartes", async () => {
  const { extraPacks, packsCents, PLANS } = await import("@shared/billing.ts");
  it("200 cartes comprises, puis lots de 100 à 5 €", () => {
    expect([0, 200, 201, 300, 301, 380].map(extraPacks)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(packsCents(380)).toBe(1000);
    expect(PLANS.yearly.cents).toBe(PLANS.monthly.cents * 11);
  });
});

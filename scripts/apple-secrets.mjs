// Branche Apple Wallet en ligne, à lancer par l'administrateur dans son terminal :
//   node scripts/apple-secrets.mjs <ref du projet Supabase> [Key ID de la clé APNs] [--verifier]
// Cherche pass.cer (et AuthKey_<Key ID>.p8) dans secrets/ puis dans Téléchargements, vérifie que le
// certificat va avec secrets/apple-pass.key.pem, et pose les secrets des Edge Functions sans les afficher.
// --verifier : contrôle les fichiers sans rien envoyer. Demande `npx supabase login` au préalable.
import forge from "node-forge";
import { execSync } from "node:child_process";
import { createPrivateKey } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const checkOnly = args.includes("--verifier");
const [ref, keyId] = args.filter((a) => !a.startsWith("--"));
const stop = (text) => {
  console.error(text);
  process.exit(1);
};
if (!/^[a-z]{20}$/.test(ref ?? "") || (keyId && !/^[A-Z0-9]{10}$/.test(keyId)))
  stop("Usage : node scripts/apple-secrets.mjs <ref du projet> [Key ID de 10 caractères] [--verifier]");

const WWDR_URL = "https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer";
const find = (name) => [join("secrets", name), join(homedir(), "Downloads", name)].find((f) => existsSync(f));
const toCert = (buf) => {
  const text = buf.toString("utf8");
  return text.includes("-----BEGIN CERTIFICATE-----") ? forge.pki.certificateFromPem(text) : forge.pki.certificateFromAsn1(forge.asn1.fromDer(buf.toString("binary")));
};
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");

if (!existsSync("secrets/apple-pass.key.pem")) stop("secrets/apple-pass.key.pem manque : lancez d'abord scripts/apple-csr.mjs.");
const passFile = find("pass.cer");
if (!passFile) stop("pass.cer introuvable dans secrets/ et dans Téléchargements.");
const cert = toCert(readFileSync(passFile));
const keyPem = readFileSync("secrets/apple-pass.key.pem", "utf8");
if (cert.publicKey.n.compareTo(forge.pki.privateKeyFromPem(keyPem).n) !== 0) stop(`${passFile} ne va pas avec secrets/apple-pass.key.pem : il a été créé avec une autre demande (CSR).`);

// Certificat intermédiaire d'Apple (public).
let wwdrBytes;
if (existsSync("secrets/AppleWWDRCAG4.cer")) wwdrBytes = readFileSync("secrets/AppleWWDRCAG4.cer");
else {
  const r = await fetch(WWDR_URL);
  if (!r.ok) stop(`Certificat intermédiaire d'Apple indisponible (${r.status}).`);
  wwdrBytes = Buffer.from(await r.arrayBuffer());
}
const wwdr = toCert(wwdrBytes);
let signed = false;
try {
  signed = wwdr.verify(cert);
} catch {
  /* autre émetteur */
}
if (!signed) stop("Le certificat du pass n'est pas signé par l'autorité Apple WWDR G4 attendue.");
if (cert.validity.notAfter < new Date()) stop("Le certificat du pass est expiré.");

const attr = (name) => cert.subject.attributes.find((a) => a.shortName === name || a.type === name)?.value;
const vars = {
  APPLE_PASS_TYPE_ID: attr("0.9.2342.19200300.100.1.1") ?? String(attr("CN") ?? "").replace(/^Pass Type ID:\s*/, ""),
  APPLE_TEAM_ID: attr("OU"),
  APPLE_PASS_CERT: b64(forge.pki.certificateToPem(cert)),
  APPLE_PASS_KEY: b64(keyPem),
  APPLE_WWDR_CERT: b64(forge.pki.certificateToPem(wwdr)),
};
if (!vars.APPLE_PASS_TYPE_ID?.startsWith("pass.") || !vars.APPLE_TEAM_ID) stop("Ce fichier n'est pas un certificat Pass Type ID.");

if (keyId) {
  const p8File = find(`AuthKey_${keyId}.p8`);
  if (!p8File) stop(`AuthKey_${keyId}.p8 introuvable dans secrets/ et dans Téléchargements.`);
  const p8 = readFileSync(p8File, "utf8");
  try {
    if (createPrivateKey(p8).asymmetricKeyType !== "ec") throw new Error();
  } catch {
    stop(`${p8File} n'est pas une clé .p8 valable.`);
  }
  vars.APNS_KEY_ID = keyId;
  vars.APNS_P8 = b64(p8);
}

console.log(`Pass Type ID : ${vars.APPLE_PASS_TYPE_ID}\nTeam ID      : ${vars.APPLE_TEAM_ID}\nExpire le    : ${cert.validity.notAfter.toLocaleDateString("fr-BE")}\nClé APNs     : ${keyId ?? "non fournie (pas de mise à jour automatique des cartes)"}`);
if (checkOnly) console.log("Fichiers corrects. Rien n'a été envoyé.");
else {
  const dir = mkdtempSync(join(tmpdir(), "fidelite-"));
  const file = join(dir, "secrets.env");
  try {
    writeFileSync(file, Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });
    execSync(`npx --yes supabase secrets set --env-file "${file}" --remote=${ref} --yes`, { stdio: ["ignore", "ignore", "inherit"] });
    console.log("Secrets Apple posés.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

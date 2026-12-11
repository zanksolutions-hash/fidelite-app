// Étape 2 : transforme les certificats téléchargés chez Apple en variables pour le .env et Cloudflare.
//   node scripts/apple-pem.mjs secrets/pass.cer secrets/AppleWWDRCAG4.cer
// Vérifie que le certificat correspond à la clé, lit le Pass Type ID et le Team ID,
// écrit secrets/apple-wallet.env (valeurs en base64 sur une ligne) et complète le .env local.
//   node scripts/apple-pem.mjs --print APPLE_PASS_KEY   → affiche une valeur (pour wrangler secret put)
import forge from "node-forge";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const OUT = "secrets/apple-wallet.env";

if (process.argv[2] === "--print") {
  const line = readFileSync(OUT, "utf8").split("\n").find((l) => l.startsWith(`${process.argv[3]}=`));
  if (!line) process.exit(1);
  process.stdout.write(line.slice(line.indexOf("=") + 1));
  process.exit(0);
}

const [passCer, wwdrCer] = process.argv.slice(2);
if (!passCer || !wwdrCer) {
  console.error("Usage : node scripts/apple-pem.mjs secrets/pass.cer secrets/AppleWWDRCAG4.cer");
  process.exit(1);
}
const toCert = (file) => {
  const buf = readFileSync(file);
  const text = buf.toString("utf8");
  if (text.includes("-----BEGIN CERTIFICATE-----")) return forge.pki.certificateFromPem(text);
  return forge.pki.certificateFromAsn1(forge.asn1.fromDer(buf.toString("binary")));
};
const cert = toCert(passCer);
const wwdr = toCert(wwdrCer);
const keyPem = readFileSync("secrets/apple-pass.key.pem", "utf8");
const key = forge.pki.privateKeyFromPem(keyPem);
if (cert.publicKey.n.compareTo(key.n) !== 0) {
  console.error("Ce certificat ne correspond pas à secrets/apple-pass.key.pem : il a été créé avec une autre demande (CSR).");
  process.exit(1);
}
const attr = (c, name) => c.subject.attributes.find((a) => a.shortName === name || a.name === name || a.type === name)?.value;
const passTypeId = attr(cert, "0.9.2342.19200300.100.1.1") ?? String(attr(cert, "CN") ?? "").replace(/^Pass Type ID:\s*/, "");
const teamId = attr(cert, "OU");
if (!String(wwdr.subject.getField("CN")?.value ?? "").includes("Worldwide Developer Relations")) console.warn("Attention : le 2e fichier ne semble pas être le certificat Apple WWDR.");
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
const vars = {
  APPLE_PASS_TYPE_ID: passTypeId,
  APPLE_TEAM_ID: teamId,
  APPLE_PASS_CERT: b64(forge.pki.certificateToPem(cert)),
  APPLE_PASS_KEY: b64(keyPem),
  APPLE_WWDR_CERT: b64(forge.pki.certificateToPem(wwdr)),
};
writeFileSync(OUT, Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
if (existsSync(".env")) {
  let env = readFileSync(".env", "utf8").split("\n").filter((l) => !Object.keys(vars).some((k) => l.startsWith(`${k}=`))).join("\n").trimEnd();
  env += "\n" + Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  writeFileSync(".env", env);
}
console.log(`Pass Type ID : ${passTypeId}\nTeam ID      : ${teamId}\nExpire le    : ${cert.validity.notAfter.toLocaleDateString("fr-BE")}`);
console.log(`\n${OUT} écrit et .env complété. Pour la mise en ligne, dans un terminal :`);
for (const k of Object.keys(vars)) console.log(`node scripts/apple-pem.mjs --print ${k} | npx wrangler secret put ${k}`);

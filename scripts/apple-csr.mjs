// Étape 1 du certificat Apple Wallet, sans Mac : crée la clé privée et la demande de certificat (CSR).
//   node scripts/apple-csr.mjs ton@email.be
// Produit secrets/apple-pass.key.pem (à garder secret) et secrets/apple-pass.csr (à envoyer chez Apple).
import forge from "node-forge";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const email = process.argv[2];
if (!email) {
  console.error("Usage : node scripts/apple-csr.mjs ton@email.be");
  process.exit(1);
}
mkdirSync("secrets", { recursive: true });
if (existsSync("secrets/apple-pass.key.pem")) {
  console.error("secrets/apple-pass.key.pem existe déjà : supprimez-le d'abord si vous voulez vraiment repartir de zéro.");
  process.exit(1);
}
console.log("Génération de la clé RSA 2048 bits…");
const keys = forge.pki.rsa.generateKeyPair(2048);
const csr = forge.pki.createCertificationRequest();
csr.publicKey = keys.publicKey;
csr.setSubject([
  { name: "emailAddress", value: email },
  { name: "commonName", value: "ZankFidelite Pass" },
  { name: "countryName", value: "BE" },
]);
csr.sign(keys.privateKey, forge.md.sha256.create());
writeFileSync("secrets/apple-pass.key.pem", forge.pki.privateKeyToPem(keys.privateKey));
writeFileSync("secrets/apple-pass.csr", forge.pki.certificationRequestToPem(csr));
console.log("OK : secrets/apple-pass.csr à envoyer sur developer.apple.com (voir docs/apple-wallet.md).");

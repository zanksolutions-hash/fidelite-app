// Vérifie la clé du compte de service Google puis pose les secrets Supabase, sans rien afficher de la clé.
//   node scripts/google-secrets.mjs <ref Supabase> <Issuer ID> <fichier.json> [--verifier]
// --verifier : contrôle les fichiers et l'accès à Google, sans rien poser.
import { execSync } from "node:child_process";
import { createSign } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const checkOnly = args.includes("--verifier");
const [ref, issuerId, path] = args.filter((a) => !a.startsWith("--"));

async function main() {
  if (!/^[a-z]{20}$/.test(ref ?? "") || !/^\d{10,25}$/.test(issuerId ?? "") || !path) throw new Error("Usage : node scripts/google-secrets.mjs <ref Supabase> <Issuer ID> <fichier.json> [--verifier]");
  if (!existsSync(path)) throw new Error(`Fichier introuvable : ${path}`);
  const raw = readFileSync(path, "utf8");
  let sa;
  try {
    sa = JSON.parse(raw);
  } catch {
    throw new Error("Ce fichier n'est pas un JSON valide.");
  }
  if (sa.type !== "service_account" || !sa.client_email || !sa.private_key) throw new Error("Ce fichier n'est pas une clé de compte de service.");
  console.log(`Compte de service : ${sa.client_email}\nIssuer ID         : ${issuerId}`);

  const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/wallet_object.issuer", aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 600 })}`;
  const assertion = `${data}.${createSign("RSA-SHA256").update(data).sign(sa.private_key, "base64url")}`;
  const tok = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!tok.ok) throw new Error(`Google refuse la clé (${tok.status}).`);
  const { access_token } = await tok.json();
  const res = await fetch(`https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass?issuerId=${issuerId}`, { headers: { authorization: `Bearer ${access_token}` } });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(`Accès refusé par Google Wallet (${res.status}) : ${e.error?.message ?? "sans détail"}\nVérifie que l'API est activée et que le compte de service est invité dans la console Wallet.`);
  }
  console.log("Accès Google Wallet : OK");

  if (checkOnly) return console.log("Rien n'a été envoyé à Supabase.");
  const dir = mkdtempSync(join(tmpdir(), "fidelite-"));
  const file = join(dir, "secrets.env");
  try {
    writeFileSync(file, `GOOGLE_ISSUER_ID=${issuerId}\nGOOGLE_SERVICE_ACCOUNT_JSON=${Buffer.from(raw).toString("base64")}\n`, { mode: 0o600 });
    execSync(`npx --yes supabase secrets set --env-file "${file}" --remote=${ref} --yes`, { stdio: ["ignore", "ignore", "inherit"] });
    console.log("Secrets Google posés.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

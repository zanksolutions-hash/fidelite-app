// Donne un mot de passe provisoire à un compte existant (super-admin, commerçant ou employé).
// À lancer par l'administrateur, la clé secrète se tape masquée et n'est jamais affichée :
//   node scripts/nouveau-mot-de-passe.mjs <ref du projet> <e-mail>
// Le mot de passe provisoire affiché est à changer à la première connexion.
import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline";

const [ref, email] = process.argv.slice(2);
if (!ref || !email) {
  console.error("Usage : node scripts/nouveau-mot-de-passe.mjs <ref du projet> <e-mail>");
  process.exit(1);
}

/** Saisie masquée (aucun caractère affiché). */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.startsWith(question)) rl.output.write(question);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

const key = process.env.SUPABASE_SECRET_KEY || (await askHidden("Clé secrète (Project Settings > API Keys, sb_secret_…) : "));
const db = createClient(`https://${ref}.supabase.co`, key, { auth: { persistSession: false } });

const { data: profile, error: e1 } = await db.from("profiles").select("id, role").eq("email", email.toLowerCase()).maybeSingle();
if (e1 || !profile) {
  console.error(e1 ? `Lecture refusée : ${e1.message}` : "Aucun compte avec cet e-mail.");
  process.exit(1);
}

const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const password = Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => alphabet[b % alphabet.length]).join("");
const { error: e2 } = await db.auth.admin.updateUserById(profile.id, { password });
if (e2) {
  console.error("Changement refusé :", e2.message);
  process.exit(1);
}
await db.from("profiles").update({ must_change_password: true }).eq("id", profile.id);
console.log(`Compte ${email} (${profile.role}) : mot de passe provisoire ${password}`);
console.log("À changer à la première connexion.");

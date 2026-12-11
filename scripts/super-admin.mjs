// Crée le compte super-admin dans Supabase. À lancer une seule fois, par l'administrateur :
//   $env:SUPABASE_URL = "https://<projet>.supabase.co"
//   $env:SUPABASE_SECRET_KEY = "<clé secrète, Project Settings > API Keys>"
//   node scripts/super-admin.mjs info@zanksolutions.be "Zank Solutions"
// Affiche un mot de passe provisoire, à remplacer à la première connexion.
import { createClient } from "@supabase/supabase-js";

const [email, name = "Super-admin"] = process.argv.slice(2);
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!email || !url || !key) {
  console.error("Usage : SUPABASE_URL et SUPABASE_SECRET_KEY posés, puis node scripts/super-admin.mjs <e-mail> [nom]");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });
const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const password = Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => alphabet[b % alphabet.length]).join("");

const { data, error } = await db.auth.admin.createUser({ email: email.toLowerCase(), password, email_confirm: true });
if (error) {
  console.error("Création refusée :", error.message);
  process.exit(1);
}
const { error: e2 } = await db
  .from("profiles")
  .insert({ id: data.user.id, email: email.toLowerCase(), name, role: "super_admin", merchant_id: null, must_change_password: true });
if (e2) {
  await db.auth.admin.deleteUser(data.user.id);
  console.error("Profil refusé :", e2.message);
  process.exit(1);
}
console.log(`Super-admin créé : ${email}\nMot de passe provisoire : ${password}\n(à remplacer à la première connexion)`);

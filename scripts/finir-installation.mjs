// Dernière étape de la mise en ligne, à lancer par l'administrateur dans son terminal :
//   node scripts/finir-installation.mjs <ref du projet> <e-mail> "<nom>"
// 1. demande le mot de passe de la boîte e-mail (saisie masquée) et le pose en secret Supabase ;
// 2. crée le compte super-admin avec la clé secrète, lue par l'outil Supabase et jamais affichée.
// Demande `npx supabase login` au préalable.
import { execSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [ref, email, name = "Super-admin"] = process.argv.slice(2);
if (!/^[a-z]{20}$/.test(ref ?? "") || !/^[^\s@"]+@[^\s@"]+$/.test(email ?? "")) {
  console.error('Usage : node scripts/finir-installation.mjs <ref du projet> <e-mail> "<nom>"');
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error("À lancer dans un vrai terminal : le mot de passe se tape au clavier.");
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const { stdin } = process;
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let value = "";
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.exit(1);
        } else if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(value);
        } else if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const smtp = await askHidden(`Mot de passe de la boîte ${email} (rien ne s'affiche, Entrée seule pour passer) : `);
if (smtp) {
  const quote = ["'", '"', "`"].find((q) => !smtp.includes(q));
  if (!quote) {
    console.error("Ce mot de passe contient les trois sortes de guillemets : posez SMTP_MDP dans le tableau de bord Supabase.");
    process.exit(1);
  }
  const dir = mkdtempSync(join(tmpdir(), "fidelite-"));
  const file = join(dir, "secrets.env");
  try {
    writeFileSync(file, `SMTP_UTILISATEUR=${email}\nSMTP_MDP=${quote}${smtp}${quote}\n`, { mode: 0o600 });
    execSync(`npx --yes supabase secrets set --env-file "${file}" --remote=${ref} --yes`, { stdio: ["ignore", "ignore", "inherit"] });
    console.log("Secrets e-mail posés.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const json = execSync(`npx --yes supabase projects api-keys --reveal --output json --remote=${ref}`, {
  stdio: ["ignore", "pipe", "ignore"],
  encoding: "utf8",
});
const key = json.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0];
if (!key) {
  console.error("Clé secrète introuvable : créez-en une dans Project Settings > API Keys, puis relancez.");
  process.exit(1);
}
const script = join(dirname(fileURLToPath(import.meta.url)), "super-admin.mjs");
const run = spawnSync(process.execPath, [script, email, name], {
  stdio: "inherit",
  env: { ...process.env, SUPABASE_URL: `https://${ref}.supabase.co`, SUPABASE_SECRET_KEY: key },
});
process.exit(run.status ?? 1);

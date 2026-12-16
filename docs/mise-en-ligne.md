# Mise en ligne (gratuite) : Supabase + GitHub Pages

- **Pages** : site statique (`npm run build` → `out/`) publié par GitHub Pages sur
  https://fidelite.zanksolutions.be (workflow `.github/workflows/pages.yml`, à chaque push sur `main`).
- **Supabase** (projet gratuit, région Irlande, eu-west-1) : base Postgres avec règles RLS, Auth (e-mail et
  mot de passe), Storage (bucket `images`) et Edge Functions `comptes`, `notify`, `wallet`, `public`.
- **Réveil** : Supabase gratuit se met en pause après 7 jours sans activité ; le workflow
  `.github/workflows/reveil.yml` fait une lecture chaque jour. GitHub coupe les tâches planifiées d'un
  dépôt sans commit depuis 60 jours : un e-mail prévient, il suffit de cliquer sur « Enable ».

Les secrets ne sont posés que par l'administrateur. Claude ne les lit ni ne les écrit.

## 1. Projet Supabase

1. https://supabase.com → **New project** : nom `zank-fidelite`, région dans l'UE (en service : Irlande, `eu-west-1`),
   mot de passe de la base gardé dans le gestionnaire de mots de passe.
2. Dans PowerShell, depuis `fidelite-app/` :
   ```powershell
   npx supabase login
   npx supabase link --project-ref <ref du projet>
   npx supabase db push --remote
   npx supabase config push
   npx supabase functions deploy --use-api
   ```
   `db push` crée les tables, règles et fonctions (`supabase/migrations/`), `config push` règle Auth
   (pas d'inscription libre, mots de passe de 10 caractères au moins) et les fonctions.
3. Secrets des Edge Functions (Project Settings > Edge Functions > Secrets, ou `npx supabase secrets set`) :
   | Secret | Valeur |
   |---|---|
   | `APP_URL` | `https://fidelite.zanksolutions.be` |
   | `SMTP_UTILISATEUR`, `SMTP_MDP` | boîte info@zanksolutions.be chez OVH (port 465) |
   | `APPLE_*`, `APNS_KEY_ID`, `APNS_P8` | voir `docs/apple-wallet.md` |
   | `GOOGLE_ISSUER_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON` | voir `docs/google-wallet.md` |
   `SUPABASE_URL` et les clés du projet sont fournis d'office aux fonctions.
   Raccourci pour l'e-mail et le super-admin (le mot de passe se tape masqué, la clé secrète n'est pas affichée) :
   `node scripts/finir-installation.mjs <ref> info@zanksolutions.be "Zank Solutions"`
4. Compte super-admin (une fois), si le raccourci n'a pas servi :
   ```powershell
   $env:SUPABASE_URL = "https://<ref>.supabase.co"
   $env:SUPABASE_SECRET_KEY = "<clé secrète, Project Settings > API Keys>"
   node scripts/super-admin.mjs info@zanksolutions.be "Zank Solutions"
   ```
   Le mot de passe provisoire affiché est à changer à la première connexion.

## 2. Dépôt GitHub et Pages

1. Pousser le dépôt sur GitHub (branche `main`). GitHub Pages gratuit demande un dépôt **public** ;
   aucun secret n'est dans le code (les clés publiables de Supabase sont faites pour être visibles).
2. Settings > Secrets and variables > Actions > **Variables** : `SUPABASE_URL`
   (`https://<ref>.supabase.co`) et `SUPABASE_PUBLISHABLE_KEY` (clé `sb_publishable_…`).
3. Settings > Pages > Source : **GitHub Actions**. Domaine personnalisé : `fidelite.zanksolutions.be`
   (le fichier `public/CNAME` le garde), puis **Enforce HTTPS** quand GitHub l'autorise.

## 3. DNS chez OVH

Zone `zanksolutions.be` : `fidelite CNAME zanksolutions-hash.github.io.` (le compte GitHub qui
publie). Le certificat https de GitHub arrive en général en moins d'une heure.

## 4. Vérifier

- `https://fidelite.zanksolutions.be/connexion/` : connexion du super-admin, création d'un commerce.
- Page d'inscription `/c/?s=<commerce>` sur un téléphone, ajout au Wallet, scan depuis `/scan`.
- Supabase > Edge Functions > Logs en cas d'erreur.

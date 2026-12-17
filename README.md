# Fideloo

Cartes de fidélité Apple Wallet et Google Wallet pour commerçants (nom provisoire).
Pages statiques (Next.js 16 en `output: "export"`) sur GitHub Pages ; tout le reste dans Supabase.

## Organisation

- `src/app/` : pages (composants client, supabase-js). Adresses sans paramètre de route :
  `/pro/clients/fiche/?id=`, `/admin/commercant/?id=`, `/c/?s=<commerce>`, `/c/carte/#<jeton>`.
- `src/lib/` : session et rôles (`session.tsx`), appels à la base (`supabase.ts` : `rpc()` renvoie
  `{ ok, data }` ou `{ ok: false, code }`, messages dans `messages.ts`), affiche PDF, exports CSV.
- `supabase/migrations/` : tables, règles RLS (isolation par commerce), fonctions SQL métier
  (scan, correction, actus, facturation, admin), file `private.wallet_queue` des cartes à mettre à jour.
- `supabase/functions/` : Edge Functions (Deno)
  - `comptes` : création des commerces, responsables et employés (clé secrète) ;
  - `notify` : vide la file et prévient Apple (APNs) et Google après un scan, une correction, un
    changement de carte ou une actu ;
  - `wallet` : web service PassKit, `.pkpass`, bouton Google Wallet, images de bande ;
  - `public` : inscription des clients, carte perdue, effacement des données.
  - `_shared/` : code commun, aussi importé par les pages (`@shared/…`).
- `scripts/` : `super-admin.mjs`, certificats Apple (`apple-csr.mjs`, `apple-secrets.mjs`), icônes.

## Développement

```powershell
npm install
npm run dev          # pages sur http://localhost:3000, avec .env.local (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
npm test             # code partagé (carte Apple, bande, Google, APNs, affiche, CSV)
npm run test:db      # base : RLS, isolation des commerces, fonctions SQL (Postgres embarqué)
npm run functions:check   # vérification des Edge Functions (deno check)
npm run build        # site statique dans out/
```

Pas encore testé de bout en bout sur un vrai projet Supabase : web service PassKit, file de mise à
jour et Google Wallet avec la base (les tests ne couvrent que leur code sans réseau).

## Mise en ligne

`docs/mise-en-ligne.md` (Supabase, GitHub Pages, DNS OVH), `docs/apple-wallet.md`, `docs/google-wallet.md`.

## Règles

- Isolation des commerces testée dans `supabase/tests/isolation.test.ts` : toute nouvelle table a ses
  règles RLS et un test.
- Facturation par virement (`private.writable()`) : essai 7 jours, 14,90 €/mois ou 163,90 €/an, 200 cartes actives comprises puis lots de 100 à 5 € par mois, 14 jours
  de grâce puis lecture seule.
- Données clients (RGPD) : prénom et e-mail facultatif, consentement à l'inscription, effacement
  depuis la page de la carte, journal sans donnée personnelle.

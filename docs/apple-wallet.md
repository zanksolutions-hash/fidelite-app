# Apple Wallet : Pass Type ID et certificat (sans Mac)

Un seul Pass Type ID sert à tous les commerçants : le nom affiché sur chaque carte est celui du commerce.
Les fichiers créés vont dans `secrets/` (ignoré par git). Ne les envoyez à personne.

## 1. Créer la clé et la demande de certificat (sur le PC)

Dans un terminal, dossier `fidelite-app` :

```
node scripts/apple-csr.mjs ton@email.be
```

Cela crée `secrets/apple-pass.key.pem` (clé privée) et `secrets/apple-pass.csr` (demande à envoyer chez Apple).

## 2. Créer le Pass Type ID

1. Ouvrir https://developer.apple.com/account et se connecter.
2. Cliquer sur **Certificates, IDs & Profiles**.
3. Dans le menu de gauche : **Identifiers**, puis le bouton **+** à côté du titre.
4. Cocher **Pass Type IDs**, puis **Continue**.
5. Description : `ZankFidelite`. Identifier : `be.zanksolutions.fidelite` (Apple ajoute `pass.` devant). Puis **Continue**, puis **Register**.

## 3. Créer le certificat du pass

1. Toujours dans **Identifiers**, en haut à droite, changer le filtre « App IDs » en **Pass Type IDs**.
2. Cliquer sur `pass.be.zanksolutions.fidelite`.
3. Dans « Production Certificates », cliquer sur **Create Certificate**.
4. **Choose File** : choisir `secrets/apple-pass.csr`, puis **Continue**.
5. Cliquer sur **Download** : le fichier `pass.cer` peut rester dans Téléchargements.

## 4. Créer la clé APNs (mises à jour automatiques)

Après un scan, la carte dans le Wallet se met à jour toute seule (notification « Solde : 4 / 10 »).
La clé se crée une seule fois et n'expire pas.

1. https://developer.apple.com/account → **Certificates, Identifiers & Profiles** → **Keys** → bouton **+**.
2. Key Name : `ZankFidelite APNs`. Cocher **Apple Push Notifications service (APNs)**.
3. Si un bouton **Configure** apparaît : Environment **Production** (ou Sandbox & Production),
   Key Restriction **Team Scoped (All Topics)**, puis **Save**.
4. **Continue** → **Register** → **Download**. Le fichier `AuthKey_XXXXXXXXXX.p8` ne se télécharge
   **qu'une fois** : en garder une copie dans `secrets/`. Noter le **Key ID** (10 caractères).

## 5. Poser les secrets

```
node scripts/apple-secrets.mjs <ref du projet Supabase> <Key ID>
```

Le script trouve les fichiers (dans `secrets/` ou Téléchargements), télécharge le certificat intermédiaire
public d'Apple, vérifie que tout correspond, puis pose les secrets des Edge Functions sans les afficher.
Avec `--verifier` en plus, il contrôle les fichiers sans rien envoyer.

## 6. Essayer sur un iPhone

1. Ouvrir `https://fidelite.zanksolutions.be/c/?s=<commerce>` dans Safari, s'inscrire, **Ajouter à Apple Wallet**.
2. Scanner la carte depuis `/scan` : quelques secondes après, le solde change dans le Wallet et la
   notification s'affiche.

L'adresse du web service écrite dans chaque carte (webServiceURL) est celle de la fonction
`wallet` du projet Supabase : si le projet change, les cartes déjà installées ne se mettent plus à jour.

## À savoir

- Le certificat expire au bout d'un an : refaire les étapes 3 et 5 (avec le même Key ID) avant l'échéance (même clé, même CSR possible).
  À l'expiration, les cartes déjà installées restent, mais plus aucune mise à jour ni nouvelle carte.
- Bouton officiel : télécharger le badge « Ajouter à Apple Wallet » en français sur
  https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/ et le déposer dans `public/badges/`.
  En attendant, un bouton noir simple le remplace.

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
5. Description : `ZankFidelite`. Identifier : `pass.be.zanksolutions.fidelite`. Puis **Continue**, puis **Register**.

## 3. Créer le certificat du pass

1. Toujours dans **Identifiers**, en haut à droite, changer le filtre « App IDs » en **Pass Type IDs**.
2. Cliquer sur `pass.be.zanksolutions.fidelite`.
3. Dans « Production Certificates », cliquer sur **Create Certificate**.
4. **Choose File** : choisir `secrets/apple-pass.csr`, puis **Continue**.
5. Cliquer sur **Download** et enregistrer le fichier dans `fidelite-app/secrets/` sous le nom `pass.cer`.

## 4. Télécharger le certificat intermédiaire d'Apple

1. Ouvrir https://www.apple.com/certificateauthority/
2. Dans « Apple Intermediate Certificates », cliquer sur **Worldwide Developer Relations - G4 (Expiring 12/10/2030)**.
3. Enregistrer le fichier dans `fidelite-app/secrets/` sous le nom `AppleWWDRCAG4.cer`.

## 5. Brancher les certificats

```
node scripts/apple-pem.mjs secrets/pass.cer secrets/AppleWWDRCAG4.cer
```

Le script vérifie que le certificat correspond à la clé, affiche le Pass Type ID, le Team ID et la date
d'expiration, complète le `.env` local et prépare `secrets/apple-wallet.env`.

## 6. Essayer sur un iPhone (en local)

1. PC et iPhone sur le même Wi-Fi.
2. Lancer le serveur ouvert au réseau : `npm run dev -- -H 0.0.0.0 -p 8822` (autoriser Node si Windows le demande).
3. Trouver l'adresse IP du PC : `ipconfig`, ligne « Adresse IPv4 » (ex. 192.168.1.20).
4. Sur l'iPhone, dans Safari : `http://192.168.1.20:8822/c/boulangerie-demo`, s'inscrire, puis **Ajouter à Apple Wallet**.

## 6 bis. Mises à jour automatiques de la carte (phase 5)

Après un scan, la carte dans le Wallet se met à jour toute seule (avec une notification
« Solde : 4 / 10 » sur l'écran verrouillé). Il faut pour cela une clé d'envoi APNs.

**Créer la clé (une seule fois, elle n'expire pas) :**
1. https://developer.apple.com/account → **Certificates, Identifiers & Profiles** → **Keys** → bouton **+**.
2. Key Name : `ZankFidelite APNs`. Cocher **Apple Push Notifications service (APNs)**.
3. Si un bouton **Configure** apparaît : Environment **Production** (ou Sandbox & Production),
   Key Restriction **Team Scoped (All Topics)**, puis **Save**.
4. **Continue** → **Register** → **Download**. Le fichier `AuthKey_XXXXXXXXXX.p8` ne se télécharge
   **qu'une fois** : le ranger dans `fidelite-app/secrets/`. Noter le **Key ID** (10 caractères).

**La brancher en local** (dans `.env`) :
```
APNS_KEY_ID="XXXXXXXXXX"
APNS_P8="<le texte donné par la commande ci-dessous>"
```
Commande PowerShell, depuis `fidelite-app` :
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("secrets\AuthKey_XXXXXXXXXX.p8"))
```
Sans clé .p8, en local seulement, le certificat de la carte (étape 5) sert aussi à l'envoi.

**Essayer sur l'iPhone :** Apple n'appelle le web service qu'en **https** : on essaie directement
sur le projet Supabase (les fonctions y sont déjà en https).
1. Poser les secrets Apple (section 7), puis ouvrir `https://fidelite.zanksolutions.be/c/?s=<commerce>`
   sur l'iPhone, s'inscrire, **Ajouter à Apple Wallet**.
2. Scanner la carte depuis `/scan` : quelques secondes après, le solde change dans le Wallet et la
   notification s'affiche.

## 7. Mise en ligne

Chaque valeur est un secret des Edge Functions, posé par l'administrateur (Supabase > Edge Functions >
Secrets, ou `npx supabase secrets set NOM=valeur`) : `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`,
`APPLE_PASS_CERT`, `APPLE_PASS_KEY`, `APPLE_WWDR_CERT`, `APPLE_PASS_KEY_PASSWORD` (si la clé en a un).
Le script de l'étape 5 affiche chaque valeur sur une ligne :

```
node scripts/apple-pem.mjs --print APPLE_PASS_KEY
```

Pour la clé APNs (conseillée), `APNS_KEY_ID` et la ligne base64 du fichier .p8 dans `APNS_P8` :
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("secrets\AuthKey_XXXXXXXXXX.p8"))
```
L'adresse du web service écrite dans chaque carte (webServiceURL) est celle de la fonction
`wallet` du projet Supabase : si le projet change, les cartes déjà installées ne se mettent plus à jour.

## À savoir

- Le certificat expire au bout d'un an : refaire les étapes 3 et 5 avant l'échéance (même clé, même CSR possible).
  À l'expiration, les cartes déjà installées restent, mais plus aucune mise à jour ni nouvelle carte.
- Bouton officiel : télécharger le badge « Ajouter à Apple Wallet » en français sur
  https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/ et le déposer dans `public/badges/`.
  En attendant, un bouton noir simple le remplace.

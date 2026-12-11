# Google Wallet : mise en place, clic par clic

Il te faut trois choses :
- un compte émetteur Google Wallet ;
- un compte de service Google Cloud (un « robot » qui parle à l'API à la place de l'app) ;
- la clé JSON de ce robot.

Compte une demi-heure. C'est gratuit.

Le PC sous Windows suffit, aucun Android n'est nécessaire pour la mise en place. Pour tester l'ajout d'une carte, il faut un téléphone Android avec Google Wallet.

## 1. Compte émetteur (Google Pay & Wallet Console)

1. Va sur https://pay.google.com/business/console et connecte-toi avec le compte Google qui gérera le service (par exemple zank.solutions@gmail.com).
2. Remplis le formulaire :
   - nom public de l'entreprise : « Zank Solutions » (pas ton nom) ;
   - pays : Belgique.
3. Accepte les conditions.
4. Sur le tableau de bord, dans la carte « Google Wallet API », clique sur **Create a pass**, puis **Build your first pass**.
5. Accepte les conditions de l'API Google Wallet.
6. Tu arrives sur le tableau de bord Google Wallet API. Note l'**Issuer ID** affiché en haut (un nombre de 19 chiffres, par exemple `3388000000022xxxxxx`).

Le compte démarre en **mode démo**. Pendant ce mode :
- seuls toi et les comptes de test ajoutés au point 4 peuvent ajouter une carte ;
- les cartes portent la mention « TEST ONLY ».

## 2. Projet Google Cloud et API

1. Va sur https://console.cloud.google.com, avec le même compte Google.
2. En haut à gauche, ouvre le sélecteur de projet, clique sur **Nouveau projet**, nomme-le `zank-fidelite`, puis clique sur **Créer**.
3. Vérifie que le projet `zank-fidelite` est sélectionné en haut.
4. Menu ☰ → **API et services** → **Bibliothèque**. Cherche « Google Wallet API », ouvre-la, puis clique sur **Activer**.

## 3. Compte de service et clé JSON

1. Menu ☰ → **IAM et administration** → **Comptes de service** → **+ Créer un compte de service**.
2. Nom : `wallet-fidelite`. Clique sur **Créer et continuer**, puis sur **Continuer** sans ajouter de rôle, puis sur **OK**.
3. Clique sur le compte créé. Copie son adresse e-mail (`wallet-fidelite@zank-fidelite.iam.gserviceaccount.com`) : elle sert au point 4.
4. Onglet **Clés** → **Ajouter une clé** → **Créer une clé** → **JSON** → **Créer**. Un fichier `.json` se télécharge.
5. Range ce fichier dans `fidelite-app/secrets/` (dossier ignoré par git). Ne l'envoie à personne : il donne accès à toutes les cartes.

Si Google répond « La création de clé de compte de service est désactivée » : la règle d'organisation `iam.disableServiceAccountKeyCreation` est active.
- Menu ☰ → **IAM et administration** → **Règles d'administration**.
- Cherche la règle `Disable service account key creation`.
- Clique sur **Gérer la règle** → **Remplacer la règle du parent** → **Désactivé**, puis **Définir la règle**.
- Il faut le rôle « Administrateur des règles d'administration ». Sur un compte Gmail sans organisation, la règle n'existe pas.

## 4. Autoriser le compte de service et les testeurs

1. Retourne sur https://pay.google.com/business/console.
2. Menu de gauche → **Users** (Utilisateurs) → **Invite a user**.
3. Colle l'adresse du compte de service. Dans **Access level**, choisis **Developer**, puis clique sur **Invite**.
4. Pour les testeurs pendant le mode démo : menu **Google Wallet API** → onglet **Test accounts** (Comptes de test) → ajoute l'adresse Gmail du téléphone Android de test. Ton propre compte administrateur n'a pas besoin d'y figurer.

## 5. Brancher la clé (administrateur)

1. Encode la clé en une seule ligne, dans PowerShell, depuis `fidelite-app/` :
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("secrets\zank-fidelite-xxxx.json"))
   ```
2. Pose les deux secrets des Edge Functions (Supabase > Edge Functions > Secrets) :
   `GOOGLE_ISSUER_ID` (l'Issuer ID) et `GOOGLE_SERVICE_ACCOUNT_JSON` (la longue ligne).

## 6. Essai

Google télécharge lui-même le logo et la bannière : ils sont servis par le bucket `images` et la
fonction `wallet` de Supabase, en https.

1. Sur un téléphone Android, ouvre `https://fidelite.zanksolutions.be/c/?s=<ton-commerce>` et inscris-toi. Sur la page de la carte, touche **Ajouter à Google Wallet**, puis **Enregistrer**.
2. Scanne la carte avec la PWA de scan (`/scan`). Après quelques secondes, le solde change dans Google Wallet.
3. Quand la récompense est atteinte, une notification « Récompense disponible » s'affiche.
4. Change la couleur de la carte dans `/pro/carte`. Elle change aussi dans Google Wallet, en général en moins d'une minute.

## 7. Sortir du mode démo (avant le premier vrai client)

1. Pay & Wallet Console → **Business profile** : complète l'adresse de l'entreprise (Chemin Lambiert, 7120 Estinnes, pas de numéro de maison) et le site web.
2. **Google Wallet API** → bloc **Get publishing access** → **Request publishing access**.
3. Google vérifie le compte, souvent en quelques jours, puis envoie un e-mail. La mention « TEST ONLY » disparaît des cartes.

## Bon à savoir

- **Une classe par commerce** (`<issuer>.m_<id du commerce>`) contient le logo, la couleur, la bannière, la récompense, les horaires et les points de vente. La modifier met à jour toutes les cartes d'un coup.
- **Un objet par carte** (`<issuer>.c_<id de la carte>`) contient le solde, le QR code et le prénom. Le QR contient le même identifiant opaque que la carte Apple : la PWA de scan lit les deux.
- **Notifications** : Google en accepte 3 par carte et par 24 heures, actus comprises. Un scan ne notifie donc que lorsque la récompense est atteinte, pour garder le quota pour les actus (phase 7).
- **Points de vente** : 10 au plus. Google peut afficher la carte quand le client passe près du commerce ; c'est Google qui choisit la distance et le texte.
- **Suppression par le client** : Google ne permet pas d'effacer une carte. Elle devient inactive et son prénom est retiré.
- **Couleur du texte** : Google la choisit lui-même (blanc ou noir) selon la couleur de fond.
- **Pas d'image carrée** : le logo est alors un rond de la couleur de la carte. Pour un vrai logo, mets une image carrée dans `/pro/carte`.

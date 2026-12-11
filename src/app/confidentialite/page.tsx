import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Politique de confidentialité" };

// Modèle à faire relire (RGPD). Les passages entre crochets sont à compléter.
export default function Privacy() {
  return (
    <LegalPage title="Politique de confidentialité">
      <h2>Qui traite vos données ?</h2>
      <p>
        Le commerce qui vous propose la carte de fidélité est responsable du traitement. Zank Solutions (Chemin Lambiert, 7120 Estinnes, BCE
        1033.509.066) fournit le service ZankFidélité et agit comme sous-traitant pour son compte.
      </p>
      <h2>Quelles données ?</h2>
      <ul>
        <li>votre prénom et, si vous le donnez, votre adresse e-mail ;</li>
        <li>votre solde, vos passages et les récompenses reçues (date, commerce, montant éventuel en points) ;</li>
        <li>pour les mises à jour Apple Wallet, un identifiant technique de votre appareil (pas votre nom ni votre numéro).</li>
      </ul>
      <p>Le QR code de la carte ne contient qu&apos;un identifiant aléatoire, aucune donnée personnelle.</p>
      <h2>Pourquoi ?</h2>
      <p>Pour gérer votre carte de fidélité, vous envoyer le lien de votre carte et, si le commerce le fait, de courtes actualités sur la carte. Base légale : votre consentement (art. 6.1.a RGPD).</p>
      <h2>Combien de temps ?</h2>
      <p>Tant que votre carte existe. Une carte inactive depuis [24] mois est supprimée. [durée à confirmer]</p>
      <h2>Qui y a accès ?</h2>
      <p>
        Le commerce et ses employés, Zank Solutions pour la maintenance, et nos hébergeurs : Supabase (données stockées à Francfort, dans l&apos;Union
        européenne) et GitHub (pages du site, sans aucune donnée client). Apple et Google reçoivent le contenu de la carte quand vous l&apos;ajoutez à leur Wallet. Rien n&apos;est vendu ni utilisé pour de
        la publicité.
      </p>
      <h2>Vos droits</h2>
      <p>
        Vous pouvez supprimer votre carte et toutes vos données à tout moment depuis la page de votre carte (lien « Supprimer ma carte et mes données »).
        Pour l&apos;accès, la rectification ou toute question : [e-mail de contact à compléter]. Vous pouvez aussi saisir l&apos;Autorité de protection des
        données (www.autoriteprotectiondonnees.be).
      </p>
    </LegalPage>
  );
}

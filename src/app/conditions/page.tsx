import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Conditions d'utilisation" };

// Modèle à faire relire.
export default function Terms() {
  return (
    <LegalPage title="Conditions d'utilisation">
      <h2>Le service</h2>
      <p>
        Fideloo, édité par Zank Solutions (Chemin Lambiert, 7120 Estinnes, BCE 1033.509.066), permet aux commerces de proposer une carte de
        fidélité numérique dans Apple Wallet et Google Wallet.
      </p>
      <h2>Pour les clients</h2>
      <ul>
        <li>La carte est gratuite et personnelle ; elle ne peut pas être échangée contre de l&apos;argent.</li>
        <li>Les règles (tampons, points, récompense) sont fixées par le commerce, qui peut les modifier ou arrêter son programme.</li>
        <li>Le commerce reste seul responsable de l&apos;attribution des récompenses.</li>
      </ul>
      <h2>Pour les commerçants</h2>
      <ul>
        <li>L&apos;accès est réservé aux commerces. Essai gratuit de 7 jours, puis 14,90 € par mois ou 163,90 € par an (un mois offert), franchise de TVA, payés par virement.</li>
        <li>Chaque formule comprend 200 cartes actives. Une carte est active si elle a été créée ou utilisée en caisse au cours des 12 derniers mois ; une carte effacée par son client ne compte plus. Au-delà, chaque lot de 100 cartes actives coûte 5 € par mois (5 centimes la carte), ajouté à la facture de chaque mois.</li>
        <li>L&apos;abonnement vaut pour la période payée et ne se renouvelle pas tout seul. Sans nouveau paiement, l&apos;accès reste complet 14 jours, puis passe en lecture seule.</li>
        <li>Le commerçant est responsable des données de ses clients et du contenu des actualités envoyées.</li>
        <li>Il garde ses identifiants confidentiels et peut exporter ses clients à tout moment.</li>
      </ul>
      <h2>Responsabilité</h2>
      <p>Zank Solutions met tout en œuvre pour assurer la disponibilité du service, sans garantie d&apos;absence d&apos;interruption.</p>
      <h2>Droit applicable</h2>
      <p>Le droit belge s&apos;applique. Les tribunaux compétents sont ceux désignés par la loi.</p>
    </LegalPage>
  );
}

import { euros, PAYMENT_DAYS, PLANS, type Access } from "@shared/billing.ts";

const date = (d: Date) => d.toLocaleDateString("fr-BE", { day: "numeric", month: "long", timeZone: "Europe/Brussels" });
const jours = (n: number) => (n <= 1 ? "1 jour" : `${n} jours`);
const prix = `${euros(PLANS.monthly.cents)} par mois ou ${euros(PLANS.yearly.cents)} par an`;

/** Bandeau d'abonnement de l'espace commerçant. Rien quand l'abonnement est payé et loin de l'échéance. */
export function BillingBanner({ access }: { access: Access }) {
  const { phase, accessEnd, lockAt, daysLeft } = access;
  if (phase === "paid" && daysLeft > 7) return null;

  const tone =
    phase === "readonly" ? "border-red-200 bg-red-50 text-red-900" : phase === "grace" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-neutral-200 bg-white text-neutral-700";
  let text: React.ReactNode;
  if (phase === "trial") {
    text = (
      <>
        <strong>Essai gratuit : encore {jours(daysLeft)}</strong> (jusqu&apos;au {date(accessEnd)}). Ensuite {prix} ; la facture arrive par
        e-mail, à régler par virement sous {PAYMENT_DAYS} jours.
      </>
    );
  } else if (phase === "paid") {
    text = (
      <>
        Abonnement payé jusqu&apos;au <strong>{date(accessEnd)}</strong>. La prochaine facture arrive par e-mail.
      </>
    );
  } else if (phase === "grace") {
    text = (
      <>
        <strong>Paiement attendu.</strong> Tout continue de fonctionner jusqu&apos;au {date(lockAt)} (encore {jours(daysLeft)}), puis la carte
        passe en lecture seule. Un virement déjà fait ? Il sera pris en compte à sa réception.
      </>
    );
  } else {
    text = (
      <>
        <strong>Lecture seule depuis le {date(lockAt)}.</strong> Scans, actus, inscriptions et changements de carte sont bloqués jusqu&apos;au
        paiement de la facture. Vos clients gardent leur carte dans leur Wallet, et vos données restent consultables et exportables.
      </>
    );
  }
  return (
    <div role={phase === "readonly" || phase === "grace" ? "alert" : "status"} className={`mb-6 rounded-lg border px-4 py-3 text-sm ${tone}`}>
      {text} <span className="whitespace-nowrap">Une question : info@zanksolutions.be</span>
    </div>
  );
}

import { Badge } from "@/components/ui/badge";
import type { Access } from "@shared/billing.ts";

const d = (x: Date) => x.toLocaleDateString("fr-BE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Brussels" });

/** Pastille d'abonnement pour le super-admin. */
export function BillingBadge({ access }: { access: Access }) {
  if (access.phase === "trial") return <Badge variant="outline">Essai jusqu&apos;au {d(access.accessEnd)}</Badge>;
  if (access.phase === "paid") return <Badge variant="secondary">Payé jusqu&apos;au {d(access.accessEnd)}</Badge>;
  if (access.phase === "grace") return <Badge className="bg-amber-100 text-amber-900">À relancer · bloqué le {d(access.lockAt)}</Badge>;
  return <Badge variant="destructive">Lecture seule</Badge>;
}

/** À relancer : en délai de grâce, en lecture seule, ou à 3 jours de l'échéance. */
export const toChase = (a: Access) => a.phase === "grace" || a.phase === "readonly" || a.daysLeft <= 3;

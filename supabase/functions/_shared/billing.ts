export type BillingPlan = "monthly" | "yearly";

/**
 * Abonnement payé par virement (décision du 10/12/2026, pas de Stripe).
 * Accès complet jusqu'à max(fin d'essai, payé jusqu'au), puis délai de grâce
 * (tout marche, bandeau rouge), puis lecture seule : plus de scan, d'actu, d'inscription
 * ni de changement de carte. La règle qui compte est en SQL (private.writable) : ceci ne sert qu'à l'affichage.
 * Les cartes déjà installées restent dans les Wallets.
 */

export const TRIAL_DAYS = 7;
export const GRACE_DAYS = 14;
export const PAYMENT_DAYS = 15; // délai de paiement des factures
export const PLANS: Record<BillingPlan, { label: string; cents: number; months: number }> = {
  monthly: { label: "Mensuel", cents: 1490, months: 1 },
  yearly: { label: "Annuel (1 mois offert)", cents: 16390, months: 12 },
};

/**
 * Cartes (tarif du 17/12/2026) : chaque forfait comprend 200 cartes actives (créées ou passées en
 * caisse au cours des 12 derniers mois, compte fait en SQL par private.active_cards). Au-delà,
 * lots de 100 cartes à 5 € (5 centimes la carte), ajoutés chaque mois, forfait annuel compris.
 */
export const INCLUDED_CARDS = 200;
export const PACK_SIZE = 100;
export const PACK_CENTS = 500;

export function extraPacks(activeCards: number) {
  return Math.max(0, Math.ceil((activeCards - INCLUDED_CARDS) / PACK_SIZE));
}

/** Montant des lots de cartes pour un mois. */
export function packsCents(activeCards: number) {
  return extraPacks(activeCards) * PACK_CENTS;
}

const DAY = 86_400_000;

export type AccessPhase = "trial" | "paid" | "grace" | "readonly";
export type Access = {
  phase: AccessPhase;
  /** Fin de l'accès complet (fin d'essai ou payé jusqu'au). */
  accessEnd: Date;
  /** Passage en lecture seule. */
  lockAt: Date;
  /** Jours entiers restants avant la prochaine étape (fin d'accès, ou lecture seule pendant la grâce). */
  daysLeft: number;
  writable: boolean;
};

type SubLike = { trialEndsAt: Date; paidUntil: Date | null } | null;

export function trialEnd(createdAt: Date) {
  return new Date(createdAt.getTime() + TRIAL_DAYS * DAY);
}

export function accessState(sub: SubLike, merchantCreatedAt: Date, now = new Date()): Access {
  const trial = sub?.trialEndsAt ?? trialEnd(merchantCreatedAt);
  const paid = sub?.paidUntil ?? null;
  const accessEnd = paid && paid > trial ? paid : trial;
  const lockAt = new Date(accessEnd.getTime() + GRACE_DAYS * DAY);
  const days = (d: Date) => Math.max(0, Math.ceil((d.getTime() - now.getTime()) / DAY));
  if (now < accessEnd) {
    return { phase: paid && paid > now ? "paid" : "trial", accessEnd, lockAt, daysLeft: days(accessEnd), writable: true };
  }
  if (now < lockAt) return { phase: "grace", accessEnd, lockAt, daysLeft: days(lockAt), writable: true };
  return { phase: "readonly", accessEnd, lockAt, daysLeft: 0, writable: false };
}

/** Ajoute des mois en gardant le jour (31 janvier + 1 mois = 28 ou 29 février). */
export function addMonths(d: Date, months: number) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + months);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}

export function euros(cents: number) {
  return (cents / 100).toLocaleString("fr-BE", { style: "currency", currency: "EUR" });
}

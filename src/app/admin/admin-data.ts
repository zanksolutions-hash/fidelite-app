import { accessState } from "@shared/billing.ts";

export type SubRow = { plan: "monthly" | "yearly"; trial_ends_at: string; paid_until: string | null } | null;

/** État d'abonnement calculé à partir des lignes de la base. */
export const accessOf = (sub: SubRow, createdAt: string) =>
  accessState(sub ? { trialEndsAt: new Date(sub.trial_ends_at), paidUntil: sub.paid_until ? new Date(sub.paid_until) : null } : null, new Date(createdAt));

import { useCallback, useEffect, useState } from "react";
import { accessState, packsCents, PLANS } from "@shared/billing.ts";
import { supabase } from "@/lib/supabase";

export type SubRow = { plan: "monthly" | "yearly"; trial_ends_at: string; paid_until: string | null } | null;

/** État d'abonnement calculé à partir des lignes de la base. */
export const accessOf = (sub: SubRow, createdAt: string) =>
  accessState(sub ? { trialEndsAt: new Date(sub.trial_ends_at), paidUntil: sub.paid_until ? new Date(sub.paid_until) : null } : null, new Date(createdAt));


/** Utilisation d'un commerçant (private.merchant_usage) : des nombres, jamais de données de clients. */
export type Usage = {
  id: string;
  name: string;
  slug: string;
  status: string;
  created_at: string;
  subscription: SubRow;
  hasProgram: boolean;
  customers: number;
  cards: number;
  activeCards: number;
  installed: number;
  newCards30: number;
  scans7: number;
  scans30: number;
  rewards30: number;
  news30: number;
  staff: number;
  lastScanAt: string | null;
  lastLoginAt: string | null;
};
export type Day = { day: string; scans: number; cards: number };
export type Dashboard = { merchants: Usage[]; days: Day[]; payments30: number };

export function useDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase().rpc("admin_dashboard");
    if (error) setError(true);
    else setData(data as Dashboard);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  return { data, error, reload: load };
}

/** Revenu mensuel d'un commerçant payé : forfait ramené au mois + lots de cartes. 0 en essai ou suspendu. */
export function monthlyCents(m: Usage) {
  const access = accessOf(m.subscription, m.created_at);
  if (m.status !== "active" || access.phase !== "paid") return 0;
  const plan = PLANS[m.subscription?.plan ?? "monthly"];
  return Math.round(plan.cents / plan.months) + packsCents(m.activeCards);
}

/** Jours écoulés depuis une date (null si jamais). */
export const daysSince = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null);

export const ago = (iso: string | null) => {
  const d = daysSince(iso);
  return d === null ? "jamais" : d === 0 ? "aujourd'hui" : d === 1 ? "hier" : `il y a ${d} j`;
};

export const shortDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-BE", { day: "numeric", month: "short", timeZone: "UTC" });

/** Libellés du journal. */
export const ACTIONS: Record<string, string> = {
  "user.login": "Connexion",
  "merchant.create": "Commerçant créé",
  "merchant.delete": "Commerçant supprimé",
  "merchant.suspend": "Commerçant suspendu",
  "merchant.reactivate": "Commerçant réactivé",
  "merchant.reset_password": "Nouveau mot de passe du responsable",
  "staff.create": "Employé ajouté",
  "staff.delete": "Employé retiré",
  "staff.reset_password": "Nouveau mot de passe d'un employé",
  "billing.payment": "Virement enregistré",
  "billing.dates": "Dates d'abonnement corrigées",
  "program.update": "Carte modifiée",
  "location.create": "Point de vente ajouté",
  "location.update": "Point de vente modifié",
  "location.delete": "Point de vente supprimé",
  "image.update": "Image changée",
  "image.delete": "Image retirée",
  "news.send": "Actu envoyée",
  "card.correct": "Solde corrigé",
  "export.clients": "Export des clients",
  "export.operations": "Export des passages",
};
export const actionLabel = (a: string) => ACTIONS[a] ?? a;

"use client";

import { notifyWallets } from "@/lib/card-setup";
import { message } from "@/lib/messages";
import { rpc } from "@/lib/supabase";

// Actions de l'écran de scan (responsable et employés) : fonctions SQL scan_lookup et scan_apply,
// qui vérifient le commerce, l'abonnement et la limite de 60 scans par minute.

export type ScanAction = { kind: "STAMP" } | { kind: "POINTS"; euros: number } | { kind: "REWARD" };

export type LookupResult = {
  serial: string;
  firstName: string;
  balance: number;
  threshold: number;
  rewardsRedeemed: number;
  rewardReady: boolean;
  recentSeconds: number | null;
  program: { type: "STAMPS" | "POINTS"; rewardText: string; pointsPerEuro: number };
  history: { type: string; delta: number; at: string }[];
};
export type ApplyResult = { cardId: string; delta: number; balance: number; threshold: number; rewardReady: boolean; rewardText: string };
type Res<T> = { ok: true; data: T } | { ok: false; code: string; error: string };

const SCAN_MESSAGES = {
  NOT_FOUND: "Carte inconnue pour ce commerce.",
  NO_PROGRAM: "Le programme de fidélité n'est pas encore configuré.",
  DUPLICATE: "Cette carte vient d'être scannée. Confirmez pour ajouter quand même.",
  RATE: "Trop de scans d'affilée. Patientez une minute.",
};
const failed = (code = "NETWORK") => ({ ok: false as const, code, error: message(code, SCAN_MESSAGES) });

export async function lookupAction(serial: string): Promise<Res<LookupResult>> {
  const r = await rpc<Omit<LookupResult, "program"> & { program: { type: string; rewardText: string; pointsPerEuro: number } }>("scan_lookup", { p_serial: serial.trim() });
  if (!r.ok) return failed(r.code);
  return { ok: true, data: { ...r.data, program: { ...r.data.program, type: r.data.program.type === "points" ? "POINTS" : "STAMPS" } } };
}

export async function applyAction(merchantId: string, serial: string, action: ScanAction, locationId: string | null, confirmDuplicate: boolean): Promise<Res<ApplyResult>> {
  const r = await rpc<ApplyResult>("scan_apply", {
    p_serial: serial.trim(),
    p_action: action.kind.toLowerCase(),
    p_euros: action.kind === "POINTS" ? action.euros : null,
    p_location: locationId,
    p_confirm: confirmDuplicate,
  });
  if (!r.ok) return failed(r.code);
  // La carte se met à jour dans Apple et Google Wallet (sans attendre la réponse).
  notifyWallets(merchantId);
  return r;
}

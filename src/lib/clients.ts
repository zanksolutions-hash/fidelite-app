"use client";

import { supabase } from "./supabase";

// Clients d'un commerçant : liste, fiche et export CSV (lus par les fonctions SQL du commerce).

export type ClientRow = {
  id: string;
  first_name: string;
  email: string | null;
  created_at: string;
  consent_at: string;
  card_id: string | null;
  balance: number | null;
  rewards_redeemed: number | null;
  last_scan_at: string | null;
  google: boolean;
  apple: boolean;
};

/** Wallet(s) où la carte est installée. */
export const walletsOf = (c: { apple: boolean; google: boolean }) => [c.apple && "Apple", c.google && "Google"].filter(Boolean).join(" + ") || "—";

const TYPE_LABEL = { stamp: "Tampon", points: "Points", reward: "Récompense", correction: "Correction" } as const;
export const typeLabel = (t: string) => TYPE_LABEL[t as keyof typeof TYPE_LABEL] ?? t;

/**
 * Cellule CSV pour Excel : guillemets si besoin, et une apostrophe devant =, +, -, @ pour
 * qu'un prénom piégé ne devienne pas une formule (injection CSV).
 */
export function csvCell(v: string | number | null | undefined) {
  if (v == null) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Fichier CSV au format Excel belge : séparateur « ; », BOM UTF-8, fins de ligne CRLF. */
export const toCsv = (rows: (string | number | null | undefined)[][]) => "\ufeff" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";

// « 09/12/2026 14:07 », heure de Bruxelles : lu comme une date par Excel.
const date = (d: string | null) =>
  d ? new Date(d).toLocaleString("fr-BE", { timeZone: "Europe/Brussels", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "") : "";

function download(name: string, csv: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const today = () => new Date().toISOString().slice(0, 10);

export async function exportClients() {
  const { data, error } = await supabase().rpc("export_clients");
  if (error) throw error;
  const rows = (data ?? []) as ClientRow[];
  download(
    `clients-${today()}.csv`,
    toCsv([
      ["Prénom", "E-mail", "Solde", "Récompenses obtenues", "Wallet", "Inscription", "Consentement", "Dernier passage"],
      ...rows
        .slice()
        .reverse()
        .map((c) => [c.first_name, c.email, c.balance ?? "", c.rewards_redeemed ?? "", c.card_id ? walletsOf(c) : "", date(c.created_at), date(c.consent_at), date(c.last_scan_at)]),
    ]),
  );
}

export async function exportOperations() {
  const { data, error } = await supabase().rpc("export_transactions");
  if (error) throw error;
  type T = { created_at: string; first_name: string; email: string | null; type: string; delta: number; balance_after: number; note: string | null; location: string | null; author: string | null };
  download(
    `passages-${today()}.csv`,
    toCsv([
      ["Date", "Client", "E-mail", "Opération", "Variation", "Solde après", "Note", "Point de vente", "Par"],
      ...((data ?? []) as T[]).map((t) => [date(t.created_at), t.first_name, t.email, typeLabel(t.type), t.delta, t.balance_after, t.note, t.location, t.author]),
    ]),
  );
}

"use client";

import { ArrowDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { euros } from "@shared/billing.ts";
import { ago, daysSince, monthlyCents, useDashboard, type Usage } from "../admin-data";

type Col = { id: string; label: string; hint: string; value: (m: Usage) => number; show?: (m: Usage) => string };

const COLS: Col[] = [
  { id: "activeCards", label: "Cartes actives", hint: "Créées ou passées en caisse depuis 12 mois", value: (m) => m.activeCards },
  { id: "installed", label: "Dans un Wallet", hint: "Cartes ajoutées à Apple ou Google Wallet", value: (m) => m.installed },
  { id: "newCards30", label: "Nouvelles 30 j", hint: "Cartes créées ces 30 derniers jours", value: (m) => m.newCards30 },
  { id: "scans7", label: "Passages 7 j", hint: "Tampons, points et récompenses", value: (m) => m.scans7 },
  { id: "scans30", label: "Passages 30 j", hint: "Tampons, points et récompenses", value: (m) => m.scans30 },
  { id: "rewards30", label: "Récompenses 30 j", hint: "Récompenses remises", value: (m) => m.rewards30 },
  { id: "news30", label: "Actus 30 j", hint: "Actus envoyées aux cartes", value: (m) => m.news30 },
  { id: "staff", label: "Employés", hint: "Comptes de scan", value: (m) => m.staff },
  { id: "monthly", label: "Revenu / mois", hint: "Forfait ramené au mois + lots de cartes", value: monthlyCents, show: (m) => euros(monthlyCents(m)) },
  { id: "lastScan", label: "Dernier passage", hint: "Dernier scan en caisse", value: (m) => -(daysSince(m.lastScanAt) ?? 99999), show: (m) => ago(m.lastScanAt) },
  { id: "lastLogin", label: "Dernière connexion", hint: "Responsable ou employé", value: (m) => -(daysSince(m.lastLoginAt) ?? 99999), show: (m) => ago(m.lastLoginAt) },
];

// Utilisation : comment chaque commerçant se sert de Fideloo (des nombres, aucune donnée de client).
export default function UsagePage() {
  const { data, error } = useDashboard();
  const [sort, setSort] = useState("scans30");
  if (error) return <p className="text-sm text-red-600">Chargement impossible. Rechargez la page.</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  const col = COLS.find((c) => c.id === sort)!;
  const rows = [...data.merchants].sort((a, b) => col.value(b) - col.value(a));
  const total = (c: Col) => (c.show ? null : data.merchants.reduce((s, m) => s + c.value(m), 0));

  return (
    <>
      <title>Utilisation · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Utilisation</h1>
      <p className="mt-1 text-muted-foreground">Comment chaque commerce se sert de Fideloo. Cliquez sur un titre de colonne pour trier.</p>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed bg-white/60 p-6 text-center text-muted-foreground">Aucun commerçant pour l&apos;instant.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="border-b bg-ivoire text-left text-xs text-muted-foreground">
                <th className="sticky left-0 bg-ivoire px-4 py-3 font-medium">Commerce</th>
                {COLS.map((c) => (
                  <th key={c.id} className="px-3 py-3 text-right font-medium" title={c.hint} aria-sort={sort === c.id ? "descending" : "none"}>
                    <button type="button" onClick={() => setSort(c.id)} className={`inline-flex items-center gap-1 hover:text-nuit ${sort === c.id ? "text-nuit" : ""}`}>
                      {c.label}
                      {sort === c.id && <ArrowDown className="size-3" aria-hidden />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((m) => {
                const silent = m.status === "active" && m.hasProgram && (daysSince(m.lastScanAt) ?? daysSince(m.created_at)!) >= 14;
                return (
                  <tr key={m.id} className="hover:bg-ivoire/60">
                    <td className="sticky left-0 bg-white px-4 py-3">
                      <Link href={`/admin/commercant/?id=${m.id}`} className="font-medium text-nuit hover:text-or-fonce">
                        {m.name}
                      </Link>
                      {m.status !== "active" && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">Suspendu</span>}
                      {silent && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Silencieux</span>}
                    </td>
                    {COLS.map((c) => (
                      <td key={c.id} className={`px-3 py-3 text-right tabular-nums ${sort === c.id ? "font-semibold text-nuit" : "text-muted-foreground"}`}>
                        {c.show ? c.show(m) : c.value(m)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t bg-ivoire text-xs">
                <td className="sticky left-0 bg-ivoire px-4 py-3 font-medium text-nuit">Total</td>
                {COLS.map((c) => (
                  <td key={c.id} className="px-3 py-3 text-right font-medium text-nuit tabular-nums">
                    {c.id === "monthly" ? euros(data.merchants.reduce((s, m) => s + monthlyCents(m), 0)) : total(c) ?? ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}

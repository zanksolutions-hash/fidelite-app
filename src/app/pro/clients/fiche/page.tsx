"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { balanceText } from "@shared/pass-json.ts";
import { programFromRow, type LoyaltyProgram } from "@shared/types.ts";
import { typeLabel, walletsOf } from "@/lib/clients";
import { useMerchant } from "@/lib/merchant-context";
import { rpc, supabase } from "@/lib/supabase";
import { CorrectionForm } from "./correction-form";

const fmt = (d: string | null, time = false) =>
  d ? new Date(d).toLocaleString("fr-BE", { timeZone: "Europe/Brussels", dateStyle: "short", ...(time ? { timeStyle: "short" as const } : {}) }) : "—";

type Detail = {
  customer: { id: string; first_name: string; email: string | null; created_at: string; consent_at: string };
  card: { id: string; balance: number; rewards_redeemed: number; last_scan_at: string | null; google_object_id: string | null; apple: boolean } | null;
  transactions: { id: string; type: string; delta: number; balance_after: number; note: string | null; created_at: string; author: string | null; location: string | null }[];
};

export default function ClientPage() {
  return (
    <Suspense>
      <ClientFiche />
    </Suspense>
  );
}

function ClientFiche() {
  const id = useSearchParams().get("id") ?? "";
  const { merchant } = useMerchant();
  const [data, setData] = useState<{ detail: Detail; program: LoyaltyProgram } | "missing" | null>(null);
  const load = useCallback(async () => {
    const [d, p] = await Promise.all([rpc<Detail>("client_detail", { p_customer: id }), supabase().from("programs").select("*").eq("merchant_id", merchant.id).maybeSingle()]);
    setData(d.ok && p.data ? { detail: d.data, program: programFromRow(p.data) } : "missing");
  }, [id, merchant.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (!data) return <p className="text-sm text-neutral-500">Chargement…</p>;
  if (data === "missing") return <p className="text-sm text-neutral-500">Client introuvable.</p>;
  const { program } = data;
  const { customer: client, card, transactions } = data.detail;
  const cardW = card ? { ...card, google: !!card.google_object_id } : null;

  return (
    <>
      <title>Fiche client · ZankFidélité</title>
      <Link href="/pro/clients/" className="text-sm text-neutral-500 underline">
        ← Clients
      </Link>
      <h1 className="mt-2 text-xl font-semibold">{client.first_name}</h1>
      <p className="text-sm text-neutral-500">
        {client.email ?? "Pas d'e-mail"} · inscrit le {fmt(client.created_at)} · consentement le {fmt(client.consent_at)}
      </p>

      {card && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Solde", balanceText(program, card.balance)],
              ["Récompenses obtenues", String(card.rewards_redeemed)],
              ["Wallet", walletsOf(cardW!)],
              ["Dernier passage", fmt(card.last_scan_at)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border bg-white p-4">
                <p className="text-xs uppercase text-neutral-500">{label}</p>
                <p className="mt-1 font-semibold">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-lg border bg-white p-4">
            <p className="mb-3 font-medium">Correction du solde</p>
            <CorrectionForm merchantId={merchant.id} cardId={card.id} balance={card.balance} max={program.type === "STAMPS" ? program.stampsRequired : 1_000_000} onDone={load} />
          </div>

          <h2 className="mt-8 font-medium">Historique</h2>
          <div className="mt-2 overflow-x-auto rounded-lg border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-neutral-500">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Opération</th>
                  <th className="p-3 text-right">Variation</th>
                  <th className="p-3 text-right">Solde après</th>
                  <th className="p-3">Détail</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id} className="border-t">
                    <td className="p-3 whitespace-nowrap">{fmt(t.created_at, true)}</td>
                    <td className="p-3">{typeLabel(t.type)}</td>
                    <td className="p-3 text-right tabular-nums">{t.delta > 0 ? `+${t.delta}` : t.delta}</td>
                    <td className="p-3 text-right tabular-nums">{t.balance_after}</td>
                    <td className="p-3 text-neutral-600">{[t.note, t.location, t.author].filter(Boolean).join(" · ")}</td>
                  </tr>
                ))}
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-neutral-500">
                      Aucun passage pour l&apos;instant.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

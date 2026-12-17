"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { balanceText } from "@shared/pass-json.ts";
import { programFromRow, type LoyaltyProgram } from "@shared/types.ts";
import { exportClients, exportOperations, walletsOf, type ClientRow } from "@/lib/clients";
import { useMerchant } from "@/lib/merchant-context";
import { INACTIVE_DAYS } from "@/lib/stats";
import { supabase } from "@/lib/supabase";

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels" }) : "—");

type List = { total: number; page: number; pages: number; rows: ClientRow[] };

export default function ClientsPage() {
  return (
    <Suspense>
      <Clients />
    </Suspense>
  );
}

function Clients() {
  const sp = useSearchParams();
  const { merchant } = useMerchant();
  const q = sp.get("q") ?? "";
  const inactive = sp.get("inactifs") === "1";
  const page = Number(sp.get("page")) || 1;
  const [data, setData] = useState<{ list: List; program: LoyaltyProgram | null } | null>(null);
  useEffect(() => {
    const sb = supabase();
    Promise.all([
      sb.rpc("list_clients", { p_q: q || null, p_inactive: inactive, p_page: page, p_inactive_days: INACTIVE_DAYS }),
      sb.from("programs").select("*").eq("merchant_id", merchant.id).maybeSingle(),
    ]).then(([l, p]) => setData({ list: (l.data as List) ?? { total: 0, page: 1, pages: 1, rows: [] }, program: p.data ? programFromRow(p.data) : null }));
  }, [q, inactive, page, merchant.id]);
  if (!data) return <p className="text-sm text-neutral-500">Chargement…</p>;
  const { list, program } = data;
  const link = (p: number) => `/pro/clients/?${new URLSearchParams({ ...(q ? { q } : {}), ...(inactive ? { inactifs: "1" } : {}), page: String(p) })}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <title>Clients · Fideloo</title>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Clients</h1>
        <div className="ml-auto flex gap-2 text-sm">
          <button type="button" onClick={() => exportClients().catch(() => alert("Export impossible."))} className="rounded-md border bg-white px-3 py-1.5 font-medium">
            Export clients (CSV)
          </button>
          <button type="button" onClick={() => exportOperations().catch(() => alert("Export impossible."))} className="rounded-md border bg-white px-3 py-1.5 font-medium">
            Export passages (CSV)
          </button>
        </div>
      </div>

      <form className="mt-6 flex flex-wrap items-center gap-3" action="/pro/clients/">
        <Input name="q" defaultValue={q} placeholder="Prénom ou e-mail" className="max-w-xs" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="inactifs" value="1" defaultChecked={inactive} /> Sans passage depuis {INACTIVE_DAYS} jours
        </label>
        <Button type="submit" variant="outline">
          Rechercher
        </Button>
      </form>

      <p className="mt-4 text-sm text-neutral-500">
        {list.total} client{list.total > 1 ? "s" : ""}
      </p>
      <div className="mt-2 overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500">
            <tr>
              <th className="p-3">Client</th>
              <th className="p-3">Solde</th>
              <th className="p-3">Wallet</th>
              <th className="p-3">Dernier passage</th>
              <th className="p-3">Inscription</th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((c) => {
              return (
                <tr key={c.id} className="border-t hover:bg-neutral-50">
                  <td className="p-3">
                    <Link href={`/pro/clients/fiche/?id=${c.id}`} className="font-medium underline-offset-2 hover:underline">
                      {c.first_name}
                    </Link>
                    {c.email && <p className="text-xs text-neutral-500">{c.email}</p>}
                  </td>
                  <td className="p-3 tabular-nums">{c.card_id && c.balance != null && program ? balanceText(program, c.balance) : "—"}</td>
                  <td className="p-3">{c.card_id ? walletsOf(c) : "—"}</td>
                  <td className="p-3">{fmt(c.last_scan_at)}</td>
                  <td className="p-3">{fmt(c.created_at)}</td>
                </tr>
              );
            })}
            {list.rows.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-neutral-500">
                  Aucun client.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {list.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm">
          {list.page > 1 && <Link href={link(list.page - 1)} className="underline">Précédents</Link>}
          <span className="text-neutral-500">
            Page {list.page} sur {list.pages}
          </span>
          {list.page < list.pages && <Link href={link(list.page + 1)} className="underline">Suivants</Link>}
        </div>
      )}
    </>
  );
}

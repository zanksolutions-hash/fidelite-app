"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { actionLabel } from "../admin-data";

type Entry = {
  id: string;
  action: string;
  created_at: string;
  merchant_id: string | null;
  merchant_name: string | null;
  actor_name: string | null;
  actor_role: string | null;
  details: Record<string, unknown> | null;
};

const when = new Intl.DateTimeFormat("fr-BE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Brussels" });
const ROLE: Record<string, string> = { super_admin: "admin", owner: "responsable", staff: "employé" };

/** Journal (50 lignes par page). merchantId : celui d'un commerce seulement. */
export function JournalList({ merchantId, showMerchant = true }: { merchantId: string | null; showMerchant?: boolean }) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [more, setMore] = useState(false);
  const fetchPage = useCallback(
    async (before: string | null) => {
      const { data } = await supabase().rpc("admin_journal", { p_merchant: merchantId, p_before: before });
      return (data ?? []) as Entry[];
    },
    [merchantId],
  );
  useEffect(() => {
    let live = true;
    fetchPage(null).then((r) => {
      if (!live) return;
      setRows(r);
      setMore(r.length === 50);
    });
    return () => {
      live = false;
    };
  }, [fetchPage]);

  async function loadMore() {
    const next = await fetchPage(rows!.at(-1)!.created_at);
    setRows([...rows!, ...next]);
    setMore(next.length === 50);
  }

  if (!rows) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Rien au journal.</p>;
  return (
    <div>
      <ul className="divide-y rounded-2xl border bg-white text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5">
            <span className="w-32 shrink-0 text-xs text-muted-foreground tabular-nums">{when.format(new Date(r.created_at))}</span>
            <span className={`font-medium ${r.action === "user.login" ? "text-muted-foreground" : "text-nuit"}`}>{actionLabel(r.action)}</span>
            {showMerchant && r.merchant_name && (
              r.merchant_id ? (
                <Link href={`/admin/commercant/?id=${r.merchant_id}`} className="text-or-fonce hover:underline">
                  {r.merchant_name}
                </Link>
              ) : (
                <span className="text-muted-foreground">{r.merchant_name}</span>
              )
            )}
            <span className="ml-auto text-xs text-muted-foreground">
              {r.actor_name ? `par ${r.actor_name}${r.actor_role ? ` (${ROLE[r.actor_role] ?? r.actor_role})` : ""}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {more && (
        <Button type="button" variant="outline" className="mt-3" onClick={loadMore}>
          Plus ancien
        </Button>
      )}
    </div>
  );
}

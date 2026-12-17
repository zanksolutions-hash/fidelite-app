"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { NEWS_MAX } from "@shared/inputs.ts";
import { useMerchant } from "@/lib/merchant-context";
import { supabase } from "@/lib/supabase";
import { NewsForm } from "./news-form";

const fmt = (d: string) => new Date(d).toLocaleString("fr-BE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Brussels" });

type Quota = { limit: number; used: number; left: number; next_at: string | null };
type News = { id: string; body: string; sent_at: string; apple_count: number; google_count: number; author: { name: string } | null };

export default function NewsPage() {
  const { merchant } = useMerchant();
  const [data, setData] = useState<{ quota: Quota; history: News[]; installed: number } | null>(null);
  const load = useCallback(async () => {
    const sb = supabase();
    const [q, h, st] = await Promise.all([
      sb.rpc("news_quota"),
      sb.from("news").select("id, body, sent_at, apple_count, google_count, author:profiles(name)").eq("merchant_id", merchant.id).order("sent_at", { ascending: false }).limit(50),
      sb.rpc("merchant_stats"),
    ]);
    setData({ quota: q.data as Quota, history: (h.data ?? []) as unknown as News[], installed: st.data ? st.data.apple + st.data.google : 0 });
  }, [merchant.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (!data) return <p className="text-sm text-neutral-500">Chargement…</p>;
  const { quota, history, installed } = data;
  return (
    <>
      <title>Actus · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Actus</h1>
      <p className="mt-1 text-neutral-600">
        Un message envoyé à tous vos clients qui ont la carte dans leur Wallet ({installed} carte{installed > 1 ? "s" : ""}). Il s&apos;affiche en notification
        et reste au dos de la carte pendant 30 jours.
      </p>

      <div className="mt-6 rounded-lg border bg-white p-4">
        <p className="mb-4 text-sm text-neutral-600">
          {quota.limit === 0 ? (
            <>
              Actus coupées. Réglez le nombre d&apos;envois par jour dans{" "}
              <Link href="/pro/carte/" className="underline">
                Ma carte
              </Link>
              .
            </>
          ) : (
            <>
              {quota.used} envoi{quota.used > 1 ? "s" : ""} sur {quota.limit} ces dernières 24 heures
              {quota.next_at && <> · prochain envoi possible le {fmt(quota.next_at)}</>}. Limite réglable dans{" "}
              <Link href="/pro/carte/" className="underline">
                Ma carte
              </Link>
              .
            </>
          )}
        </p>
        <NewsForm merchantId={merchant.id} max={NEWS_MAX} disabled={quota.left === 0} onSent={load} />
      </div>

      <h2 className="mt-10 font-medium">Historique</h2>
      {history.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-500">Aucune actu envoyée pour l&apos;instant.</p>
      ) : (
        <ul className="mt-3 divide-y rounded-lg border bg-white">
          {history.map((n) => (
            <li key={n.id} className="p-4">
              <p>{n.body}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {fmt(n.sent_at)}
                {n.author ? ` · ${n.author.name}` : ""} · Apple : {n.apple_count} appareil{n.apple_count > 1 ? "s" : ""} · Google : {n.google_count} carte
                {n.google_count > 1 ? "s" : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart } from "@/components/bar-chart";
import { useMerchant } from "@/lib/merchant-context";
import { buildStats, INACTIVE_DAYS, type Stats } from "@/lib/stats";
import { supabase } from "@/lib/supabase";
import { openPoster } from "@/lib/poster";

const dayLabel = (day: string, opts: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-BE", { ...opts, timeZone: "UTC" });

function Tile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-xs uppercase text-neutral-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

// Tableau de bord du commerçant : étapes de mise en place tant qu'elles ne sont pas faites, puis chiffres.
export default function ProDashboard() {
  const { merchant } = useMerchant();
  const router = useRouter();
  const [data, setData] = useState<{ stats: Stats; program: { logo_path: string | null; icon_path: string | null } } | null>(null);
  useEffect(() => {
    const sb = supabase();
    Promise.all([sb.rpc("merchant_stats", { p_inactive_days: INACTIVE_DAYS }), sb.from("programs").select("logo_path, icon_path").eq("merchant_id", merchant.id).maybeSingle()]).then(
      ([st, p]) => {
        // Première visite : l'assistant crée la carte en quelques questions.
        if (!p.data) return router.replace("/pro/assistant/");
        if (st.data) setData({ stats: buildStats(st.data), program: p.data });
      },
    );
  }, [merchant.id, router]);
  if (!data) return <p className="text-sm text-neutral-500">Chargement…</p>;
  const { stats, program } = data;
  const steps = [
    { done: true, label: "Choisir le programme (tampons ou points) et la récompense", href: "/pro/assistant/" },
    { done: !!program.logo_path && !!program.icon_path, label: "Ajouter le logo et le logo carré", href: "/pro/carte/" },
    { done: stats.locations > 0, label: "Ajouter au moins un point de vente (avec sa position)", href: "/pro/points-de-vente/" },
  ];
  return (
    <>
      <title>Tableau de bord · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Tableau de bord</h1>
      {steps.some((s) => !s.done) && <p className="mt-1 text-neutral-600">Mise en place de votre carte de fidélité.</p>}
      <ol className="mt-6 space-y-3">
        {steps.filter((s) => !s.done).length > 0 && steps.map((s, i) => (
          <li key={i} className="flex items-center gap-3 rounded-lg border bg-white p-4">
            <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs ${s.done ? "bg-green-600 text-white" : "border text-neutral-500"}`}>
              {s.done ? "✓" : i + 1}
            </span>
            <span className={s.done ? "text-neutral-500" : ""}>{s.label}</span>
            {!s.done && (
              <Link href={s.href} className="ml-auto text-sm font-medium underline">
                Faire
              </Link>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Clients" value={stats.customers} />
        <Tile label="Cartes installées" value={stats.apple + stats.google} hint={`Apple ${stats.apple} · Google ${stats.google}`} />
        <Tile label="Passages (30 j)" value={stats.visits30} />
        <Tile label="Récompenses offertes" value={stats.rewards} hint={`dont ${stats.rewards30} ces 30 derniers jours`} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border bg-white p-4">
        <p>
          <span className="font-semibold tabular-nums">{stats.inactive}</span> client{stats.inactive > 1 ? "s" : ""} sans passage depuis plus de {INACTIVE_DAYS} jours
        </p>
        <Link href="/pro/clients/?inactifs=1" className="ml-auto text-sm font-medium underline">
          Voir la liste
        </Link>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border bg-white p-4">
        <p>Affiche A5 avec le QR code d&apos;inscription, à poser sur le comptoir.</p>
        <button type="button" onClick={() => openPoster(merchant.id)} className="ml-auto text-sm font-medium underline">
          Ouvrir le PDF
        </button>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <BarChart
          title="Passages par jour (30 derniers jours)"
          unit="passages"
          data={stats.days.map((d) => ({ label: dayLabel(d.day, { weekday: "short", day: "numeric", month: "short" }), short: dayLabel(d.day, { day: "numeric", month: "numeric" }), value: d.count }))}
        />
        <BarChart
          title="Passages par semaine (12 dernières semaines)"
          unit="passages"
          data={stats.weeks.map((d) => ({ label: `Semaine du ${dayLabel(d.day, { day: "numeric", month: "long" })}`, short: dayLabel(d.day, { day: "numeric", month: "numeric" }), value: d.count }))}
        />
      </div>
    </>
  );
}

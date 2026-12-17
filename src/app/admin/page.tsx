"use client";

import { AlertCircle, ArrowRight, Clock, Moon, Palette, Store } from "lucide-react";
import Link from "next/link";
import { BarChart } from "@/components/bar-chart";
import { euros } from "@shared/billing.ts";
import { toChase } from "@/components/billing-badge";
import { accessOf, ago, daysSince, monthlyCents, shortDay, useDashboard, type Usage } from "./admin-data";

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border bg-white p-5 shadow-[0_1px_2px_rgba(20,33,61,0.06)]">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-3xl font-semibold tracking-tight text-nuit tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Watch({ icon: Icon, title, items, empty, tone }: { icon: typeof Clock; title: string; items: { m: Usage; why: string }[]; empty: string; tone: "red" | "amber" | "nuit" }) {
  const badge = { red: "bg-red-50 text-red-700", amber: "bg-amber-50 text-amber-800", nuit: "bg-or-pale text-or-fonce" }[tone];
  return (
    <section className="rounded-2xl border bg-white p-5">
      <h2 className="flex items-center gap-2 font-medium text-nuit">
        <span className={`flex size-8 items-center justify-center rounded-lg ${badge}`}>
          <Icon className="size-4" aria-hidden />
        </span>
        {title}
        {items.length > 0 && <span className="ml-auto text-sm text-muted-foreground tabular-nums">{items.length}</span>}
      </h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y text-sm">
          {items.slice(0, 6).map(({ m, why }) => (
            <li key={m.id}>
              <Link href={`/admin/commercant/?id=${m.id}`} className="flex items-center gap-3 py-2 hover:text-nuit">
                <span className="font-medium text-nuit">{m.name}</span>
                <span className="ml-auto text-right text-muted-foreground">{why}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Tableau de bord du super-admin : chiffres clés, activité de 30 jours, commerçants à surveiller.
export default function AdminDashboard() {
  const { data, error } = useDashboard();
  if (error) return <p className="text-sm text-red-600">Chargement impossible. Rechargez la page.</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Chargement…</p>;

  const live = data.merchants.filter((m) => m.status === "active");
  const withAccess = live.map((m) => ({ m, access: accessOf(m.subscription, m.created_at) }));
  const paid = withAccess.filter((x) => x.access.phase === "paid");
  const trial = withAccess.filter((x) => x.access.phase === "trial");
  const mrr = data.merchants.reduce((s, m) => s + monthlyCents(m), 0);
  const activeCards = data.merchants.reduce((s, m) => s + m.activeCards, 0);
  const installed = data.merchants.reduce((s, m) => s + m.installed, 0);
  const scans30 = data.days.reduce((s, d) => s + d.scans, 0);
  const cards30 = data.days.reduce((s, d) => s + d.cards, 0);
  const today = data.days.at(-1);

  const chase = withAccess
    .filter((x) => toChase(x.access) && x.access.phase !== "trial")
    .map(({ m, access }) => ({ m, why: access.phase === "readonly" ? "lecture seule" : access.phase === "grace" ? "paiement en retard" : `échéance dans ${plural(access.daysLeft, "jour", "jours")}` }));
  const endingTrials = trial
    .filter((x) => x.access.daysLeft <= 3)
    .map(({ m, access }) => ({ m, why: access.daysLeft === 0 ? "finit aujourd'hui" : `finit dans ${plural(access.daysLeft, "jour", "jours")}` }));
  const quiet = live
    .filter((m) => m.hasProgram && (daysSince(m.lastScanAt) ?? daysSince(m.created_at)!) >= 14)
    .map((m) => ({ m, why: m.lastScanAt ? `aucun passage depuis ${daysSince(m.lastScanAt)} j` : "aucun passage" }));
  const setup = live.filter((m) => !m.hasProgram).map((m) => ({ m, why: `créé ${ago(m.created_at)}` }));

  return (
    <>
      <title>Tableau de bord · Fideloo</title>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Tableau de bord</h1>
        <Link
          href="/admin/commercants/nouveau/"
          className="ml-auto inline-flex items-center gap-2 rounded-xl bg-nuit px-4 py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_-10px_rgba(20,33,61,0.6)] hover:bg-nuit-2"
        >
          <Store className="size-4 text-or" aria-hidden />
          Nouveau commerçant
        </Link>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Revenu mensuel" value={euros(mrr)} hint={`${plural(paid.length, "commerçant payé", "commerçants payés")} · annuels ramenés au mois`} />
        <Kpi label="Commerçants" value={String(live.length)} hint={`${paid.length} payés · ${trial.length} en essai${data.merchants.length > live.length ? ` · ${data.merchants.length - live.length} suspendus` : ""}`} />
        <Kpi label="Cartes actives" value={String(activeCards)} hint={`${installed} dans un Wallet · ${cards30} nouvelles en 30 jours`} />
        <Kpi label="Passages en caisse" value={String(scans30)} hint={`30 derniers jours · ${today?.scans ?? 0} aujourd'hui`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <BarChart title="Passages en caisse par jour" unit="passages" data={data.days.map((d) => ({ label: shortDay(d.day), short: shortDay(d.day), value: d.scans }))} />
        <BarChart title="Nouvelles cartes par jour" unit="cartes" data={data.days.map((d) => ({ label: shortDay(d.day), short: shortDay(d.day), value: d.cards }))} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Virements reçus sur 30 jours : {euros(data.payments30)}.</p>

      <h2 className="mt-10 font-heading text-2xl font-semibold text-nuit">À surveiller</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Watch icon={AlertCircle} tone="red" title="À relancer" items={chase} empty="Tous les abonnements sont à jour." />
        <Watch icon={Clock} tone="amber" title="Essais qui finissent" items={endingTrials} empty="Aucun essai ne finit dans les 3 jours." />
        <Watch icon={Moon} tone="nuit" title="Commerces silencieux" items={quiet} empty="Tous les commerces ont scanné ces 14 derniers jours." />
        <Watch icon={Palette} tone="nuit" title="Carte à configurer" items={setup} empty="Toutes les cartes sont prêtes." />
      </div>

      <div className="mt-8 flex flex-wrap gap-4 text-sm">
        <Link href="/admin/commercants/" className="inline-flex items-center gap-1 font-medium text-nuit hover:text-or-fonce">
          Tous les commerçants <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href="/admin/utilisation/" className="inline-flex items-center gap-1 font-medium text-nuit hover:text-or-fonce">
          Utilisation par commerce <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href="/admin/journal/" className="inline-flex items-center gap-1 font-medium text-nuit hover:text-or-fonce">
          Journal <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </>
  );
}

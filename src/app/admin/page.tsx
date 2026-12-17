"use client";

import { AlertCircle, Search, Store, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BillingBadge, toChase } from "@/components/billing-badge";
import { extraPacks } from "@shared/billing.ts";
import { supabase } from "@/lib/supabase";
import { accessOf, type SubRow } from "./admin-data";

type Overview = {
  active: number;
  installed: number;
  scansToday: number;
  merchants: { id: string; name: string; slug: string; status: string; created_at: string; customers: number; cards: number; activeCards: number; subscription: SubRow }[];
};

type Filter = "all" | "chase" | "trial" | "paid" | "suspended";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tous" },
  { id: "chase", label: "À relancer" },
  { id: "trial", label: "En essai" },
  { id: "paid", label: "Payés" },
  { id: "suspended", label: "Suspendus" },
];

const shadow = "shadow-[0_1px_2px_rgba(20,33,61,0.06)] hover:shadow-[0_10px_24px_-14px_rgba(20,33,61,0.35)]";

function Tile({ icon: Icon, title, hint, main, alert, href, onClick }: { icon: LucideIcon; title: string; hint: string; main?: boolean; alert?: boolean; href?: string; onClick?: () => void }) {
  const cls = `group relative flex min-h-36 w-full flex-col overflow-hidden rounded-2xl p-6 text-left transition hover:-translate-y-0.5 ${
    main ? "bg-nuit text-white shadow-[0_12px_30px_-12px_rgba(20,33,61,0.55)]" : `border bg-white ${shadow}`
  }`;
  const inner = (
    <>
      {main && <span className="absolute inset-x-6 top-0 h-0.5 bg-or" aria-hidden />}
      <span className={`flex items-center justify-center rounded-xl ${main ? "size-14 bg-white/10 text-or" : alert ? "size-12 bg-red-50 text-red-700" : "size-12 bg-or-pale text-or-fonce"}`}>
        <Icon className={main ? "size-8" : "size-6"} strokeWidth={1.6} aria-hidden />
      </span>
      <span className={`mt-auto pt-5 font-heading font-semibold tracking-tight ${main ? "text-3xl" : "text-2xl text-nuit"}`}>{title}</span>
      <span className={`mt-1 text-sm ${main ? "text-white/65" : "text-muted-foreground"}`}>{hint}</span>
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

// Accueil du super-admin : créer un commerçant, voir qui relancer, retrouver un commerce.
export default function AdminHome() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  useEffect(() => {
    supabase()
      .rpc("admin_overview")
      .then(({ data, error }) => (error ? setError(true) : setData(data as Overview)));
  }, []);

  const rows = useMemo(() => (data?.merchants ?? []).map((m) => ({ ...m, access: accessOf(m.subscription, m.created_at) })), [data]);
  const isChase = (m: (typeof rows)[number]) => m.status === "active" && toChase(m.access);
  const chase = rows.filter(isChase).length;
  const shown = rows.filter((m) => {
    const term = q.trim().toLowerCase();
    if (term && !m.name.toLowerCase().includes(term) && !m.slug.includes(term)) return false;
    if (filter === "chase") return isChase(m);
    if (filter === "trial") return m.status === "active" && m.access.phase === "trial";
    if (filter === "paid") return m.status === "active" && m.access.phase === "paid";
    if (filter === "suspended") return m.status !== "active";
    return true;
  });

  if (error) return <p className="text-sm text-red-600">Chargement impossible. Rechargez la page.</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Chargement…</p>;

  const showChase = () => {
    setFilter("chase");
    document.getElementById("commercants")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <>
      <title>Commerçants · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Votre activité</h1>

      <div className="mt-5 grid gap-3 sm:grid-cols-[1.25fr_1fr]">
        <Tile href="/admin/commercants/nouveau/" icon={Store} title="Nouveau commerçant" hint="Créer le compte et envoyer les identifiants" main />
        <Tile
          icon={AlertCircle}
          title={chase ? `${chase} à relancer` : "Personne à relancer"}
          hint={chase ? "Essai bientôt fini ou paiement en retard" : "Tous les abonnements sont à jour"}
          alert={chase > 0}
          onClick={showChase}
        />
      </div>

      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 rounded-2xl border border-or/40 bg-or-pale/60 px-6 py-3 text-sm text-muted-foreground">
        {[
          [data.active, data.active > 1 ? "commerçants actifs" : "commerçant actif"],
          [data.installed, data.installed > 1 ? "cartes installées" : "carte installée"],
          [data.scansToday, data.scansToday > 1 ? "scans aujourd'hui" : "scan aujourd'hui"],
        ].map(([n, label]) => (
          <span key={label as string}>
            <strong className="mr-1.5 font-heading text-xl text-nuit tabular-nums">{n}</strong>
            {label}
          </span>
        ))}
      </p>

      <section id="commercants" className="mt-10 scroll-mt-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-heading text-2xl font-semibold text-nuit">Commerçants</h2>
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <span className="sr-only">Rechercher un commerce</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher…"
              className="h-10 w-full rounded-xl border bg-white pr-3 pl-9 text-sm outline-none focus:border-or focus:ring-2 focus:ring-or/30"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3.5 py-1.5 text-sm transition ${filter === f.id ? "bg-nuit text-white" : "border bg-white text-muted-foreground hover:text-nuit"}`}
            >
              {f.label}
              {f.id === "chase" && chase > 0 && <span className="ml-1.5 rounded-full bg-or px-1.5 text-xs font-semibold text-nuit">{chase}</span>}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed bg-white/60 p-6 text-center text-muted-foreground">
            {rows.length === 0 ? "Aucun commerçant pour l'instant." : "Aucun commerce ne correspond."}
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {shown.map((m) => (
              <li key={m.id}>
                <Link href={`/admin/commercant/?id=${m.id}`} className={`flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border bg-white px-5 py-4 transition ${shadow}`}>
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-nuit font-heading text-lg font-semibold text-or" aria-hidden>
                    {m.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-40 flex-1">
                    <span className="block font-semibold text-nuit">{m.name}</span>
                    <span className="block text-sm text-muted-foreground">/c/?s={m.slug}</span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    <strong className="font-heading text-lg text-nuit tabular-nums">{m.customers}</strong> clients
                  </span>
                  <span className="text-sm text-muted-foreground">
                    <strong className="font-heading text-lg text-nuit tabular-nums">{m.activeCards}</strong> cartes actives
                    {extraPacks(m.activeCards) > 0 && <span className="ml-1.5 rounded-full bg-or-pale px-2 py-0.5 text-xs font-medium text-or-fonce">+{extraPacks(m.activeCards)} lot{extraPacks(m.activeCards) > 1 ? "s" : ""}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <BillingBadge access={m.access} />
                    {m.status !== "active" && <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">Suspendu</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

"use client";

import { BarChart3, Megaphone, ScanLine, UserPlus, type LucideIcon } from "lucide-react";
import { INCLUDED_CARDS } from "@shared/billing.ts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMerchant } from "@/lib/merchant-context";
import { rpc, supabase } from "@/lib/supabase";

type Today = { visits: number; customers: number; rewards: number; activeCards: number };

function Tile({ href, icon: Icon, title, hint, main, className = "" }: { href: string; icon: LucideIcon; title: string; hint: string; main?: boolean; className?: string }) {
  return (
    <Link
      href={href}
      className={`group relative flex min-h-36 flex-col overflow-hidden rounded-2xl p-6 transition hover:-translate-y-0.5 ${
        main ? "bg-nuit text-white shadow-[0_12px_30px_-12px_rgba(20,33,61,0.55)]" : "border bg-white shadow-[0_1px_2px_rgba(20,33,61,0.06)] hover:shadow-[0_10px_24px_-14px_rgba(20,33,61,0.35)]"
      } ${className}`}
    >
      {main && <span className="absolute inset-x-6 top-0 h-0.5 bg-or" aria-hidden />}
      <span className={`flex items-center justify-center rounded-xl ${main ? "size-16 bg-white/10 text-or" : "size-12 bg-or-pale text-or-fonce"}`}>
        <Icon className={main ? "size-9" : "size-6"} strokeWidth={1.6} aria-hidden />
      </span>
      <span className={`mt-auto pt-5 font-heading font-semibold tracking-tight ${main ? "text-4xl" : "text-2xl text-nuit"}`}>{title}</span>
      <span className={`mt-1 text-sm ${main ? "text-white/65" : "text-muted-foreground"}`}>{hint}</span>
    </Link>
  );
}

const plural = (n: number, word: string) => `${word}${n > 1 ? "s" : ""}`;

// Accueil du commerçant : les trois gestes du quotidien et le tableau de bord, plus les chiffres du jour.
export default function ProHome() {
  const { merchant } = useMerchant();
  const router = useRouter();
  const [today, setToday] = useState<Today | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all([supabase().from("programs").select("merchant_id").eq("merchant_id", merchant.id).maybeSingle(), rpc<Today>("merchant_today")]).then(([p, t]) => {
      // Première visite : l'assistant crée la carte en quelques questions.
      if (!p.data) return router.replace("/pro/assistant/");
      if (t.ok) setToday(t.data);
      setReady(true);
    });
  }, [merchant.id, router]);
  if (!ready) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  const date = new Date().toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long" });
  return (
    <>
      <title>Accueil · Fideloo</title>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">{merchant.name}</h1>
        <p className="text-sm first-letter:uppercase text-muted-foreground">{date}</p>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1.25fr_1fr] sm:grid-rows-2">
        <Tile href="/scan/" icon={ScanLine} title="Scanner" hint="Ajouter un tampon ou des points" main className="sm:row-span-2" />
        <Tile href="/pro/nouveau-client/" icon={UserPlus} title="Nouveau client" hint="Afficher le QR d'inscription" />
        <Tile href="/pro/actus/" icon={Megaphone} title="Envoyer une actu" hint="Un message sur toutes les cartes" />
      </div>
      <Link href="/pro/tableau/" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border bg-white px-6 py-4 shadow-[0_1px_2px_rgba(20,33,61,0.06)] transition hover:shadow-[0_10px_24px_-14px_rgba(20,33,61,0.35)]">
        <span className="flex size-10 items-center justify-center rounded-lg bg-or-pale text-or-fonce">
          <BarChart3 className="size-5" strokeWidth={1.6} aria-hidden />
        </span>
        <span className="font-heading text-xl font-semibold text-nuit">Tableau de bord</span>
        <span className="text-sm text-muted-foreground">Statistiques, clients, ma carte, points de vente, équipe, affiche</span>
      </Link>
      {today && (
        <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 rounded-2xl border border-or/40 bg-or-pale/60 px-6 py-3 text-sm text-muted-foreground">
          <span>
            <strong className="mr-1.5 font-heading text-xl text-nuit tabular-nums">{today.visits}</strong>
            {plural(today.visits, "passage")} aujourd&apos;hui
          </span>
          <span>
            <strong className="mr-1.5 font-heading text-xl text-nuit tabular-nums">{today.customers}</strong>
            {today.customers > 1 ? "nouveaux clients" : "nouveau client"}
          </span>
          <span>
            <strong className="mr-1.5 font-heading text-xl text-nuit tabular-nums">{today.rewards}</strong>
            {plural(today.rewards, "récompense")}
          </span>
          <span className="sm:ml-auto">
            <strong className="mr-1.5 font-heading text-xl text-nuit tabular-nums">{today.activeCards}</strong>
            {today.activeCards > 1 ? "cartes actives" : "carte active"} sur {INCLUDED_CARDS} comprises
          </span>
        </p>
      )}
    </>
  );
}

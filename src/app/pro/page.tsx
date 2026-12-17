"use client";

import { BarChart3, Megaphone, ScanLine, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMerchant } from "@/lib/merchant-context";
import { rpc, supabase } from "@/lib/supabase";

type Today = { visits: number; customers: number; rewards: number };

function Tile({ href, icon: Icon, title, hint, main, className = "" }: { href: string; icon: LucideIcon; title: string; hint: string; main?: boolean; className?: string }) {
  return (
    <Link
      href={href}
      className={`flex min-h-36 flex-col rounded-2xl border p-5 transition hover:-translate-y-px hover:shadow-md ${
        main ? "bg-neutral-900 text-white" : "bg-white"
      } ${className}`}
    >
      <Icon className={main ? "size-12" : "size-8"} strokeWidth={1.6} aria-hidden />
      <span className={`mt-auto pt-4 font-semibold tracking-tight ${main ? "text-3xl" : "text-xl"}`}>{title}</span>
      <span className={`mt-1 text-sm ${main ? "text-neutral-400" : "text-neutral-500"}`}>{hint}</span>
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
  if (!ready) return <p className="text-sm text-neutral-500">Chargement…</p>;
  const date = new Date().toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long" });
  return (
    <>
      <title>Accueil · ZankFidélité</title>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-xl font-semibold">{merchant.name}</h1>
        <p className="text-sm text-neutral-500">{date}</p>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1.25fr_1fr] sm:grid-rows-2">
        <Tile href="/scan/" icon={ScanLine} title="Scanner" hint="Ajouter un tampon ou des points" main className="sm:row-span-2" />
        <Tile href="/pro/nouveau-client/" icon={UserPlus} title="Nouveau client" hint="Afficher le QR d'inscription" />
        <Tile href="/pro/actus/" icon={Megaphone} title="Envoyer une actu" hint="Un message sur toutes les cartes" />
      </div>
      <Link href="/pro/tableau/" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border bg-white px-5 py-4 transition hover:shadow-md">
        <BarChart3 className="size-6" strokeWidth={1.6} aria-hidden />
        <span className="text-lg font-semibold">Tableau de bord</span>
        <span className="text-sm text-neutral-500">Statistiques, clients, ma carte, points de vente, équipe, affiche</span>
      </Link>
      {today && (
        <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 rounded-2xl bg-neutral-100 px-5 py-3 text-sm text-neutral-600">
          <span>
            <strong className="mr-1 text-base text-neutral-900 tabular-nums">{today.visits}</strong>
            {plural(today.visits, "passage")} aujourd&apos;hui
          </span>
          <span>
            <strong className="mr-1 text-base text-neutral-900 tabular-nums">{today.customers}</strong>
            {today.customers > 1 ? "nouveaux clients" : "nouveau client"}
          </span>
          <span>
            <strong className="mr-1 text-base text-neutral-900 tabular-nums">{today.rewards}</strong>
            {plural(today.rewards, "récompense")}
          </span>
        </p>
      )}
    </>
  );
}

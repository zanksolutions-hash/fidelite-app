"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/lib/session";

type NavItem = { href: string; label: string };

/** Marque Fideloo : les deux « o » finaux en or. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-heading text-xl font-semibold tracking-tight ${className}`}>
      Fidel<span className="text-or">oo</span>
    </span>
  );
}

/** En-tête commun aux espaces connectés : bandeau bleu nuit, page active soulignée d'or. */
export function AppHeader({ title, nav, userName }: { title: string; nav: NavItem[]; userName: string }) {
  const path = usePathname() ?? "";
  const active = (href: string) => (href === "/pro/" || href === "/admin/" ? path === href || path === href.slice(0, -1) : path.startsWith(href.slice(0, -1)));
  return (
    <header className="bg-nuit text-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        {title.startsWith("Fideloo") ? (
          <span className="flex items-center gap-2">
            <Wordmark />
            {title !== "Fideloo" && <span className="rounded-full border border-or/60 px-2 py-0.5 text-xs font-medium tracking-wide text-or">{title.replace(/^Fideloo\s*·\s*/, "")}</span>}
          </span>
        ) : (
          <span className="font-heading text-lg font-semibold">{title}</span>
        )}
        <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`border-b-2 py-1 transition-colors ${active(n.href) ? "border-or text-white" : "border-transparent text-white/65 hover:text-white"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <Link href="/mot-de-passe/" className="text-white/65 hover:text-white">
            {userName}
          </Link>
          <button type="button" onClick={signOut} className="rounded-md border border-white/25 px-3 py-1.5 text-white/90 transition-colors hover:border-or hover:text-white">
            Déconnexion
          </button>
        </div>
      </div>
      <div className="h-px bg-or/60" />
    </header>
  );
}

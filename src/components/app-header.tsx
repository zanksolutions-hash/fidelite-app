"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/lib/session";

type NavItem = { href: string; label: string };

/** Les deux « o » de la marque : un anneau ouvert traversé d'un V, puis un anneau plein. */
function MarkOo() {
  const ring = { fill: "none", stroke: "currentColor", strokeWidth: 16, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const box = "inline-block h-[0.54em] w-[0.54em] overflow-visible align-[-0.02em]";
  return (
    <span className="whitespace-nowrap text-or" aria-hidden="true">
      <svg viewBox="0 0 100 100" className={`${box} ml-[0.035em] mr-[0.02em]`}>
        <path {...ring} d="M88.6 39.6 A40 40 0 1 1 60.4 11.4" />
        <path {...ring} strokeWidth={19} d="M30 45 Q39 54 45 69 Q63 33 95 -5" />
      </svg>
      <svg viewBox="0 0 100 100" className={box}>
        <circle {...ring} cx="50" cy="50" r="40" />
      </svg>
    </span>
  );
}

/** Marque Fideloo : « Fidel » puis les deux « o » dessinés, en or. */
export function Wordmark({ className = "", size = "text-xl" }: { className?: string; size?: string }) {
  return (
    <span className={`font-heading font-semibold tracking-tight ${size} ${className}`} role="img" aria-label="Fideloo">
      <span aria-hidden="true">Fidel</span>
      <MarkOo />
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

"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/session";

type NavItem = { href: string; label: string };

/** En-tête commun aux espaces connectés. */
export function AppHeader({ title, nav, userName }: { title: string; nav: NavItem[]; userName: string }) {
  return (
    <header className="border-b bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <span className="font-semibold">{title}</span>
        <nav className="flex flex-wrap gap-4 text-sm text-neutral-600">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-neutral-900">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <Link href="/mot-de-passe/" className="text-neutral-600 hover:text-neutral-900">
            {userName}
          </Link>
          <Button variant="outline" size="sm" type="button" onClick={signOut}>
            Déconnexion
          </Button>
        </div>
      </div>
    </header>
  );
}

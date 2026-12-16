import Link from "next/link";

/** Gabarit des pages légales (modèles à faire relire). */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 text-neutral-800 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:font-semibold [&_p]:mt-2 [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-sm text-neutral-500">Dernière mise à jour : 16 décembre 2026</p>
      {children}
      <p className="mt-10 text-sm">
        <Link href="/confidentialite" className="underline">Confidentialité</Link> · <Link href="/conditions" className="underline">Conditions</Link>
      </p>
    </main>
  );
}

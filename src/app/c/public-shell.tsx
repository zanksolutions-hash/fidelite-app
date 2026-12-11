import Link from "next/link";
import { imageUrl } from "@/lib/supabase";

export type PublicMerchant = { id: string; name: string; slug: string };
export type PublicProgram = {
  type: "STAMPS" | "POINTS";
  name: string;
  rewardText: string;
  stampsRequired: number;
  pointsRequired: number;
  pointsPerEuro?: number;
  logoPath: string | null;
  backgroundColor: string;
  foregroundColor: string;
};

/** Mise en page publique aux couleurs du commerçant. */
export function PublicShell({ merchant, program, children }: { merchant: Pick<PublicMerchant, "name">; program: PublicProgram | null; children: React.ReactNode }) {
  const logo = imageUrl(program?.logoPath);
  return (
    <div className="min-h-dvh bg-neutral-50">
      <header style={{ background: program?.backgroundColor ?? "#1a1a1a", color: program?.foregroundColor ?? "#ffffff" }}>
        <div className="mx-auto flex max-w-md items-center gap-3 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo ? <img src={logo} alt={merchant.name} className="max-h-10 max-w-[180px] object-contain" /> : <span className="text-lg font-semibold">{merchant.name}</span>}
        </div>
      </header>
      <main className="mx-auto max-w-md px-5 py-8">{children}</main>
      <footer className="mx-auto max-w-md px-5 pb-8 text-xs text-neutral-500">
        <Link href="/confidentialite/" className="underline">Confidentialité</Link> · <Link href="/conditions/" className="underline">Conditions</Link>
      </footer>
    </div>
  );
}

/** Écran d'attente ou d'erreur, sans les couleurs d'un commerce. */
export function PublicMessage({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-5 py-16">
      <h1 className="text-xl font-semibold">{title}</h1>
      {children && <div className="mt-2 text-neutral-600">{children}</div>}
    </div>
  );
}

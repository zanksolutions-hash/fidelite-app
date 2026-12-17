"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { callFunction } from "@/lib/supabase";
import { PublicMessage, PublicShell } from "./public-shell";
import { usePublicProgram } from "./use-program";

// Page d'inscription publique (QR code posé sur le comptoir) : /c/?s=<adresse du commerce>.
export default function SignupPage() {
  return (
    <Suspense>
      <Signup />
    </Suspense>
  );
}

function Signup() {
  const params = useSearchParams();
  const slug = params.get("s");
  const data = usePublicProgram(slug);
  if (data === undefined) return <PublicMessage title="Chargement…" />;
  if (!data || !data.program)
    return (
      <>
        <title>Introuvable</title>
        <PublicMessage title="Ce commerce n'est pas disponible." />
      </>
    );
  const p = data.program;
  // QR affiché au comptoir (usage unique) : premier tampon offert.
  const counter = params.get("k");
  const rule = p.type === "STAMPS" ? `${p.stampsRequired} passages` : `${p.pointsRequired} points (${p.pointsPerEuro} par euro)`;
  return (
    <PublicShell merchant={data.merchant} program={p}>
      <title>{`Carte de fidélité ${data.merchant.name}`}</title>
      {params.get("supprime") === "1" && <p className="mb-6 rounded-lg border bg-white p-4 text-sm">Votre carte et vos données ont été supprimées.</p>}
      <h1 className="text-2xl font-semibold">{p.name}</h1>
      <p className="mt-2 text-neutral-700">
        {rule} = <strong>{p.rewardText}</strong>
      </p>
      {counter && p.type === "STAMPS" && <p className="mt-2 font-medium text-green-700">Votre premier tampon est offert.</p>}
      <p className="mt-1 text-sm text-neutral-500">La carte s&apos;ajoute à Apple Wallet ou Google Wallet, sans application à installer.</p>
      {data.open ? (
        <SignupForm slug={data.merchant.slug} counter={counter} accent={p.backgroundColor} accentText={p.foregroundColor} />
      ) : (
        <p className="mt-8 rounded-lg border bg-white p-4">Les inscriptions à cette carte sont fermées pour le moment.</p>
      )}
      <p className="mt-6 text-sm text-neutral-600">
        Déjà une carte ?{" "}
        <Link href={`/c/retrouver/?s=${data.merchant.slug}`} className="underline">
          La retrouver par e-mail
        </Link>
      </p>
    </PublicShell>
  );
}

function SignupForm({ slug, counter, accent, accentText }: { slug: string; counter: string | null; accent: string; accentText: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ field?: "firstName" | "email" | "consent"; text: string } | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const r = await callFunction<{ token?: string; sent?: boolean }>("public", {
      action: "signup",
      slug,
      firstName: String(f.get("firstName") ?? ""),
      email: String(f.get("email") ?? ""),
      consent: f.get("consent") === "on",
      counter,
    });
    setPending(false);
    if (!r.ok) {
      const field = r.code === "FIRST_NAME" ? "firstName" : r.code === "EMAIL" ? "email" : r.code === "CONSENT" ? "consent" : undefined;
      return setError({ field, text: r.error });
    }
    if (r.token) return router.push(`/c/carte/#${r.token}`);
    setSent(true);
  }

  if (sent)
    return <p className="mt-8 rounded-lg border bg-white p-4">Une carte existe déjà pour cet e-mail. Nous venons de vous envoyer son lien : ouvrez-le sur ce téléphone.</p>;
  const fieldError = (name: string) => error?.field === name && <p className="text-sm text-red-600">{error.text}</p>;
  return (
    <form onSubmit={submit} className="mt-8 space-y-5">
      <div className="space-y-2">
        <Label htmlFor="firstName">Prénom</Label>
        <Input id="firstName" name="firstName" autoComplete="given-name" required maxLength={40} className="h-11 bg-white" />
        {fieldError("firstName")}
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">E-mail (facultatif, pour retrouver votre carte)</Label>
        <Input id="email" name="email" type="email" autoComplete="email" maxLength={200} className="h-11 bg-white" />
        {fieldError("email")}
      </div>
      <label className="flex gap-3 text-sm text-neutral-700">
        <input type="checkbox" name="consent" required className="mt-0.5 size-5 shrink-0" />
        <span>
          J&apos;accepte que mon prénom, mon e-mail et mes passages soient enregistrés pour gérer ma carte de fidélité (
          <Link href="/confidentialite/" className="underline" target="_blank">
            en savoir plus
          </Link>
          ). Je peux supprimer mes données à tout moment.
        </span>
      </label>
      {fieldError("consent")}
      {error && !error.field && <p className="text-sm text-red-600">{error.text}</p>}
      <button type="submit" disabled={pending} className="h-12 w-full rounded-lg font-medium disabled:opacity-60" style={{ background: accent, color: accentText }}>
        {pending ? "Création…" : "Créer ma carte"}
      </button>
    </form>
  );
}

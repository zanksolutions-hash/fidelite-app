"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { callFunction } from "@/lib/supabase";
import { PublicMessage, PublicShell } from "../public-shell";
import { usePublicProgram } from "../use-program";

// Carte perdue : le lien est renvoyé à l'e-mail donné à l'inscription (/c/retrouver/?s=<commerce>).
export default function RecoverPage() {
  return (
    <Suspense>
      <Recover />
    </Suspense>
  );
}

function Recover() {
  const slug = useSearchParams().get("s");
  const data = usePublicProgram(slug);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (data === undefined) return <PublicMessage title="Chargement…" />;
  if (!data) return <PublicMessage title="Ce commerce n'est pas disponible." />;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const r = await callFunction("public", { action: "recover", slug, email: String(new FormData(e.currentTarget).get("email") ?? "") });
    setPending(false);
    if (r.ok) setSent(true);
    else setError(r.error);
  }

  return (
    <PublicShell merchant={data.merchant} program={data.program}>
      <title>Retrouver ma carte</title>
      <h1 className="text-2xl font-semibold">Retrouver ma carte</h1>
      <p className="mt-2 text-neutral-600">Indiquez l&apos;e-mail donné à l&apos;inscription : nous vous renvoyons le lien de votre carte.</p>
      {sent ? (
        <p className="mt-6 rounded-lg border bg-white p-4">Si une carte est liée à cet e-mail, vous allez recevoir son lien dans quelques instants.</p>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required maxLength={200} className="h-11 bg-white" />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" disabled={pending} className="h-11 w-full">
            {pending ? "Envoi…" : "Recevoir le lien"}
          </Button>
        </form>
      )}
    </PublicShell>
  );
}

"use client";

import { useState } from "react";
import { slugify } from "@shared/slug.ts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { callFunction } from "@/lib/supabase";
import { CredentialsResult } from "../../credentials-result";

function Field({ name, label, error, ...props }: { name: string; label: string; error?: string } & React.ComponentProps<"input">) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} aria-invalid={!!error} {...props} />
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

export function MerchantForm() {
  const [done, setDone] = useState<{ merchantId: string; email: string; username: string; tempPassword: string; mailed: boolean } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  if (done) return <CredentialsResult done={done} />;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    const r = await callFunction<{ merchantId: string; email: string; username: string; tempPassword: string; mailed: boolean }>("comptes", {
      action: "create_merchant",
      ...Object.fromEntries(new FormData(e.currentTarget)),
    });
    setPending(false);
    if (!r.ok) return setError(r.error);
    setDone(r);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <fieldset className="space-y-4 rounded-2xl border bg-white p-6 shadow-[0_1px_2px_rgba(20,33,61,0.06)]">
        <legend className="float-left mb-2 w-full font-heading text-lg font-semibold text-nuit">Commerce</legend>
        <Field
          name="name"
          label="Nom du commerce"
          required
          onChange={(e) => !slugTouched && setSlug(slugify(e.target.value))}
        />
        <Field
          name="slug"
          label="Adresse de la page client (/c/…)"
          required
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
        />
        <Field name="email" label="E-mail du commerce" type="email" required />
        <Field name="phone" label="Téléphone (facultatif)" type="tel" placeholder="065 12 34 56" />
      </fieldset>
      <fieldset className="space-y-4 rounded-2xl border bg-white p-6 shadow-[0_1px_2px_rgba(20,33,61,0.06)]">
        <legend className="float-left mb-2 w-full font-heading text-lg font-semibold text-nuit">Responsable (compte de connexion)</legend>
        <Field name="ownerName" label="Nom" required />
        <Field name="ownerEmail" label="E-mail de connexion" type="email" required />
      </fieldset>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Création…" : "Créer et envoyer les identifiants"}
      </Button>
    </form>
  );
}

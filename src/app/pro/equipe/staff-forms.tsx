"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { callFunction } from "@/lib/supabase";

type Done = { email: string; username: string; tempPassword: string; mailed?: boolean };

/** Mot de passe provisoire affiché une seule fois. */
function DoneBox({ done }: { done: Done }) {
  return (
    <Alert>
      <AlertDescription>
        <p>
          Identifiant de connexion : <strong>{done.username}</strong> (ou {done.email}), mot de passe provisoire : <code className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono">{done.tempPassword}</code>
        </p>
        <p className="mt-1 text-sm">{done.mailed ? "Envoyé par e-mail." : "Transmettez-le vous-même à l'employé."} Il ne sera plus affiché.</p>
      </AlertDescription>
    </Alert>
  );
}

/** merchantId : seulement depuis l'admin (le responsable gère son propre commerce). */
export function AddStaffForm({ onDone, merchantId }: { onDone: () => void; merchantId?: string }) {
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setPending(true);
    const r = await callFunction<Done>("comptes", { action: "create_staff", name: f.get("name"), email: f.get("email"), merchantId });
    setPending(false);
    if (!r.ok) return setError(r.error);
    setError("");
    setDone(r);
    form.reset();
    onDone();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {done && <DoneBox done={done} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="staff-name">Nom</Label>
          <Input id="staff-name" name="name" required maxLength={80} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="staff-email">E-mail de connexion</Label>
          <Input id="staff-email" name="email" type="email" required />
        </div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Création…" : "Créer l'accès"}</Button>
    </form>
  );
}

export function ResetStaffButton({ id, merchantId }: { id: string; merchantId?: string }) {
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function reset() {
    setPending(true);
    const r = await callFunction<Done>("comptes", { action: "reset_staff", userId: id, merchantId });
    setPending(false);
    if (!r.ok) return setError(r.error);
    setDone(r);
  }
  return (
    <div className="space-y-2">
      {done ? <DoneBox done={done} /> : (
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={reset}>{pending ? "…" : "Nouveau mot de passe"}</Button>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

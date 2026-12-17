"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { message } from "@/lib/messages";
import { callFunction, rpc } from "@/lib/supabase";
import { CredentialsResult } from "../credentials-result";

export function ResendCredentials({ merchantId }: { merchantId: string }) {
  const [done, setDone] = useState<{ email: string; username: string; tempPassword: string; mailed: boolean } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  if (done) return <CredentialsResult done={{ ...done, merchantId }} />;
  async function run() {
    setPending(true);
    const r = await callFunction<{ email: string; username: string; tempPassword: string; mailed: boolean }>("comptes", { action: "reset_owner", merchantId });
    setPending(false);
    if (!r.ok) return setError(r.error);
    setDone(r);
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-600">Génère un nouveau mot de passe provisoire pour le responsable et le lui envoie.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="button" variant="outline" disabled={pending} onClick={run}>
        {pending ? "Envoi…" : "Renvoyer les identifiants"}
      </Button>
    </div>
  );
}

export function ToggleStatus({ merchantId, suspended, onDone }: { merchantId: string; suspended: boolean; onDone: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function run() {
    setPending(true);
    const r = await rpc("set_merchant_status", { p_merchant: merchantId, p_status: suspended ? "active" : "suspended" });
    setPending(false);
    if (!r.ok) return setError(message(r.code));
    onDone();
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-600">
        {suspended
          ? "Le commerce et ses employés pourront de nouveau se connecter."
          : "Bloque immédiatement le commerce et ses employés. Les cartes des clients restent dans leur Wallet."}
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="button" variant="outline" disabled={pending} onClick={run}>
        {suspended ? "Réactiver" : "Suspendre"}
      </Button>
    </div>
  );
}

export function DeleteMerchant({ merchantId, slug }: { merchantId: string; slug: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (confirm.trim() !== slug) return setError(`Tapez « ${slug} » pour confirmer.`);
    setPending(true);
    const r = await callFunction("comptes", { action: "delete_merchant", merchantId, confirm: confirm.trim() });
    setPending(false);
    if (!r.ok) return setError(r.error);
    router.replace("/admin/");
  }
  return (
    <form onSubmit={run} className="space-y-2">
      <p className="text-sm text-neutral-600">
        Supprime définitivement le commerce, ses comptes, clients, cartes et historique. Tapez <strong>{slug}</strong> pour confirmer.
      </p>
      <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" placeholder={slug} className="max-w-xs" />
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" variant="destructive" disabled={pending}>
        {pending ? "Suppression…" : "Supprimer définitivement"}
      </Button>
    </form>
  );
}

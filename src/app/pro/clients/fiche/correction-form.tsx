"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { notifyWallets } from "@/lib/card-setup";
import { message } from "@/lib/messages";
import { rpc } from "@/lib/supabase";

/** Correction manuelle du solde : motif obligatoire, journalisée, carte mise à jour dans les Wallets. */
export function CorrectionForm({ merchantId, cardId, balance, max, onDone }: { merchantId: string; cardId: string; balance: number; max: number; onDone: () => void }) {
  const [state, setState] = useState<{ ok?: boolean; error?: string }>({});
  const [pending, setPending] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = Number(f.get("balance"));
    if (!Number.isInteger(value) || value < 0) return setState({ error: "Nombre entier positif." });
    setPending(true);
    const r = await rpc("correct_balance", { p_card: cardId, p_balance: value, p_note: String(f.get("note") ?? "").trim() });
    setPending(false);
    if (!r.ok) return setState({ error: message(r.code) });
    setState({ ok: true });
    notifyWallets(merchantId);
    onDone();
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <div className="space-y-1">
          <Label htmlFor="balance">Nouveau solde</Label>
          <Input id="balance" name="balance" type="number" min={0} max={max} defaultValue={balance} className="w-28" key={balance} />
        </div>
        <div className="min-w-56 flex-1 space-y-1">
          <Label htmlFor="note">Motif (obligatoire)</Label>
          <Input id="note" name="note" minLength={3} maxLength={200} required placeholder="Tampon oublié le 3 décembre" />
        </div>
      </div>
      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      {state.ok && (
        <Alert>
          <AlertDescription>Solde corrigé. La carte se met à jour dans le Wallet du client.</AlertDescription>
        </Alert>
      )}
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Enregistrement…" : "Corriger le solde"}
      </Button>
    </form>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { message } from "@/lib/messages";
import { rpc } from "@/lib/supabase";
import { euros, packsCents, PLANS } from "@shared/billing.ts";

type BillingState = { ok?: string; error?: string };
/** Montant proposé : forfait + lots de cartes pour toute la période payée (modifiable). */
const due = (plan: "monthly" | "yearly", activeCards: number) =>
  ((PLANS[plan].cents + packsCents(activeCards) * PLANS[plan].months) / 100).toFixed(2).replace(".", ",");

function Msg({ state }: { state: BillingState }) {
  return state.error ? <p className="text-sm text-red-600">{state.error}</p> : null;
}

/** Lit un montant en euros (« 14,90 ») et le renvoie en cents, ou null. */
function cents(v: FormDataEntryValue | null) {
  const n = Number(String(v ?? "").trim().replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

export function PaymentForm({ merchantId, plan, activeCards, today, onDone }: { merchantId: string; plan: "monthly" | "yearly"; activeCards: number; today: string; onDone: () => void }) {
  const [state, setState] = useState<BillingState>({});
  const [pending, setPending] = useState(false);
  const [p, setP] = useState(plan);
  const [amount, setAmount] = useState<string>(due(plan, activeCards));
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amountCents = cents(f.get("amount"));
    if (!amountCents) return setState({ error: "Montant invalide." });
    setPending(true);
    const r = await rpc<{ periodEnd: string }>("record_payment", {
      p_merchant: merchantId,
      p_amount_cents: amountCents,
      p_paid_at: f.get("paidAt") || null,
      p_plan: p,
      p_period_end: f.get("periodEnd") || null,
      p_note: f.get("note") || null,
    });
    setPending(false);
    if (!r.ok) return setState({ error: message(r.code) });
    setState({ ok: `Virement enregistré. Payé jusqu'au ${new Date(r.data.periodEnd).toLocaleDateString("fr-BE", { timeZone: "UTC" })}.` });
    onDone();
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="plan">Formule</Label>
        <select
          id="plan"
          name="plan"
          value={p}
          onChange={(e) => {
            const v = e.target.value as typeof p;
            setP(v);
            setAmount(due(v, activeCards));
          }}
          className="h-9 w-full rounded-md border bg-white px-2 text-sm"
        >
          <option value="monthly">Mensuel, {euros(PLANS.monthly.cents)}</option>
          <option value="yearly">Annuel, {euros(PLANS.yearly.cents)} (1 mois offert)</option>
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="amount">Montant reçu (€)</Label>
        <Input id="amount" name="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="paidAt">Date du virement</Label>
        <Input id="paidAt" name="paidAt" type="date" defaultValue={today} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="periodEnd">Payé jusqu&apos;au (facultatif)</Label>
        <Input id="periodEnd" name="periodEnd" type="date" />
        <p className="text-xs text-neutral-500">Vide : fin actuelle + 1 mois (ou 12).</p>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="note">Note (facultatif)</Label>
        <Input id="note" name="note" maxLength={200} placeholder="Ex. facture 2026-014" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer le virement"}</Button>
        <Msg state={state} />
        {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}
      </div>
    </form>
  );
}

export function DatesForm({ merchantId, trialEndsAt, paidUntil, onDone }: { merchantId: string; trialEndsAt: string; paidUntil: string; onDone: () => void }) {
  const [state, setState] = useState<BillingState>({});
  const [pending, setPending] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!f.get("trialEndsAt")) return setState({ error: "Date de fin d'essai obligatoire." });
    setPending(true);
    const r = await rpc("set_billing_dates", { p_merchant: merchantId, p_trial_ends_at: f.get("trialEndsAt"), p_paid_until: f.get("paidUntil") || null });
    setPending(false);
    if (!r.ok) return setState({ error: message(r.code) });
    setState({ ok: "Dates enregistrées." });
    onDone();
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div className="space-y-1">
        <Label htmlFor="trialEndsAt">Fin de l&apos;essai</Label>
        <Input id="trialEndsAt" name="trialEndsAt" type="date" defaultValue={trialEndsAt} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="paidUntil">Payé jusqu&apos;au</Label>
        <Input id="paidUntil" name="paidUntil" type="date" defaultValue={paidUntil} />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "…" : "Corriger les dates"}</Button>
      <Msg state={state} />
      {state.ok && <p className="text-sm text-green-700 sm:col-span-3">{state.ok}</p>}
    </form>
  );
}

"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { euros, extraPacks, INCLUDED_CARDS, PACK_CENTS, PACK_SIZE, packsCents, PLANS } from "@shared/billing.ts";
import { BillingBadge } from "@/components/billing-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";
import { accessOf, type SubRow } from "../admin-data";
import { DatesForm, PaymentForm } from "./billing-forms";
import { DeleteMerchant, ResendCredentials, ToggleStatus } from "./merchant-actions";

const fmt = new Intl.DateTimeFormat("fr-BE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Brussels" });

type Detail = {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string | null;
  status: string;
  created_at: string;
  has_program: boolean;
  customers: number;
  cards: number;
  activeCards: number;
  locations: number;
  subscription: SubRow;
  users: { id: string; name: string; email: string; username: string; role: string; last_login_at: string | null }[];
  payments: { id: string; amount_cents: number; paid_at: string; plan: "monthly" | "yearly"; period_end: string; note: string | null }[];
  logs: { id: string; action: string; created_at: string }[];
};

export default function MerchantPage() {
  return (
    <Suspense>
      <MerchantFiche />
    </Suspense>
  );
}

function MerchantFiche() {
  const id = useSearchParams().get("id") ?? "";
  const [merchant, setMerchant] = useState<Detail | "missing" | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase().rpc("admin_merchant", { p_merchant: id });
    setMerchant((data as Detail | null) ?? "missing");
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (!merchant) return <p className="text-sm text-neutral-500">Chargement…</p>;
  if (merchant === "missing") return <p className="text-sm text-neutral-500">Commerçant introuvable.</p>;
  const sub = merchant.subscription;
  const suspended = merchant.status === "suspended";
  const access = accessOf(sub, merchant.created_at);
  const iso = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 10) : "");
  const day = (x: Date) => x.toLocaleDateString("fr-BE", { timeZone: "UTC" });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <title>{`${merchant.name} · Fideloo`}</title>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">{merchant.name}</h1>
        {suspended ? <Badge variant="destructive">Suspendu</Badge> : <Badge variant="secondary">Actif</Badge>}
        <BillingBadge access={access} />
        <Button asChild className="ml-auto">
          <Link href={`/admin/commercant/carte/?id=${merchant.id}`}>{merchant.has_program ? "Modifier la carte" : "Configurer la carte"}</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Informations</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <div>Page client : /c/?s={merchant.slug}</div>
          <div>E-mail : {merchant.email}</div>
          <div>Téléphone : {merchant.phone ?? "—"}</div>
          <div>Créé le : {fmt.format(new Date(merchant.created_at))}</div>
          <div>
            {merchant.locations} point(s) de vente · {merchant.customers} client(s) · {merchant.cards} carte(s)
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Abonnement</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>Formule : {PLANS[sub?.plan ?? "monthly"].label}</div>
            <div>Fin de l&apos;essai : {day(sub ? new Date(sub.trial_ends_at) : access.accessEnd)}</div>
            <div>Payé jusqu&apos;au : {sub?.paid_until ? day(new Date(sub.paid_until)) : "—"}</div>
            <div>
              Cartes actives : {merchant.activeCards} (forfait {INCLUDED_CARDS})
            </div>
            <div>
              Lots en plus : {extraPacks(merchant.activeCards)} × {PACK_SIZE} cartes ={" "}
              <strong className="text-nuit">{euros(packsCents(merchant.activeCards))} par mois</strong>
              <span className="text-muted-foreground"> ({euros(PACK_CENTS)} le lot)</span>
            </div>
            <div className="sm:col-span-2">
              Total du mois : <strong className="text-nuit">{euros(PLANS.monthly.cents + packsCents(merchant.activeCards))}</strong> en mensuel
            </div>
            <div>Lecture seule à partir du : {day(access.lockAt)}</div>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Virement reçu</h3>
            <PaymentForm merchantId={merchant.id} plan={sub?.plan ?? "monthly"} activeCards={merchant.activeCards} today={iso(new Date())} onDone={load} />
          </div>
          {merchant.payments.length > 0 && (
            <div className="space-y-1">
              <h3 className="font-medium">Virements</h3>
              {merchant.payments.map((p) => (
                <div key={p.id} className="text-neutral-600">
                  {day(new Date(p.paid_at))} · {euros(p.amount_cents)} · {PLANS[p.plan].label} · jusqu&apos;au {day(new Date(p.period_end))}
                  {p.note ? ` · ${p.note}` : ""}
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2">
            <h3 className="font-medium">Corriger les dates</h3>
            <p className="text-neutral-600">Geste commercial ou erreur de saisie. La correction est journalisée.</p>
            <DatesForm merchantId={merchant.id} trialEndsAt={iso(sub ? new Date(sub.trial_ends_at) : access.accessEnd)} paidUntil={iso(sub?.paid_until ? new Date(sub.paid_until) : null)} onDone={load} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Comptes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {merchant.users.map((u) => (
            <div key={u.id}>
              {u.name} · {u.username} · {u.email} · {u.role === "owner" ? "responsable" : "employé"}
              {u.last_login_at ? ` · dernière connexion ${fmt.format(new Date(u.last_login_at))}` : " · jamais connecté"}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Actions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <ResendCredentials merchantId={merchant.id} />
          <ToggleStatus merchantId={merchant.id} suspended={suspended} onDone={load} />
          <DeleteMerchant merchantId={merchant.id} slug={merchant.slug} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Journal</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm text-neutral-600">
          {merchant.logs.length === 0 ? "Aucune action." : merchant.logs.map((l) => <div key={l.id}>{fmt.format(new Date(l.created_at))} · {l.action}</div>)}
        </CardContent>
      </Card>
    </div>
  );
}

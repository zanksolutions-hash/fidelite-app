"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { BarChart } from "@/components/bar-chart";
import { Textarea } from "@/components/ui/textarea";
import { callFunction, supabase } from "@/lib/supabase";
import { AddStaffForm, ResetStaffButton } from "../../pro/equipe/staff-forms";
import { JournalList } from "../journal/journal-list";
import { euros, extraPacks, INCLUDED_CARDS, PACK_CENTS, PACK_SIZE, packsCents, PLANS } from "@shared/billing.ts";
import { BillingBadge } from "@/components/billing-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { accessOf, ago, monthlyCents, shortDay, type SubRow, type Usage, type Day } from "../admin-data";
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

type Extra = Usage & {
  days: Day[];
  locations: { name: string; scans30: number }[];
  news: { id: string; body: string; sent_at: string; apple_count: number; google_count: number }[];
  notes: { id: string; body: string; created_at: string; author: string | null }[];
};

const TABS = [
  { id: "apercu", label: "Aperçu" },
  { id: "equipe", label: "Équipe" },
  { id: "abonnement", label: "Abonnement" },
  { id: "actus", label: "Actus" },
  { id: "notes", label: "Notes" },
  { id: "journal", label: "Journal" },
  { id: "reglages", label: "Réglages" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border bg-white px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-heading text-2xl font-semibold text-nuit tabular-nums">{value}</p>
    </div>
  );
}

function MerchantFiche() {
  const id = useSearchParams().get("id") ?? "";
  const [merchant, setMerchant] = useState<Detail | "missing" | null>(null);
  const [usage, setUsage] = useState<Extra | null>(null);
  const [tab, setTab] = useState<Tab>("apercu");
  const load = useCallback(async () => {
    const [{ data }, { data: u }] = await Promise.all([
      supabase().rpc("admin_merchant", { p_merchant: id }),
      supabase().rpc("admin_merchant_usage", { p_merchant: id }),
    ]);
    setMerchant((data as Detail | null) ?? "missing");
    setUsage(u as Extra | null);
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
  const owners = merchant.users.filter((u) => u.role === "owner");
  const staff = merchant.users.filter((u) => u.role === "staff");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <title>{`${merchant.name} · Fideloo`}</title>
        <Link href="/admin/commercants/" className="w-full text-sm text-muted-foreground hover:text-nuit">
          ← Commerçants
        </Link>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">{merchant.name}</h1>
        {suspended ? <Badge variant="destructive">Suspendu</Badge> : <Badge variant="secondary">Actif</Badge>}
        <BillingBadge access={access} />
        <Button asChild className="ml-auto">
          <Link href={`/admin/commercant/carte/?id=${merchant.id}`}>{merchant.has_program ? "Modifier la carte" : "Configurer la carte"}</Link>
        </Button>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Sections de la fiche">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm transition ${tab === t.id ? "border-or font-medium text-nuit" : "border-transparent text-muted-foreground hover:text-nuit"}`}
          >
            {t.label}
            {t.id === "equipe" && <span className="ml-1 text-xs text-muted-foreground">{staff.length}</span>}
            {t.id === "notes" && usage && usage.notes.length > 0 && <span className="ml-1 text-xs text-muted-foreground">{usage.notes.length}</span>}
          </button>
        ))}
      </nav>

      {tab === "apercu" && (
        <div className="space-y-6">
          {usage && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Cartes actives" value={`${usage.activeCards} / ${INCLUDED_CARDS}`} />
                <Stat label="Dans un Wallet" value={usage.installed} />
                <Stat label="Passages 30 jours" value={usage.scans30} />
                <Stat label="Revenu / mois" value={euros(monthlyCents(usage))} />
                <Stat label="Nouvelles cartes 30 j" value={usage.newCards30} />
                <Stat label="Récompenses 30 j" value={usage.rewards30} />
                <Stat label="Dernier passage" value={ago(usage.lastScanAt)} />
                <Stat label="Dernière connexion" value={ago(usage.lastLoginAt)} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <BarChart title="Passages en caisse par jour" unit="passages" data={usage.days.map((d) => ({ label: shortDay(d.day), short: shortDay(d.day), value: d.scans }))} />
                <BarChart title="Nouvelles cartes par jour" unit="cartes" data={usage.days.map((d) => ({ label: shortDay(d.day), short: shortDay(d.day), value: d.cards }))} />
              </div>
            </>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Coordonnées</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
              <div>Page client : /c/?s={merchant.slug}</div>
              <div>E-mail : {merchant.email}</div>
              <div>Téléphone : {merchant.phone ?? "—"}</div>
              <div>Créé le : {fmt.format(new Date(merchant.created_at))}</div>
              <div>
                {merchant.locations} point(s) de vente · {merchant.customers} client(s) · {merchant.cards} carte(s)
              </div>
              {usage && usage.locations.length > 0 && (
                <div className="sm:col-span-2">
                  Passages 30 jours par point de vente : {usage.locations.map((l) => `${l.name} ${l.scans30}`).join(" · ")}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "equipe" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Responsable</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {owners.map((u) => (
                <div key={u.id}>
                  <p className="font-medium text-nuit">{u.name}</p>
                  <p className="text-muted-foreground">
                    identifiant {u.username} · {u.email} · {u.last_login_at ? `dernière connexion ${fmt.format(new Date(u.last_login_at))}` : "jamais connecté"}
                  </p>
                </div>
              ))}
              <ResendCredentials merchantId={merchant.id} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Employés</CardTitle>
              <p className="text-sm text-muted-foreground">Ils n&apos;ont accès qu&apos;au scan. Créés ici, ils reçoivent leurs accès par e-mail.</p>
            </CardHeader>
            <CardContent className="space-y-3">
              {staff.length === 0 && <p className="text-sm text-muted-foreground">Aucun employé.</p>}
              {staff.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-nuit">{u.name}</p>
                    <p className="text-muted-foreground">
                      identifiant {u.username} · {u.email} · {u.last_login_at ? `dernière connexion ${fmt.format(new Date(u.last_login_at))}` : "jamais connecté"}
                    </p>
                  </div>
                  <div className="ml-auto flex items-start gap-2">
                    <ResetStaffButton id={u.id} merchantId={merchant.id} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600"
                      onClick={async () => {
                        if (!confirm(`Retirer l'accès de ${u.name} ?`)) return;
                        const r = await callFunction("comptes", { action: "delete_staff", userId: u.id, merchantId: merchant.id });
                        if (!r.ok) alert(r.error);
                        await load();
                      }}
                    >
                      Retirer
                    </Button>
                  </div>
                </div>
              ))}
              <div className="rounded-lg border border-dashed p-4">
                <p className="mb-4 font-medium text-nuit">Ajouter un employé</p>
                <AddStaffForm merchantId={merchant.id} onDone={load} />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "abonnement" && (
        <Card>
          <CardContent className="space-y-6 pt-6 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>Formule : {PLANS[sub?.plan ?? "monthly"].label}</div>
              <div>Fin de l&apos;essai : {day(sub ? new Date(sub.trial_ends_at) : access.accessEnd)}</div>
              <div>Payé jusqu&apos;au : {sub?.paid_until ? day(new Date(sub.paid_until)) : "—"}</div>
              <div>Lecture seule à partir du : {day(access.lockAt)}</div>
              <div>Cartes actives : {merchant.activeCards} (forfait {INCLUDED_CARDS})</div>
              <div>
                Lots en plus : {extraPacks(merchant.activeCards)} × {PACK_SIZE} cartes ={" "}
                <strong className="text-nuit">{euros(packsCents(merchant.activeCards))} par mois</strong>
                <span className="text-muted-foreground"> ({euros(PACK_CENTS)} le lot)</span>
              </div>
              <div className="sm:col-span-2">
                Total du mois : <strong className="text-nuit">{euros(PLANS.monthly.cents + packsCents(merchant.activeCards))}</strong> en mensuel
              </div>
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
      )}

      {tab === "actus" && (
        <Card>
          <CardContent className="pt-6 text-sm">
            {!usage || usage.news.length === 0 ? (
              <p className="text-muted-foreground">Aucune actu envoyée.</p>
            ) : (
              <ul className="divide-y">
                {usage.news.map((n) => (
                  <li key={n.id} className="py-3">
                    <p className="text-nuit">{n.body}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {fmt.format(new Date(n.sent_at))} · {n.apple_count} appareil(s) Apple · {n.google_count} carte(s) Google
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "notes" && usage && <Notes merchantId={merchant.id} notes={usage.notes} onDone={load} />}

      {tab === "journal" && <JournalList merchantId={merchant.id} showMerchant={false} />}

      {tab === "reglages" && (
        <Card>
          <CardContent className="space-y-8 pt-6">
            <ToggleStatus merchantId={merchant.id} suspended={suspended} onDone={load} />
            <DeleteMerchant merchantId={merchant.id} slug={merchant.slug} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Notes({ merchantId, notes, onDone }: { merchantId: string; notes: Extra["notes"]; onDone: () => void }) {
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setPending(true);
    await supabase().rpc("admin_add_note", { p_merchant: merchantId, p_body: body });
    setBody("");
    setPending(false);
    onDone();
  }
  return (
    <div className="space-y-4">
      <form onSubmit={add} className="space-y-2">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={3} placeholder="Appel, demande, rendez-vous, geste commercial…" />
        <Button type="submit" disabled={pending || !body.trim()}>
          {pending ? "Enregistrement…" : "Ajouter la note"}
        </Button>
      </form>
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune note. Elles ne sont visibles que par vous.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-xl border bg-white p-4 text-sm">
              <p className="whitespace-pre-wrap text-nuit">{n.body}</p>
              <p className="mt-2 flex text-xs text-muted-foreground">
                {fmt.format(new Date(n.created_at))}
                <button
                  type="button"
                  className="ml-auto hover:text-red-600"
                  onClick={async () => {
                    if (!confirm("Supprimer cette note ?")) return;
                    await supabase().rpc("admin_delete_note", { p_note: n.id });
                    onDone();
                  }}
                >
                  Supprimer
                </button>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

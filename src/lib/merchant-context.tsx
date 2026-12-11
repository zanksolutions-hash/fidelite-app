"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { accessState, type Access } from "@shared/billing.ts";
import type { Profile } from "./session";
import { supabase } from "./supabase";

// Commerce du compte connecté (espace /pro et /scan) : nom, adresse de page, état de l'abonnement.

export type MerchantInfo = { id: string; name: string; slug: string; status: string; createdAt: Date };
type Ctx = { profile: Profile; merchant: MerchantInfo; access: Access; reload: () => Promise<void> };
const C = createContext<Ctx | null>(null);

export function useMerchant() {
  const c = useContext(C);
  if (!c) throw new Error("useMerchant hors de MerchantProvider");
  return c;
}

export function MerchantProvider({ profile, children }: { profile: Profile; children: ReactNode }) {
  const [state, setState] = useState<Omit<Ctx, "profile" | "reload"> | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    const sb = supabase();
    const [m, s] = await Promise.all([
      sb.from("merchants").select("id, name, slug, status, created_at").eq("id", profile.merchant_id!).maybeSingle(),
      sb.from("subscriptions").select("trial_ends_at, paid_until").eq("merchant_id", profile.merchant_id!).maybeSingle(),
    ]);
    if (!m.data) return setError(true);
    const createdAt = new Date(m.data.created_at);
    const sub = s.data ? { trialEndsAt: new Date(s.data.trial_ends_at), paidUntil: s.data.paid_until ? new Date(s.data.paid_until) : null } : null;
    setState({ merchant: { id: m.data.id, name: m.data.name, slug: m.data.slug, status: m.data.status, createdAt }, access: accessState(sub, createdAt) });
  }, [profile.merchant_id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (error) return <p className="p-8 text-center text-sm text-neutral-500">Commerce suspendu ou introuvable. Une question : info@zanksolutions.be</p>;
  if (!state) return <p className="p-8 text-center text-sm text-neutral-500">Chargement…</p>;
  return <C.Provider value={{ ...state, profile, reload: load }}>{children}</C.Provider>;
}

"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";

// Session côté navigateur (Supabase Auth). Les pages protégées sont enveloppées dans
// <Protected roles=…> : redirection vers /connexion, /mot-de-passe ou l'accueil du rôle.
// La vraie protection des données est dans la base (RLS) : ceci ne règle que l'affichage.

export type Role = "super_admin" | "owner" | "staff";
export type Profile = {
  id: string;
  email: string;
  name: string;
  role: Role;
  merchant_id: string | null;
  must_change_password: boolean;
};

type State = { loading: boolean; profile: Profile | null; reload: () => Promise<void> };
const Ctx = createContext<State>({ loading: true, profile: null, reload: async () => {} });

export function homeFor(role: Role) {
  return role === "super_admin" ? "/admin" : role === "owner" ? "/pro" : "/scan";
}

async function loadProfile(): Promise<Profile | null> {
  const sb = supabase();
  const { data } = await sb.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return null;
  const { data: p } = await sb.from("profiles").select("id, email, name, role, merchant_id, must_change_password").eq("id", uid).maybeSingle();
  return (p as Profile | null) ?? null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ loading: boolean; profile: Profile | null }>({ loading: true, profile: null });
  const reload = useCallback(async () => {
    setState({ loading: false, profile: await loadProfile() });
  }, []);
  useEffect(() => {
    let alive = true;
    loadProfile().then((profile) => alive && setState({ loading: false, profile }));
    const { data } = supabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setState({ loading: false, profile: null });
      else if (event === "SIGNED_IN" || event === "USER_UPDATED") loadProfile().then((profile) => alive && setState({ loading: false, profile }));
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return <Ctx.Provider value={{ ...state, reload }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

/** Profil connecté avec l'un des rôles donnés (sinon redirection). */
export function Protected({ roles, children }: { roles: Role[]; children: (profile: Profile) => ReactNode }) {
  const { loading, profile } = useSession();
  const router = useRouter();
  const allowed = !!profile && !profile.must_change_password && roles.includes(profile.role);
  useEffect(() => {
    if (loading) return;
    if (!profile) router.replace("/connexion/");
    else if (profile.must_change_password) router.replace("/mot-de-passe/");
    else if (!roles.includes(profile.role)) router.replace(homeFor(profile.role));
  }, [loading, profile, roles, router]);
  if (!allowed) return <p className="p-8 text-center text-sm text-neutral-500">Chargement…</p>;
  return <>{children(profile)}</>;
}

export async function signOut() {
  await supabase().auth.signOut();
  window.location.href = "/connexion/";
}

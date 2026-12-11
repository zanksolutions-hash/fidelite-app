"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useSession } from "@/lib/session";

// Accueil : envoie chacun vers son espace selon son rôle.
export default function Home() {
  const { loading, profile } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (loading) return;
    if (!profile) router.replace("/connexion/");
    else router.replace(profile.must_change_password ? "/mot-de-passe/" : homeFor(profile.role));
  }, [loading, profile, router]);
  return <p className="p-8 text-center text-sm text-neutral-500">Chargement…</p>;
}

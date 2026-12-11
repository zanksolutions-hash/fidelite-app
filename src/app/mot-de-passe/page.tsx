"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MIN_PASSWORD_LENGTH } from "@shared/passwords.ts";
import { supabase } from "@/lib/supabase";
import { homeFor, useSession } from "@/lib/session";

export default function PasswordPage() {
  const { loading, profile, reload } = useSession();
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!loading && !profile) router.replace("/connexion/");
  }, [loading, profile, router]);
  if (!profile) return <p className="p-8 text-center text-sm text-neutral-500">Chargement…</p>;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const current = String(form.get("current") ?? "");
    const next = String(form.get("next") ?? "");
    if (next.length < MIN_PASSWORD_LENGTH) return setError(`Au moins ${MIN_PASSWORD_LENGTH} caractères.`);
    if (next !== form.get("confirm")) return setError("Les deux mots de passe ne correspondent pas.");
    if (next === current) return setError("Choisissez un mot de passe différent de l'actuel.");
    setPending(true);
    setError("");
    const sb = supabase();
    // On vérifie l'actuel en se reconnectant avec lui (Supabase ne le demande pas lui-même).
    const check = await sb.auth.signInWithPassword({ email: profile!.email, password: current });
    if (check.error) {
      setPending(false);
      return setError("Mot de passe actuel incorrect.");
    }
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) {
      setPending(false);
      return setError(error.code === "weak_password" ? "Mot de passe trop faible : allongez-le." : "Enregistrement impossible. Réessayez.");
    }
    await sb.rpc("password_changed");
    // Les autres appareils connectés à ce compte sont déconnectés.
    await sb.auth.signOut({ scope: "others" });
    await reload();
    router.replace(homeFor(profile!.role));
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Choisir votre mot de passe</CardTitle>
          <CardDescription>
            {profile.must_change_password
              ? `Première connexion : remplacez le mot de passe provisoire (${MIN_PASSWORD_LENGTH} caractères au moins).`
              : `${MIN_PASSWORD_LENGTH} caractères au moins. Vos autres appareils seront déconnectés.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="current">Mot de passe actuel (ou provisoire)</Label>
              <Input id="current" name="current" type="password" autoComplete="current-password" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="next">Nouveau mot de passe</Label>
              <Input id="next" name="next" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">Confirmer</Label>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
            </div>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Enregistrement…" : "Enregistrer"}
            </Button>
            {!profile.must_change_password && (
              <Button type="button" variant="ghost" className="w-full" onClick={() => router.back()}>
                Annuler
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

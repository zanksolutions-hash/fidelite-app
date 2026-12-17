"use client";

import { Wordmark } from "@/components/app-header";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { callFunction, supabase } from "@/lib/supabase";
import { homeFor, useSession } from "@/lib/session";

export default function LoginPage() {
  const { loading, profile, reload } = useSession();
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!loading && profile) router.replace(profile.must_change_password ? "/mot-de-passe/" : homeFor(profile.role));
  }, [loading, profile, router]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError("");
    const login = String(form.get("login") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    let email = login;
    if (!login.includes("@")) {
      // Identifiant prénom.nom : la fonction renvoie l'e-mail du compte si le mot de passe est bon.
      const r = await callFunction<{ email: string }>("public", { action: "login", username: login, password });
      if (!r.ok) {
        setPending(false);
        setError(r.code === "RATE" ? "Trop de tentatives. Réessayez dans quelques minutes." : "Identifiant ou mot de passe incorrect.");
        return;
      }
      email = r.email;
    }
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    if (error) {
      setPending(false);
      setError(error.status === 429 ? "Trop de tentatives. Réessayez dans quelques minutes." : "Identifiant ou mot de passe incorrect.");
      return;
    }
    // Dernière connexion et journal (suivi dans l'admin).
    await supabase().rpc("track_login");
    await reload();
    setPending(false);
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle><Wordmark size="text-3xl" className="text-nuit" /></CardTitle>
          <CardDescription>Connectez-vous à votre espace.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="login">Identifiant</Label>
              <Input id="login" name="login" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="prenom.nom" required autoFocus />
              <p className="text-xs text-muted-foreground">Votre identifiant prénom.nom, ou votre e-mail.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <Input id="password" name="password" type="password" autoComplete="current-password" required />
            </div>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Connexion…" : "Se connecter"}
            </Button>
            <p className="text-center text-sm">
              <Link href="/mot-de-passe/oublie/" className="text-muted-foreground underline-offset-4 hover:text-nuit hover:underline">
                Mot de passe oublié ?
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

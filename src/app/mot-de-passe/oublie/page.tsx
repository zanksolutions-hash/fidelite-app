"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MIN_PASSWORD_LENGTH } from "@shared/passwords.ts";
import { homeFor, useSession } from "@/lib/session";
import { callFunction, supabase } from "@/lib/supabase";

type Step = "ask" | "sent" | "checking" | "choose" | "invalid";

// Mot de passe oublié : sans lien, on demande l'e-mail ; avec le lien reçu (#t=…), on choisit
// le nouveau mot de passe. Le lien vaut 1 heure et ne sert qu'une fois (règles de Supabase Auth).
export default function ForgotPage() {
  const router = useRouter();
  const { reload } = useSession();
  const [step, setStep] = useState<Step>("ask");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (!token) return;
    // Le jeton ne reste ni dans la barre d'adresse ni dans l'historique. Pas d'annulation au
    // démontage : le lien ne sert qu'une fois, la vérification doit aller au bout.
    history.replaceState(null, "", window.location.pathname);
    setTimeout(async () => {
      setStep("checking");
      const { error } = await supabase().auth.verifyOtp({ token_hash: token, type: "recovery" });
      setStep(error ? "invalid" : "choose");
    }, 0);
  }, []);

  async function ask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError("");
    const r = await callFunction("public", { action: "forgot", email: String(new FormData(e.currentTarget).get("email") ?? "") });
    setPending(false);
    if (!r.ok) return setError(r.error);
    setStep("sent");
  }

  async function choose(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const next = String(form.get("next") ?? "");
    if (next.length < MIN_PASSWORD_LENGTH) return setError(`Au moins ${MIN_PASSWORD_LENGTH} caractères.`);
    if (next !== form.get("confirm")) return setError("Les deux mots de passe ne correspondent pas.");
    setPending(true);
    setError("");
    const sb = supabase();
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) {
      setPending(false);
      return setError(error.code === "weak_password" ? "Mot de passe trop faible : allongez-le." : error.code === "same_password" ? "Choisissez un mot de passe différent de l'ancien." : "Enregistrement impossible. Réessayez.");
    }
    await sb.rpc("password_changed");
    // Les autres appareils connectés à ce compte sont déconnectés.
    await sb.auth.signOut({ scope: "others" });
    await reload();
    const { data } = await sb.from("profiles").select("role").maybeSingle();
    router.replace(data ? homeFor(data.role) : "/connexion/");
  }

  const errorBox = error && (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <title>Mot de passe oublié · Fideloo</title>
      <Card className="w-full max-w-sm">
        {step === "ask" && (
          <>
            <CardHeader>
              <CardTitle className="font-heading text-xl text-nuit">Mot de passe oublié</CardTitle>
              <CardDescription>Indiquez l&apos;e-mail de votre compte : vous recevrez un lien pour en choisir un nouveau.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={ask} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input id="email" name="email" type="email" autoComplete="email" required />
                </div>
                {errorBox}
                <Button type="submit" className="w-full" disabled={pending}>
                  {pending ? "Envoi…" : "Recevoir le lien"}
                </Button>
                <BackLink />
              </form>
            </CardContent>
          </>
        )}

        {step === "sent" && (
          <>
            <CardHeader>
              <CardTitle className="font-heading text-xl text-nuit">Regardez vos e-mails</CardTitle>
              <CardDescription>
                Si un compte existe à cette adresse, un lien vient de partir. Il est valable 1 heure. Pensez aux courriers indésirables.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <BackLink />
            </CardContent>
          </>
        )}

        {step === "checking" && (
          <CardHeader>
            <CardDescription>Vérification du lien…</CardDescription>
          </CardHeader>
        )}

        {step === "invalid" && (
          <>
            <CardHeader>
              <CardTitle className="font-heading text-xl text-nuit">Lien expiré</CardTitle>
              <CardDescription>Ce lien a déjà servi ou a plus d&apos;une heure. Demandez-en un nouveau.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button type="button" className="w-full" onClick={() => setStep("ask")}>
                Recevoir un nouveau lien
              </Button>
            </CardContent>
          </>
        )}

        {step === "choose" && (
          <>
            <CardHeader>
              <CardTitle className="font-heading text-xl text-nuit">Nouveau mot de passe</CardTitle>
              <CardDescription>{MIN_PASSWORD_LENGTH} caractères au moins. Vos autres appareils seront déconnectés.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={choose} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="next">Nouveau mot de passe</Label>
                  <Input id="next" name="next" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm">Confirmer</Label>
                  <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
                </div>
                {errorBox}
                <Button type="submit" className="w-full" disabled={pending}>
                  {pending ? "Enregistrement…" : "Enregistrer"}
                </Button>
              </form>
            </CardContent>
          </>
        )}
      </Card>
    </main>
  );
}

function BackLink() {
  return (
    <p className="text-center text-sm">
      <Link href="/connexion/" className="text-muted-foreground underline-offset-4 hover:text-nuit hover:underline">
        Retour à la connexion
      </Link>
    </p>
  );
}

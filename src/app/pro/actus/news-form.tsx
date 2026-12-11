"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { message } from "@/lib/messages";
import { rpc, supabase } from "@/lib/supabase";

type NewsState = { ok?: boolean; error?: string };

/** Envoie une actu : enregistrée tout de suite, distribuée aux téléphones par la fonction notify. */
export function NewsForm({ merchantId, max, disabled, onSent }: { merchantId: string; max: number; disabled: boolean; onSent: () => void }) {
  const [state, setState] = useState<NewsState>({});
  const [pending, setPending] = useState(false);
  const [body, setBody] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    const r = await rpc<{ id: string }>("create_news", { p_body: body });
    if (!r.ok) {
      setPending(false);
      return setState({ error: message(r.code) });
    }
    await supabase().functions.invoke("notify", { body: { merchantId, newsId: r.data.id } }).catch(() => null);
    setPending(false);
    setBody("");
    setState({ ok: true });
    onSent();
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Label htmlFor="body">Message</Label>
      <Textarea
        id="body"
        name="body"
        rows={3}
        maxLength={max}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Nouveau : croissant pistache, tout le week-end !"
        disabled={disabled}
      />
      <div className="flex items-center justify-between text-xs text-neutral-500">
        <span>Le nom du commerce sert de titre. Pas de lien : le texte seul.</span>
        <span>
          {body.length} / {max}
        </span>
      </div>
      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      {state.ok && !body && (
        <Alert>
          <AlertDescription>Actu envoyée. Les téléphones la reçoivent dans la minute.</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending || disabled || body.trim().length < 3}>
        {pending ? "Envoi…" : "Envoyer à tous mes clients"}
      </Button>
    </form>
  );
}

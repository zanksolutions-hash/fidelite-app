"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMerchant } from "@/lib/merchant-context";
import { publicPageUrl } from "@/lib/poster";
import { rpc, supabase } from "@/lib/supabase";

type Start = { token: string; slug: string };
type Status = { used: boolean; expired: boolean; firstName: string | null; existing: boolean | null };
type State =
  | { step: "loading" }
  | { step: "error"; text: string }
  | { step: "waiting"; token: string; svg: string }
  | { step: "done"; firstName: string; existing: boolean };

const POLL_MS = 2500;
const BACK_HOME_MS = 60_000;

const ERRORS: Record<string, string> = {
  READONLY: "Les inscriptions sont fermées : l'abonnement n'est plus actif.",
  RATE: "Trop de QR demandés. Réessayez dans une minute.",
};

// Inscription au comptoir : un QR à usage unique (10 minutes). Le client s'inscrit sur son
// téléphone ; l'écran le voit arriver et propose le client suivant.
export default function NewCustomer() {
  const { merchant } = useMerchant();
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "loading" });
  const [stamps, setStamps] = useState(false);
  const busy = useRef(false);

  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const r = await rpc<Start>("counter_start");
    busy.current = false;
    if (!r.ok) return setState({ step: "error", text: ERRORS[r.code] ?? "Impossible d'afficher le QR. Vérifiez la connexion." });
    const url = `${publicPageUrl(r.data.slug)}&k=${encodeURIComponent(r.data.token)}`;
    const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
    setState({ step: "waiting", token: r.data.token, svg });
  }, []);
  const restart = () => {
    setState({ step: "loading" });
    start();
  };

  useEffect(() => {
    const first = setTimeout(start, 0);
    supabase()
      .from("programs")
      .select("type")
      .eq("merchant_id", merchant.id)
      .maybeSingle()
      .then((p) => setStamps(p.data?.type === "stamps"));
    return () => clearTimeout(first);
  }, [start, merchant.id]);

  // Écran allumé tant que la page est ouverte (tablette sur le comptoir).
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const take = () => navigator.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    take();
    const again = () => document.visibilityState === "visible" && take();
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      lock?.release().catch(() => {});
    };
  }, []);

  // Attente de l'inscription ; QR expiré : un nouveau, sans rien demander.
  const token = state.step === "waiting" ? state.token : null;
  useEffect(() => {
    if (!token) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const r = await rpc<Status>("counter_status", { p_token: token });
      if (!r.ok) return;
      if (r.data.used) setState({ step: "done", firstName: r.data.firstName ?? "", existing: !!r.data.existing });
      else if (r.data.expired) start();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [token, start]);

  // Après une inscription, retour à l'accueil si personne ne touche l'écran.
  const done = state.step === "done";
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => router.push("/pro/"), BACK_HOME_MS);
    return () => clearTimeout(id);
  }, [done, router]);

  return (
    <>
      <title>Nouveau client · Fideloo</title>
      <div className="flex items-center gap-3">
        <Link href="/pro/" className="text-sm text-neutral-500 hover:text-neutral-900">
          ← Accueil
        </Link>
        {state.step === "waiting" && <span className="ml-auto text-sm text-neutral-500">L&apos;écran reste allumé</span>}
      </div>

      {state.step === "loading" && <p className="mt-10 text-sm text-neutral-500">Préparation du QR…</p>}

      {state.step === "error" && (
        <div className="mt-10 rounded-2xl border bg-white p-6">
          <p>{state.text}</p>
          <button type="button" onClick={restart} className="mt-4 rounded-xl bg-nuit px-5 py-3 text-sm font-semibold text-white">
            Réessayer
          </button>
        </div>
      )}

      {state.step === "waiting" && (
        <div className="mt-6 grid items-center gap-8 rounded-2xl border bg-white p-6 shadow-[0_10px_30px_-18px_rgba(20,33,61,0.4)] md:grid-cols-2 md:p-10">
          <div
            className="mx-auto w-full max-w-80 rounded-2xl border-2 border-or p-3 [&_svg]:h-auto [&_svg]:w-full"
            role="img"
            aria-label="QR code d'inscription"
            dangerouslySetInnerHTML={{ __html: state.svg }}
          />
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit md:text-4xl">Votre carte de fidélité en 15 secondes</h1>
            <ol className="mt-6 space-y-4 text-lg">
              {["Scannez ce code avec l'appareil photo", "Indiquez votre prénom et votre e-mail", "Ajoutez la carte à votre Wallet"].map((t, i) => (
                <li key={t} className="flex items-baseline gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-nuit text-sm font-semibold text-or">{i + 1}</span>
                  {t}
                </li>
              ))}
            </ol>
            {stamps && <p className="mt-5 inline-block rounded-full bg-or-pale px-4 py-1.5 font-semibold text-or-fonce">Votre premier tampon est offert.</p>}
            <p className="mt-8 flex items-center gap-2 text-sm text-neutral-500">
              <span className="size-2.5 animate-pulse rounded-full bg-green-600" aria-hidden />
              En attente d&apos;une inscription…
            </p>
          </div>
        </div>
      )}

      {state.step === "done" && (
        <div className="mt-6 flex flex-col items-center rounded-2xl border bg-white px-6 py-14 text-center shadow-[0_10px_30px_-18px_rgba(20,33,61,0.4)]">
          <span className="flex size-20 items-center justify-center rounded-full bg-nuit text-or">
            <Check className="size-10" strokeWidth={2.4} aria-hidden />
          </span>
          <h1 className="mt-5 font-heading text-4xl font-semibold tracking-tight text-nuit">{state.firstName ? `Bienvenue ${state.firstName} !` : "Bienvenue !"}</h1>
          <p className="mt-2 text-lg text-neutral-600">
            {state.existing
              ? "Une carte existait déjà pour cet e-mail : son lien vient de partir par e-mail."
              : stamps
                ? "Carte créée, premier tampon déjà posé."
                : "Carte créée."}
          </p>
          <div className="mt-8 flex gap-3">
            <button type="button" onClick={restart} className="rounded-xl bg-nuit px-6 py-3 font-semibold text-white hover:bg-nuit-2">
              Client suivant
            </button>
            <Link href="/pro/" className="rounded-xl border border-or/50 bg-or-pale px-6 py-3 font-semibold text-nuit">
              Accueil
            </Link>
          </div>
        </div>
      )}
    </>
  );
}

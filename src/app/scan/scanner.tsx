"use client";

import jsQR from "jsqr";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { signOut } from "@/lib/session";
import { applyAction, lookupAction, type ApplyResult, type LookupResult, type ScanAction } from "./actions";

// Écran de scan : caméra → fiche de la carte → confirmation → retour au scan.
// Lecture du QR par BarcodeDetector quand le navigateur l'a (Android), sinon jsQR (iPhone).

type Screen =
  | { name: "scan" }
  | { name: "card"; serial: string; card: LookupResult }
  | { name: "done"; result: ApplyResult; kind: ScanAction["kind"]; firstName: string };

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
const LOCATION_KEY = "fidelite-scan-location";
const BACK_AFTER_MS = 3000;

/** `enabled` faux (carte non configurée, abonnement échu) : la caméra n'est même pas demandée. */
function useCamera(active: boolean, onCode: (code: string) => void, enabled = true) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string>();
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  });

  useEffect(() => {
    if (!enabled) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const BD = (globalThis as unknown as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector;
    const detector = BD ? new BD({ formats: ["qr_code"] }) : null;

    async function tick() {
      const v = video.current;
      if (stopped || !v) return;
      if (active && v.readyState >= 2 && v.videoWidth) {
        try {
          let code: string | undefined;
          if (detector) code = (await detector.detect(v))[0]?.rawValue;
          else if (ctx) {
            // Image réduite : plus rapide et suffisant pour un QR tenu à 20 cm.
            const scale = Math.min(1, 640 / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data;
          }
          if (code && !stopped) {
            navigator.vibrate?.(60);
            onCodeRef.current(code);
          }
        } catch {
          /* image illisible : on continue */
        }
      }
      timer = setTimeout(tick, 150);
    }

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().catch(() => {});
        }
        tick();
      })
      .catch(() => setError("Caméra indisponible : autorisez-la dans le navigateur, ou saisissez le code."));
    if (!navigator.mediaDevices) queueMicrotask(() => setError("Caméra indisponible sur ce navigateur (une connexion https est nécessaire)."));

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active, enabled]);

  return { video, error };
}

const kindLabel = (r: ApplyResult, kind: ScanAction["kind"]) =>
  kind === "REWARD" ? "Récompense offerte" : kind === "STAMP" ? "+1 tampon" : `+${r.delta} point${r.delta > 1 ? "s" : ""}`;

export function Scanner({
  merchantId,
  merchantName,
  userName,
  isOwner,
  locations,
  ready,
  blocked,
}: {
  merchantId: string;
  merchantName: string;
  userName: string;
  isOwner: boolean;
  locations: { id: string; name: string }[];
  ready: boolean;
  /** Abonnement échu : message affiché à la place de la caméra. */
  blocked?: string;
}) {
  const [screen, setScreen] = useState<Screen>({ name: "scan" });
  const [error, setError] = useState<string>();
  const [duplicate, setDuplicate] = useState<ScanAction | null>(null);
  const [euros, setEuros] = useState("");
  const [manual, setManual] = useState("");
  // Point de vente choisi, gardé sur l'appareil.
  const savedLocation = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem(LOCATION_KEY),
    () => null,
  );
  const [chosenLocation, setChosenLocation] = useState<string | null>(null);
  const wanted = chosenLocation ?? savedLocation;
  const locationId = locations.find((l) => l.id === wanted)?.id ?? locations[0]?.id ?? null;
  const [pending, start] = useTransition();

  const reset = useCallback(() => {
    setScreen({ name: "scan" });
    setError(undefined);
    setDuplicate(null);
    setEuros("");
    setManual("");
  }, []);

  const lookup = useCallback(
    (serial: string) => {
      if (pending) return;
      setError(undefined);
      start(async () => {
        const r = await lookupAction(serial);
        if (r.ok) setScreen({ name: "card", serial, card: r.data });
        else setError(r.error);
      });
    },
    [pending],
  );

  const { video, error: camError } = useCamera(screen.name === "scan" && !pending && !error && ready, lookup, ready && !blocked);

  // Retour automatique au scan après la confirmation.
  useEffect(() => {
    if (screen.name !== "done") return;
    const t = setTimeout(reset, BACK_AFTER_MS);
    return () => clearTimeout(t);
  }, [screen, reset]);

  const apply = (action: ScanAction, confirm = false) => {
    if (screen.name !== "card") return;
    setError(undefined);
    start(async () => {
      const r = await applyAction(merchantId, screen.serial, action, locationId, confirm);
      if (r.ok) {
        navigator.vibrate?.([40, 60, 40]);
        setDuplicate(null);
        setScreen({ name: "done", result: r.data, kind: action.kind, firstName: screen.card.firstName });
      } else if (r.code === "DUPLICATE") setDuplicate(action);
      else setError(r.error);
    });
  };

  const eurosValue = Number(euros.replace(",", "."));
  const card = screen.name === "card" ? screen.card : null;
  const previewPoints = card && eurosValue > 0 ? Math.floor(Math.round(eurosValue * 100) * card.program.pointsPerEuro / 100) : 0;

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-950 text-white" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <header className="mx-auto flex w-full max-w-md items-center gap-3 px-4 py-3 text-sm">
        <span className="truncate font-medium">{merchantName}</span>
        {locations.length > 1 && (
          <select
            aria-label="Point de vente"
            value={locationId ?? ""}
            onChange={(e) => {
              setChosenLocation(e.target.value);
              localStorage.setItem(LOCATION_KEY, e.target.value);
            }}
            className="max-w-[40%] truncate rounded bg-neutral-800 px-2 py-1"
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        )}
        <div className="ml-auto flex items-center gap-3 text-neutral-400">
          {isOwner && <Link href="/pro/">Espace</Link>}
          <button type="button" title={userName} onClick={() => signOut()}>
            Quitter
          </button>
        </div>
      </header>

      {blocked ? (
        <p className="m-6 rounded-lg bg-red-950 p-4 text-red-100">{blocked}{isOwner && <> Détails dans le <Link href="/pro/" className="underline">tableau de bord</Link>.</>}</p>
      ) : !ready ? (
        <p className="m-6 rounded-lg bg-neutral-900 p-4">Le programme de fidélité n&apos;est pas encore configuré.{isOwner && <> Rendez-vous dans <Link href="/pro/carte/" className="underline">Ma carte</Link>.</>}</p>
      ) : screen.name === "scan" ? (
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-black">
            <video ref={video} muted playsInline className="h-full w-full object-cover" />
            <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80" />
            {pending && <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-lg">Lecture…</div>}
          </div>
          <p className="text-center text-neutral-300">Visez le QR code de la carte du client</p>
          {(error || camError) && (
            <div className="rounded-lg bg-red-950 p-3 text-red-100">
              {error ?? camError}
              {error && <button type="button" onClick={() => setError(undefined)} className="ml-2 underline">Réessayer</button>}
            </div>
          )}
          <form
            className="mt-auto flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (manual.trim()) lookup(manual.trim());
            }}
          >
            <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Ou saisir le code de la carte" className="min-w-0 flex-1 rounded-lg bg-neutral-800 px-3 py-3" autoCapitalize="off" autoCorrect="off" />
            <button type="submit" className="rounded-lg bg-neutral-700 px-4">OK</button>
          </form>
        </main>
      ) : screen.name === "card" && card ? (
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
          <div className="rounded-2xl bg-neutral-900 p-5">
            <p className="text-3xl font-semibold">{card.firstName}</p>
            <p className="mt-3 text-neutral-400">{card.program.type === "STAMPS" ? "Tampons" : "Points"}</p>
            <p className="text-5xl font-semibold tabular-nums">
              {card.balance} <span className="text-2xl text-neutral-500">/ {card.threshold}</span>
            </p>
            {card.program.type === "STAMPS" && (
              <div className="mt-4 flex flex-wrap gap-2" aria-hidden>
                {Array.from({ length: card.threshold }, (_, i) => (
                  <span key={i} className={`size-6 rounded-full ${i < card.balance ? "bg-orange-500" : "border-2 border-neutral-700"}`} />
                ))}
              </div>
            )}
            {card.rewardsRedeemed > 0 && <p className="mt-3 text-sm text-neutral-400">{card.rewardsRedeemed} récompense{card.rewardsRedeemed > 1 ? "s" : ""} déjà offerte{card.rewardsRedeemed > 1 ? "s" : ""}</p>}
          </div>

          {card.recentSeconds != null && !duplicate && (
            <p className="rounded-lg bg-amber-900/60 p-3 text-amber-100">Attention : carte déjà passée il y a {card.recentSeconds} s.</p>
          )}
          {duplicate && (
            <div className="rounded-lg bg-amber-900/60 p-3 text-amber-100">
              <p>Cette carte vient d&apos;être scannée. Ajouter quand même ?</p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={pending} onClick={() => apply(duplicate, true)} className="rounded-lg bg-amber-500 px-4 py-2 font-medium text-black">Oui, ajouter</button>
                <button type="button" onClick={reset} className="rounded-lg px-4 py-2">Non</button>
              </div>
            </div>
          )}
          {error && <p className="rounded-lg bg-red-950 p-3 text-red-100">{error}</p>}

          <div className="mt-auto space-y-3">
            {card.rewardReady && (
              <button type="button" disabled={pending} onClick={() => apply({ kind: "REWARD" })} className="w-full rounded-2xl bg-green-600 px-4 py-5 text-xl font-semibold disabled:opacity-50">
                Offrir la récompense
                <span className="block text-base font-normal">{card.program.rewardText}</span>
              </button>
            )}
            {card.program.type === "STAMPS" ? (
              !card.rewardReady && (
                <button type="button" disabled={pending} onClick={() => apply({ kind: "STAMP" })} className="w-full rounded-2xl bg-orange-600 px-4 py-6 text-2xl font-semibold disabled:opacity-50">
                  +1 tampon
                </button>
              )
            ) : (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (eurosValue > 0) apply({ kind: "POINTS", euros: eurosValue });
                }}
              >
                <label className="block text-neutral-400" htmlFor="euros">Montant de l&apos;achat (€)</label>
                <input id="euros" value={euros} onChange={(e) => setEuros(e.target.value)} inputMode="decimal" placeholder="0,00" className="w-full rounded-xl bg-neutral-800 px-4 py-4 text-3xl tabular-nums" />
                <button type="submit" disabled={pending || previewPoints < 1} className="w-full rounded-2xl bg-orange-600 px-4 py-5 text-xl font-semibold disabled:opacity-40">
                  {previewPoints > 0 ? `Ajouter ${previewPoints} point${previewPoints > 1 ? "s" : ""}` : "Ajouter des points"}
                </button>
              </form>
            )}
            <button type="button" onClick={reset} className="w-full py-3 text-neutral-400">Annuler</button>
          </div>
        </main>
      ) : screen.name === "done" ? (
        <main className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-4 p-6 text-center" onClick={reset}>
          <div className={`flex size-28 items-center justify-center rounded-full text-6xl ${screen.kind === "REWARD" ? "bg-green-600" : "bg-orange-600"}`}>✓</div>
          <p className="text-3xl font-semibold">{kindLabel(screen.result, screen.kind)}</p>
          <p className="text-xl text-neutral-300">
            {screen.firstName} : {screen.result.balance} / {screen.result.threshold}
          </p>
          {screen.result.rewardReady && screen.kind !== "REWARD" && <p className="rounded-lg bg-green-900 px-4 py-2 text-green-100">Récompense disponible au prochain passage !</p>}
          <p className="mt-6 text-sm text-neutral-500">Retour au scan…</p>
        </main>
      ) : null}
    </div>
  );
}

"use client";

import { useState } from "react";
import { googleTextColor } from "@shared/colors.ts";
import type { IconId, ThemeId } from "@shared/card-themes.ts";
import { StripSvg } from "./strip-svg";

// Aperçu approché des cartes Apple Wallet (gabarit « storeCard ») et Google Wallet (« Loyalty »).
// La disposition des champs est celle que génèrera la phase 3 : solde en haut à droite,
// récompense et prénom sous la bannière, QR code en bas, infos pratiques au verso.

export type PreviewData = {
  merchantName: string;
  name: string;
  rewardText: string;
  type: "STAMPS" | "POINTS";
  stampsRequired: number;
  pointsRequired: number;
  backgroundColor: string;
  foregroundColor: string;
  labelColor: string;
  theme?: ThemeId;
  stampIcon?: IconId;
  openingHours?: string | null;
  phone?: string | null;
  website?: string | null;
  terms?: string | null;
  logoUrl?: string | null;
  iconUrl?: string | null;
  stripUrl?: string | null;
  locations?: { name: string; address: string }[];
};

/** Faux QR code : motif fixe, seulement pour l'aperçu. */
function FakeQr({ size = 112 }: { size?: number }) {
  const n = 21;
  const cells: React.ReactNode[] = [];
  const finder = (x: number, y: number) => x < 7 && y < 7;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const inFinder = finder(x, y) || finder(n - 1 - x, y) || finder(x, n - 1 - y);
      let on: boolean;
      if (inFinder) {
        const fx = x < 7 ? x : n - 1 - x;
        const fy = y < 7 ? y : n - 1 - y;
        on = fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
      } else on = ((x * 7 + y * 13 + x * y) % 5) < 2;
      if (on) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
    }
  return (
    <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} width={size} height={size} className="bg-white" aria-hidden>
      {cells}
    </svg>
  );
}

/** Bande de la carte, comme la dessine le serveur (même scène), pour un solde d'exemple. */
function Strip({ d, className }: { d: PreviewData; className?: string }) {
  // Le serveur ne lit que les bannières PNG (les anciennes en JPEG donnent un fond uni).
  const photo = d.stripUrl && !/\.jpe?g($|\?)/.test(d.stripUrl) ? d.stripUrl : null;
  return (
    <div className={`overflow-hidden ${className ?? ""}`}>
      <StripSvg
        className="h-full w-full"
        photoUrl={photo}
        scene={{
          theme: d.theme ?? "classique",
          icon: d.stampIcon ?? "check",
          type: d.type,
          required: d.type === "STAMPS" ? d.stampsRequired : d.pointsRequired,
          balance: d.type === "STAMPS" ? Math.min(3, d.stampsRequired) : Math.round(d.pointsRequired * 0.35),
          backgroundColor: d.backgroundColor,
          foregroundColor: d.foregroundColor,
          labelColor: d.labelColor,
          hasPhoto: !!photo,
        }}
      />
    </div>
  );
}

function balance(d: PreviewData) {
  return d.type === "STAMPS" ? { label: "Tampons", value: `3 / ${d.stampsRequired}` } : { label: "Points", value: `${Math.round(d.pointsRequired * 0.35)} / ${d.pointsRequired}` };
}

function AppleCard({ d, back }: { d: PreviewData; back: boolean }) {
  const b = balance(d);
  const label = { color: d.labelColor };
  const value = { color: d.foregroundColor };
  if (back)
    return (
      <div className="h-[420px] overflow-auto rounded-xl bg-white p-4 text-sm text-neutral-900 shadow-lg">
        <p className="mb-3 text-center text-xs text-neutral-500">Verso (bouton ⋯ dans Cartes)</p>
        {[
          ["Client", "Camille"],
          ["Récompense", d.rewardText],
          ["Horaires", d.openingHours],
          ["Téléphone", d.phone],
          ["Site web", d.website],
          ...(d.locations ?? []).map((l) => [l.name, l.address]),
          ["Conditions", d.terms],
        ]
          .filter(([, v]) => v)
          .map(([k, v], i) => (
            <div key={i} className="border-b py-2 last:border-0">
              <p className="text-xs text-neutral-500">{k}</p>
              <p className="whitespace-pre-line">{v}</p>
            </div>
          ))}
      </div>
    );
  return (
    <div className="flex h-[420px] flex-col rounded-xl shadow-lg" style={{ background: d.backgroundColor }}>
      <div className="flex h-[58px] items-center gap-2 px-3">
        {d.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.logoUrl} alt="" className="max-h-[38px] max-w-[130px] object-contain" />
        ) : null}
        <span className="truncate text-[15px] font-medium" style={value}>
          {d.logoUrl ? "" : d.merchantName}
        </span>
        <div className="ml-auto text-right">
          <p className="text-[10px] font-semibold uppercase" style={label}>{b.label}</p>
          <p className="text-[17px] leading-tight" style={value}>{b.value}</p>
        </div>
      </div>
      <div className="relative">
        <Strip d={d} className="h-[105px]" />
        {(d.type === "POINTS" || d.theme === "editorial") && (
          <div className="absolute left-3 top-2">
            <p className="text-[10px] font-semibold uppercase" style={label}>{d.type === "POINTS" ? "Solde" : "Tampons"}</p>
            <p className="text-[26px] font-light leading-tight" style={value}>
              {d.type === "POINTS" ? `${Math.round(d.pointsRequired * 0.35)} points` : `${Math.min(3, d.stampsRequired)} sur ${d.stampsRequired}`}
            </p>
          </div>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-2 px-3 pt-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase" style={label}>Récompense</p>
          <p className="truncate text-[14px]" style={value}>{d.rewardText}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-semibold uppercase" style={label}>Encore</p>
          <p className="text-[14px]" style={value}>
            {d.type === "STAMPS" ? `${d.stampsRequired - 3} tampons` : `${d.pointsRequired - Math.round(d.pointsRequired * 0.35)} points`}
          </p>
        </div>
      </div>
      <div className="mt-auto flex justify-center pb-4">
        <div className="rounded-md bg-white p-2">
          <FakeQr />
        </div>
      </div>
    </div>
  );
}

function GoogleCard({ d }: { d: PreviewData }) {
  const b = balance(d);
  const fg = googleTextColor(d.backgroundColor);
  return (
    <div className="flex h-[420px] flex-col overflow-hidden rounded-[22px] shadow-lg" style={{ background: d.backgroundColor, color: fg }}>
      <div className="flex items-center gap-2 px-4 pt-4">
        <div className="size-8 shrink-0 overflow-hidden rounded-full bg-white">
          {d.iconUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.iconUrl} alt="" className="h-full w-full object-cover" />
          ) : null}
        </div>
        <span className="truncate text-sm">{d.merchantName}</span>
      </div>
      <p className="px-4 pt-3 text-[22px] leading-tight">{d.name}</p>
      <div className="grid grid-cols-2 gap-2 px-4 pt-3 text-sm">
        <div>
          <p className="text-xs opacity-75">{b.label}</p>
          <p className="text-base">{b.value}</p>
        </div>
        <div className="min-w-0">
          <p className="text-xs opacity-75">Récompense</p>
          <p className="truncate text-base">{d.rewardText}</p>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center py-2">
        <div className="rounded-lg bg-white p-2">
          <FakeQr size={100} />
        </div>
      </div>
      <Strip d={d} className="h-[96px]" />
    </div>
  );
}

export function CardPreview({ data }: { data: PreviewData }) {
  const [tab, setTab] = useState<"apple" | "google">("apple");
  const [back, setBack] = useState(false);
  const btn = (on: boolean) => `rounded-md px-3 py-1 text-sm ${on ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"}`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={btn(tab === "apple")} onClick={() => setTab("apple")}>Apple Wallet</button>
        <button type="button" className={btn(tab === "google")} onClick={() => setTab("google")}>Google Wallet</button>
        {tab === "apple" && (
          <button type="button" className="ml-auto text-sm text-neutral-600 underline" onClick={() => setBack(!back)}>
            {back ? "Voir le recto" : "Voir le verso"}
          </button>
        )}
      </div>
      <div className="mx-auto w-[320px]">{tab === "apple" ? <AppleCard d={data} back={back} /> : <GoogleCard d={data} />}</div>
      <p className="text-xs text-neutral-500">
        {tab === "apple"
          ? "Aperçu approché. Apple affiche les libellés dans la couleur des libellés et les valeurs dans la couleur du texte."
          : "Aperçu approché. Google choisit lui-même le texte blanc ou noir selon le fond ; la bannière s'affiche en bas."}
      </p>
    </div>
  );
}

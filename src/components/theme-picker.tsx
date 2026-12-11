"use client";

import { ICON_IDS, ICONS, iconPolylines, THEME_IDS, THEMES, type IconId, type ThemeId } from "@shared/card-themes.ts";
import { StripSvg } from "./strip-svg";

// Choix du thème (bande d'exemple aux couleurs du thème) et de l'icône des tampons.

export function ThemePicker({
  value,
  onChange,
  icon,
  required,
  photoUrl,
}: {
  value: ThemeId;
  onChange: (t: ThemeId) => void;
  icon: IconId;
  required: number;
  photoUrl?: string | null;
}) {
  // Le serveur ne lit que les bannières PNG (les anciennes en JPEG donnent un fond uni).
  const photo = photoUrl && !/\.jpe?g($|\?)/.test(photoUrl) ? photoUrl : null;
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Thème">
      {THEME_IDS.map((t) => {
        const th = THEMES[t];
        const on = value === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(t)}
            className={`overflow-hidden rounded-xl border bg-white text-left transition ${on ? "border-neutral-900 ring-2 ring-neutral-900" : "hover:border-neutral-400"}`}
          >
            <StripSvg
              className="aspect-[1125/369] w-full"
              photoUrl={photo}
              scene={{
                theme: t,
                icon,
                type: "STAMPS",
                required: Math.max(2, Math.min(30, required || 10)),
                balance: 3,
                ...th.colors,
                hasPhoto: !!photo,
              }}
            />
            <div className="p-3">
              <p className="font-medium">{th.name}</p>
              <p className="text-xs text-neutral-500">{th.note}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function IconGlyph({ id, size = 28 }: { id: IconId; size?: number }) {
  return (
    <svg viewBox="-55 -55 110 110" width={size} height={size} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round">
        {iconPolylines(id).map((pl, i) => (
          <polyline key={i} points={pl.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} />
        ))}
      </g>
    </svg>
  );
}

export function IconPicker({ value, onChange }: { value: IconId; onChange: (i: IconId) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Icône des tampons">
      {ICON_IDS.map((id) => {
        const on = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            title={ICONS[id].name}
            onClick={() => onChange(id)}
            className={`flex w-[72px] flex-col items-center gap-1 rounded-lg border bg-white py-2 text-xs ${on ? "border-neutral-900 ring-1 ring-neutral-900" : "text-neutral-600 hover:border-neutral-400"}`}
          >
            <IconGlyph id={id} />
            {ICONS[id].name}
          </button>
        );
      })}
    </div>
  );
}

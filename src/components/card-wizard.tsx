"use client";

import { useState, useTransition } from "react";
import { CardPreview } from "@/components/card-preview";
import { ImageField, type RemoveImage, type UploadImage } from "@/components/image-field";
import { IconGlyph, IconPicker, ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PRESETS, THEMES } from "@shared/card-themes.ts";
import { contrast } from "@shared/colors.ts";
import type { FormState } from "@/lib/card-setup";
import type { ProgramInput } from "@shared/program.ts";
import type { ImageKindClient } from "@/lib/resize-image";

// Assistant de création de carte en 6 étapes, avec l'aperçu à côté.
// Le même composant sert au commerçant (/pro/assistant) et au super-admin qui le remplit avec lui.

export type WizardActions = {
  save: (prev: FormState, form: FormData) => Promise<FormState>;
  upload: UploadImage;
  remove: RemoveImage;
  saveLocation: (prev: FormState, form: FormData) => Promise<FormState>;
  geocode: (address: string) => Promise<{ latitude?: number; longitude?: number; error?: string }>;
};

const STEPS = ["Métier", "Thème", "Logo et photo", "Règle", "Point de vente", "Aperçu"];

/** Couleur la plus présente du logo (hors blanc, noir et gris), calculée dans le navigateur. */
async function logoColor(url: string): Promise<string | null> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = Math.max(1, Math.round((64 * img.height) / img.width));
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (a < 200 || max < 40 || max - min < 40) continue; // transparent, trop sombre ou gris
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    buckets.set(k, { n: e.n + 1, r: e.r + r, g: e.g + g, b: e.b + b });
  }
  const best = [...buckets.values()].sort((x, y) => y.n - x.n)[0];
  if (!best) return null;
  return "#" + [best.r, best.g, best.b].map((v) => Math.round(v / best.n).toString(16).padStart(2, "0")).join("");
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

export function CardWizard({
  merchantName,
  initial,
  images: initialImages,
  locations: initialLocations,
  actions,
  links,
  existing = false,
}: {
  merchantName: string;
  initial: ProgramInput;
  images: Record<ImageKindClient, string | null>;
  locations: { name: string; address: string }[];
  actions: WizardActions;
  links: { poster: () => void; publicPage: string; finish: string; finishLabel: string };
  /** La carte existe déjà : on l'enregistre au lieu de la créer. */
  existing?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [v, setV] = useState(initial);
  const [presetId, setPresetId] = useState<string>();
  const [images, setImages] = useState(initialImages);
  const [locations, setLocations] = useState(initialLocations);
  const [loc, setLoc] = useState({ name: merchantName, address: "", latitude: "", longitude: "", relevantText: "" });
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [result, setResult] = useState<FormState>({});
  const [pending, start] = useTransition();

  const set = <K extends keyof ProgramInput>(k: K, val: ProgramInput[K]) => setV((p) => ({ ...p, [k]: val }));
  const photo = images.strip && !/\.jpe?g($|\?)/.test(images.strip) ? images.strip : null;
  const go = (n: number) => {
    setMsg({});
    setStep(Math.max(0, Math.min(STEPS.length - 1, n)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const choosePreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setPresetId(id);
    setV((prev) => ({
      ...prev,
      type: "STAMPS",
      theme: p.theme,
      stampIcon: p.icon,
      rewardText: p.reward,
      stampsRequired: p.stamps,
      ...THEMES[p.theme].colors,
    }));
  };

  const findPosition = () =>
    start(async () => {
      const r = await actions.geocode(loc.address);
      if (r.error) setMsg({ error: r.error });
      else {
        setLoc((p) => ({ ...p, latitude: String(r.latitude), longitude: String(r.longitude) }));
        setMsg({ ok: "Position trouvée." });
      }
    });

  const saveLocation = () =>
    start(async () => {
      const fd = new FormData();
      Object.entries(loc).forEach(([k, val]) => fd.set(k, val));
      const r = await actions.saveLocation({}, fd);
      if (r.ok) {
        setLocations((p) => [...p, { name: loc.name, address: loc.address }]);
        setLoc({ name: merchantName, address: "", latitude: "", longitude: "", relevantText: "" });
        setMsg({ ok: "Point de vente enregistré." });
      } else setMsg({ error: r.error ?? Object.values(r.fieldErrors ?? {}).flat()[0] ?? "Vérifiez l'adresse." });
    });

  const save = () =>
    start(async () => {
      const fd = new FormData();
      Object.entries(v).forEach(([k, val]) => fd.set(k, val == null ? "" : String(val)));
      const r = await actions.save({}, fd);
      setResult(r);
    });

  if (result.ok)
    return (
      <div className="mt-6 max-w-xl space-y-4 rounded-xl border bg-white p-6">
        <h2 className="text-lg font-semibold">{existing ? "Carte enregistrée" : "La carte est prête"}</h2>
        <p className="text-neutral-600">
          Les clients s&apos;inscrivent en scannant le QR code de l&apos;affiche. Les cartes déjà installées se mettent à jour d&apos;elles-mêmes.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={links.poster}>
            Imprimer l&apos;affiche (PDF)
          </Button>
          <Button asChild variant="outline">
            <a href={links.publicPage} target="_blank" rel="noreferrer">Voir la page d&apos;inscription</a>
          </Button>
          <Button asChild variant="ghost">
            <a href={links.finish}>{links.finishLabel}</a>
          </Button>
        </div>
      </div>
    );

  const lowContrast = contrast(v.backgroundColor, v.foregroundColor) < 4.5;
  const errors = Object.entries(result.fieldErrors ?? {});

  return (
    <div className="mt-6 space-y-6">
      <ol className="flex flex-wrap gap-1 text-sm" aria-label="Étapes">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => go(i)}
              aria-current={i === step ? "step" : undefined}
              className={`flex items-center gap-2 rounded-full px-3 py-1.5 ${i === step ? "bg-neutral-900 text-white" : i < step ? "bg-neutral-200 text-neutral-800" : "text-neutral-500 hover:bg-neutral-100"}`}
            >
              <span className="tabular-nums">{i + 1}</span>
              <span className={i === step ? "" : "hidden sm:inline"}>{s}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          {step === 0 && (
            <>
              <h2 className="text-lg font-semibold">Quel est le métier du commerce ?</h2>
              <p className="text-sm text-neutral-600">On propose un thème, une icône et une récompense adaptés. Tout reste modifiable ensuite.</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => choosePreset(p.id)}
                    className={`flex items-center gap-3 rounded-lg border bg-white p-3 text-left text-sm ${presetId === p.id ? "border-neutral-900 ring-1 ring-neutral-900" : "hover:border-neutral-400"}`}
                  >
                    <span className="shrink-0 text-neutral-700"><IconGlyph id={p.icon} /></span>
                    {p.name}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="text-lg font-semibold">Le style de la carte</h2>
              <p className="text-sm text-neutral-600">Les couleurs du thème s&apos;appliquent ; on les ajuste à l&apos;étape suivante si besoin.</p>
              <ThemePicker
                value={v.theme}
                onChange={(t) => setV((p) => ({ ...p, theme: t, ...THEMES[t].colors }))}
                icon={v.stampIcon}
                required={Number(v.stampsRequired) || 10}
                photoUrl={photo}
              />
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-lg font-semibold">Logo, photo et couleurs</h2>
              {(["logo", "icon", "strip"] as const).map((k) => (
                <ImageField key={k} kind={k} url={images[k]} onChange={(u) => setImages((p) => ({ ...p, [k]: u }))} upload={actions.upload} remove={actions.remove} />
              ))}
              <div className="grid gap-4 sm:grid-cols-3">
                {(
                  [
                    ["backgroundColor", "Fond"],
                    ["foregroundColor", "Texte"],
                    ["labelColor", "Libellés"],
                  ] as const
                ).map(([k, label]) => (
                  <Field key={k} label={label}>
                    <div className="flex gap-2">
                      <input type="color" aria-label={label} value={v[k]} onChange={(e) => set(k, e.target.value)} className="h-9 w-12 cursor-pointer rounded border" />
                      <Input value={v[k]} onChange={(e) => set(k, e.target.value)} className="font-mono" />
                    </div>
                  </Field>
                ))}
              </div>
              {images.logo && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const c = await logoColor(images.logo!).catch(() => null);
                      if (c) set("labelColor", c);
                      setMsg(c ? { ok: "Couleur du logo reprise pour les libellés." } : { error: "Pas de couleur nette dans le logo." });
                    })
                  }
                >
                  Reprendre la couleur du logo
                </Button>
              )}
              {lowContrast && <p className="text-sm text-amber-700">Le texte risque d&apos;être peu lisible sur ce fond (contraste faible).</p>}
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="text-lg font-semibold">La règle de fidélité</h2>
              <div className="grid grid-cols-2 gap-2">
                {(["STAMPS", "POINTS"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => set("type", t)}
                    className={`rounded-lg border bg-white p-3 text-left ${v.type === t ? "border-neutral-900 ring-1 ring-neutral-900" : ""}`}
                  >
                    <p className="font-medium">{t === "STAMPS" ? "Tampons" : "Points"}</p>
                    <p className="text-sm text-neutral-500">{t === "STAMPS" ? "Un tampon par passage" : "Des points selon le montant"}</p>
                  </button>
                ))}
              </div>
              {v.type === "STAMPS" ? (
                <Field label="Tampons pour une récompense" hint="Entre 6 et 10 : la récompense reste à portée.">
                  <Input type="number" min={2} max={30} value={v.stampsRequired} onChange={(e) => set("stampsRequired", Number(e.target.value))} className="w-28" />
                </Field>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Points par euro">
                    <Input type="number" min={1} max={100} value={v.pointsPerEuro} onChange={(e) => set("pointsPerEuro", Number(e.target.value))} />
                  </Field>
                  <Field label="Points pour une récompense">
                    <Input type="number" min={10} value={v.pointsRequired} onChange={(e) => set("pointsRequired", Number(e.target.value))} />
                  </Field>
                </div>
              )}
              <Field label="Récompense">
                <Input value={v.rewardText} onChange={(e) => set("rewardText", e.target.value)} maxLength={60} placeholder="1 café offert" />
              </Field>
              <Field label="Nom de la carte" hint="Affiché sur Google Wallet et dans la liste des cartes.">
                <Input value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={40} />
              </Field>
              {v.type === "STAMPS" && v.theme !== "editorial" && (
                <Field label="Icône des tampons">
                  <IconPicker value={v.stampIcon} onChange={(i) => set("stampIcon", i)} />
                </Field>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <h2 className="text-lg font-semibold">Le point de vente</h2>
              <p className="text-sm text-neutral-600">
                Avec la position, la carte s&apos;affiche toute seule sur l&apos;écran verrouillé quand le client passe devant (iPhone).
              </p>
              {locations.length > 0 && (
                <ul className="space-y-1 rounded-lg border bg-white p-3 text-sm">
                  {locations.map((l, i) => (
                    <li key={i}>
                      <span className="font-medium">{l.name}</span> · {l.address}
                    </li>
                  ))}
                </ul>
              )}
              <div className="space-y-4 rounded-lg border bg-white p-4">
                <Field label="Nom">
                  <Input value={loc.name} onChange={(e) => setLoc((p) => ({ ...p, name: e.target.value }))} maxLength={60} />
                </Field>
                <Field label="Adresse">
                  <Input value={loc.address} onChange={(e) => setLoc((p) => ({ ...p, address: e.target.value, latitude: "", longitude: "" }))} placeholder="Rue de Binche 12, 7120 Estinnes" />
                </Field>
                <Field label="Message sur l'écran verrouillé" hint="Facultatif, 80 caractères au plus.">
                  <Input value={loc.relevantText} onChange={(e) => setLoc((p) => ({ ...p, relevantText: e.target.value }))} maxLength={80} placeholder="Votre carte est prête : passez nous voir !" />
                </Field>
                {loc.latitude && <p className="text-xs text-neutral-500">Position : {Number(loc.latitude).toFixed(5)}, {Number(loc.longitude).toFixed(5)}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={pending || loc.address.trim().length < 5} onClick={findPosition}>
                    Trouver la position
                  </Button>
                  <Button type="button" size="sm" disabled={pending || !loc.address.trim()} onClick={saveLocation}>
                    Enregistrer ce point de vente
                  </Button>
                </div>
              </div>
              <Field label="Téléphone du commerce" hint="Facultatif, au dos de la carte.">
                <Input type="tel" value={v.phone ?? ""} onChange={(e) => set("phone", e.target.value)} placeholder="064 12 34 56" className="max-w-xs" />
              </Field>
            </>
          )}

          {step === 5 && (
            <>
              <h2 className="text-lg font-semibold">Dernier coup d&apos;œil</h2>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>Thème : {THEMES[v.theme].name}</li>
                <li>{v.type === "STAMPS" ? `${v.stampsRequired} tampons` : `${v.pointsRequired} points (${v.pointsPerEuro} par euro)`} : {v.rewardText}</li>
                <li>{locations.length ? `${locations.length} point(s) de vente` : "Aucun point de vente (à ajouter plus tard)"}</li>
              </ul>
              {errors.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {errors.map(([k, e]) => <p key={k}>{e?.[0]}</p>)}
                </div>
              )}
              {result.error && !errors.length && <p className="text-sm text-red-600">{result.error}</p>}
              <Button type="button" size="lg" disabled={pending} onClick={save}>
                {pending ? "Enregistrement…" : existing ? "Enregistrer la carte" : "Créer la carte"}
              </Button>
            </>
          )}

          {msg.error && <p className="text-sm text-red-600">{msg.error}</p>}
          {msg.ok && <p className="text-sm text-green-700">{msg.ok}</p>}

          <div className="flex gap-2 border-t pt-4">
            {step > 0 && (
              <Button type="button" variant="ghost" onClick={() => go(step - 1)}>
                Retour
              </Button>
            )}
            {step < STEPS.length - 1 && (
              <Button type="button" className="ml-auto" onClick={() => go(step + 1)}>
                {step === 4 && !locations.length ? "Passer" : "Suivant"}
              </Button>
            )}
          </div>
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <CardPreview
            data={{
              ...v,
              stampsRequired: Number(v.stampsRequired) || 0,
              pointsRequired: Number(v.pointsRequired) || 0,
              merchantName,
              logoUrl: images.logo,
              iconUrl: images.icon,
              stripUrl: images.strip,
              locations,
            }}
          />
        </aside>
      </div>
    </div>
  );
}

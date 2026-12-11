"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CardPreview } from "@/components/card-preview";
import { ImageField } from "@/components/image-field";
import { IconPicker, ThemePicker } from "@/components/theme-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { contrast } from "@shared/colors.ts";
import type { ProgramInput } from "@shared/program.ts";
import { THEMES } from "@shared/card-themes.ts";
import type { ImageKindClient } from "@/lib/resize-image";
import type { cardActions, FormState } from "@/lib/card-setup";

type Images = Record<ImageKindClient, string | null>;

function Err({ e }: { e?: string[] }) {
  return e ? <p className="text-sm text-red-600">{e[0]}</p> : null;
}

export function CardEditor({
  merchantName,
  initial,
  images: initialImages,
  locations,
  actions,
}: {
  actions: ReturnType<typeof cardActions>;
  merchantName: string;
  initial: ProgramInput;
  images: Images;
  locations: { name: string; address: string }[];
}) {
  const [v, setV] = useState(initial);
  const [images, setImages] = useState(initialImages);
  const [state, action, pending] = useActionState<FormState, FormData>(actions.save, {});
  const fe = state.fieldErrors ?? {};
  const set = (k: keyof ProgramInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value }));
  const num = (x: unknown) => Number(x) || 0;
  const lowContrast = contrast(v.backgroundColor, v.foregroundColor) < 4.5;

  const color = (k: "backgroundColor" | "foregroundColor" | "labelColor", label: string) => (
    <div className="space-y-2">
      <Label htmlFor={k}>{label}</Label>
      <div className="flex gap-2">
        <input type="color" aria-label={label} value={v[k]} onChange={set(k)} className="h-9 w-12 cursor-pointer rounded border" />
        <Input id={k} name={k} value={v[k]} onChange={set(k)} className="font-mono" />
      </div>
      <Err e={fe[k]} />
    </div>
  );

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_340px]">
      <form action={action} className="space-y-8">
        <fieldset className="space-y-4">
          <legend className="mb-2 font-medium">Programme</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {(["STAMPS", "POINTS"] as const).map((t) => (
              <label key={t} className={`cursor-pointer rounded-lg border p-3 ${v.type === t ? "border-neutral-900 ring-1 ring-neutral-900" : ""}`}>
                <input type="radio" name="type" value={t} checked={v.type === t} onChange={set("type")} className="sr-only" />
                <p className="font-medium">{t === "STAMPS" ? "Tampons" : "Points"}</p>
                <p className="text-sm text-neutral-500">{t === "STAMPS" ? "Ex. 10 passages = 1 café offert" : "Ex. 1 € = 1 point, 100 points = récompense"}</p>
              </label>
            ))}
          </div>
          {v.type === "STAMPS" ? (
            <div className="space-y-2">
              <Label htmlFor="stampsRequired">Tampons pour une récompense</Label>
              <Input id="stampsRequired" name="stampsRequired" type="number" min={2} max={30} value={v.stampsRequired} onChange={set("stampsRequired")} className="w-28" />
              <Err e={fe.stampsRequired} />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="pointsPerEuro">Points par euro dépensé</Label>
                <Input id="pointsPerEuro" name="pointsPerEuro" type="number" min={1} max={100} value={v.pointsPerEuro} onChange={set("pointsPerEuro")} />
                <Err e={fe.pointsPerEuro} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pointsRequired">Points pour une récompense</Label>
                <Input id="pointsRequired" name="pointsRequired" type="number" min={10} value={v.pointsRequired} onChange={set("pointsRequired")} />
                <Err e={fe.pointsRequired} />
              </div>
            </div>
          )}
          {/* Les valeurs de l'autre type restent enregistrées */}
          {v.type === "STAMPS" ? (
            <>
              <input type="hidden" name="pointsPerEuro" value={v.pointsPerEuro} />
              <input type="hidden" name="pointsRequired" value={v.pointsRequired} />
            </>
          ) : (
            <input type="hidden" name="stampsRequired" value={v.stampsRequired} />
          )}
          <div className="space-y-2">
            <Label htmlFor="name">Nom du programme</Label>
            <Input id="name" name="name" value={v.name} onChange={set("name")} maxLength={40} />
            <Err e={fe.name} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rewardText">Récompense</Label>
            <Input id="rewardText" name="rewardText" value={v.rewardText} onChange={set("rewardText")} maxLength={60} placeholder="1 café offert" />
            <Err e={fe.rewardText} />
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 font-medium">Design</legend>
          <p className="text-sm text-neutral-600">
            Pas d&apos;idée ? <Link href="/pro/assistant" className="underline">L&apos;assistant</Link> propose une carte complète selon votre métier.
          </p>
          <input type="hidden" name="theme" value={v.theme} />
          <input type="hidden" name="stampIcon" value={v.stampIcon} />
          <div className="space-y-2">
            <p className="text-sm font-medium">Thème</p>
            <p className="text-xs text-neutral-500">Changer de thème reprend ses couleurs ; vous pouvez les ajuster ensuite.</p>
            <ThemePicker
              value={v.theme}
              onChange={(t) => setV((p) => ({ ...p, theme: t, ...THEMES[t].colors }))}
              icon={v.stampIcon}
              required={num(v.stampsRequired)}
              photoUrl={images.strip}
            />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Icône des tampons</p>
            <IconPicker value={v.stampIcon} onChange={(i) => setV((p) => ({ ...p, stampIcon: i }))} />
          </div>
          {(["logo", "icon", "strip"] as const).map((k) => (
            <ImageField
              key={k}
              kind={k}
              url={images[k]}
              onChange={(u) => setImages((p) => ({ ...p, [k]: u }))}
              upload={actions.upload}
              remove={actions.remove}
            />
          ))}
          <div className="grid gap-4 sm:grid-cols-3">
            {color("backgroundColor", "Fond")}
            {color("foregroundColor", "Texte")}
            {color("labelColor", "Libellés")}
          </div>
          {lowContrast && <p className="text-sm text-amber-700">Le texte risque d&apos;être peu lisible sur ce fond (contraste faible).</p>}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 font-medium">Verso de la carte</legend>
          <div className="space-y-2">
            <Label htmlFor="openingHours">Horaires</Label>
            <Textarea id="openingHours" name="openingHours" value={v.openingHours ?? ""} onChange={set("openingHours")} rows={3} placeholder={"Mardi au samedi : 7 h – 18 h\nDimanche : 7 h – 13 h"} />
            <Err e={fe.openingHours} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="phone">Téléphone</Label>
              <Input id="phone" name="phone" type="tel" value={v.phone ?? ""} onChange={set("phone")} placeholder="064 12 34 56" />
              <Err e={fe.phone} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="website">Site web</Label>
              <Input id="website" name="website" type="url" value={v.website ?? ""} onChange={set("website")} placeholder="https://" />
              <Err e={fe.website} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="terms">Conditions</Label>
            <Textarea id="terms" name="terms" value={v.terms ?? ""} onChange={set("terms")} rows={3} placeholder="Un tampon par passage, à partir de 5 € d'achat. Récompense valable 6 mois." />
            <Err e={fe.terms} />
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-2 font-medium">Actus</legend>
          <Label htmlFor="newsDailyLimit">Actus envoyées par jour au plus</Label>
          <Input id="newsDailyLimit" name="newsDailyLimit" type="number" min={0} max={2} value={v.newsDailyLimit} onChange={set("newsDailyLimit")} className="w-28" />
          <p className="text-xs text-neutral-500">0 coupe les actus. Deux au plus : Google limite les notifications à 3 par carte et par jour. Une par jour évite de lasser vos clients.</p>
        </fieldset>

        {state.error && (
          <Alert variant="destructive">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}
        {state.ok && !pending && <p className="text-sm text-green-700">Carte enregistrée.</p>}
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer la carte"}
        </Button>
      </form>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <CardPreview
          data={{
            ...v,
            stampsRequired: num(v.stampsRequired),
            pointsRequired: num(v.pointsRequired),
            merchantName,
            logoUrl: images.logo,
            iconUrl: images.icon,
            stripUrl: images.strip,
            locations,
          }}
        />
      </aside>
    </div>
  );
}

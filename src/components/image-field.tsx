"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { resizeImage, type ImageKindClient } from "@/lib/resize-image";

export type UploadImage = (kind: ImageKindClient, form: FormData) => Promise<{ url?: string; error?: string }>;
export type RemoveImage = (kind: ImageKindClient) => Promise<void>;

const IMAGE_LABELS: Record<ImageKindClient, { title: string; help: string }> = {
  logo: { title: "Logo", help: "Affiché en haut de la carte Apple. Format large, fond transparent conseillé (PNG)." },
  icon: { title: "Logo carré", help: "Rond sur Google Wallet, icône des notifications Apple. Carré, centré." },
  strip: { title: "Photo du commerce", help: "Vitrine, produits ou équipe, recadrée en 1125 × 369. Visible avec les thèmes Photo et Classique." },
};

/** Choix d'une image : redimensionnée dans le navigateur, puis envoyée au serveur. */
export function ImageField({
  kind,
  url,
  onChange,
  upload,
  remove,
}: {
  kind: ImageKindClient;
  url: string | null;
  onChange: (u: string | null) => void;
  upload: UploadImage;
  remove: RemoveImage;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const pick = (file?: File) => {
    if (!file) return;
    setError(undefined);
    start(async () => {
      try {
        const blob = await resizeImage(file, kind);
        const fd = new FormData();
        fd.set("file", blob, `${kind}.${blob.type === "image/png" ? "png" : "jpg"}`);
        const res = await upload(kind, fd);
        if (res.error) setError(res.error);
        else onChange(res.url ?? null);
      } catch {
        setError("Image illisible : essayez un PNG ou un JPEG.");
      }
      if (input.current) input.current.value = "";
    });
  };
  const { title, help } = IMAGE_LABELS[kind];
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-white p-3">
      <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-neutral-400">Aucune</span>}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-neutral-500">{help}</p>
        <div className="flex gap-2 pt-1">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? "Envoi…" : url ? "Remplacer" : "Choisir"}
          </Button>
          {url && (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { await remove(kind); onChange(null); })}>
              Retirer
            </Button>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}

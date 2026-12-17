"use client";

import { useEffect, useMemo, useState } from "react";
import { CardWizard } from "@/components/card-wizard";
import { cardActions, loadCardSetup } from "@/lib/card-setup";
import { useMerchant } from "@/lib/merchant-context";
import { openPoster, publicPageUrl } from "@/lib/poster";

export default function AssistantPage() {
  const { merchant } = useMerchant();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadCardSetup>>>(null);
  const actions = useMemo(() => cardActions(merchant.id), [merchant.id]);
  useEffect(() => {
    loadCardSetup(merchant.id).then(setData);
  }, [merchant.id]);
  if (!data) return <p className="text-sm text-neutral-500">Chargement…</p>;
  return (
    <>
      <title>Créer ma carte · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Créer ma carte en 6 étapes</h1>
      <p className="mt-1 text-neutral-600">Environ 5 minutes. Tout reste modifiable ensuite dans « Ma carte ».</p>
      <CardWizard
        merchantName={data.merchant.name}
        existing={data.hasProgram}
        initial={data.initial}
        images={data.images}
        locations={data.locations}
        actions={actions}
        links={{ poster: () => openPoster(merchant.id), publicPage: publicPageUrl(data.merchant.slug), finish: "/pro/", finishLabel: "Aller à l'accueil" }}
      />
    </>
  );
}

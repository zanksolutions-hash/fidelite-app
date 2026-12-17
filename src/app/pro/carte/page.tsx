"use client";

import { useEffect, useMemo, useState } from "react";
import { cardActions, loadCardSetup } from "@/lib/card-setup";
import { useMerchant } from "@/lib/merchant-context";
import { CardEditor } from "./card-editor";

export default function CardPage() {
  const { merchant } = useMerchant();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadCardSetup>>>(null);
  const actions = useMemo(() => cardActions(merchant.id), [merchant.id]);
  useEffect(() => {
    loadCardSetup(merchant.id).then(setData);
  }, [merchant.id]);
  if (!data) return <p className="text-sm text-neutral-500">Chargement…</p>;
  return (
    <>
      <title>Ma carte · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Ma carte de fidélité</h1>
      <p className="mt-1 text-neutral-600">
        {data.hasProgram ? "Les changements s'appliqueront aussi aux cartes déjà installées." : "Rien n'est encore enregistré : voici des valeurs de départ."}
      </p>
      <CardEditor merchantName={data.merchant.name} initial={data.initial} images={data.images} locations={data.locations} actions={actions} />
    </>
  );
}

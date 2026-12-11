"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { CardWizard } from "@/components/card-wizard";
import { cardActions, loadCardSetup } from "@/lib/card-setup";
import { openPoster, publicPageUrl } from "@/lib/poster";

export default function AdminCardPage() {
  return (
    <Suspense>
      <AdminCard />
    </Suspense>
  );
}

/** Assistant de la carte rempli par le super-admin avec le commerçant. */
function AdminCard() {
  const id = useSearchParams().get("id") ?? "";
  const [data, setData] = useState<Awaited<ReturnType<typeof loadCardSetup>> | "missing" | undefined>();
  const actions = useMemo(() => cardActions(id), [id]);
  useEffect(() => {
    loadCardSetup(id).then((d) => setData(d ?? "missing"));
  }, [id]);
  if (data === undefined) return <p className="text-sm text-neutral-500">Chargement…</p>;
  if (data === "missing" || !data) return <p className="text-sm text-neutral-500">Commerçant introuvable.</p>;
  return (
    <>
      <title>Configurer la carte · ZankFidélité</title>
      <Link href={`/admin/commercant/?id=${id}`} className="text-sm text-neutral-600 underline">
        ← {data.merchant.name}
      </Link>
      <h1 className="mt-2 text-xl font-semibold">Configurer la carte de {data.merchant.name}</h1>
      <p className="mt-1 text-neutral-600">À remplir avec le commerçant. {data.hasProgram ? "La carte existe déjà : les changements s'appliqueront aux cartes installées." : ""}</p>
      <CardWizard
        merchantName={data.merchant.name}
        existing={data.hasProgram}
        initial={data.initial}
        images={data.images}
        locations={data.locations}
        actions={actions}
        links={{ poster: () => openPoster(id), publicPage: publicPageUrl(data.merchant.slug), finish: `/admin/commercant/?id=${id}`, finishLabel: "Retour à la fiche" }}
      />
    </>
  );
}

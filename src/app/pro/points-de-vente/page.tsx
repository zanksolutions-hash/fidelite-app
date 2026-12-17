"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MAX_LOCATIONS } from "@shared/inputs.ts";
import { Button } from "@/components/ui/button";
import { cardActions } from "@/lib/card-setup";
import { useMerchant } from "@/lib/merchant-context";
import { supabase } from "@/lib/supabase";
import { LocationForm } from "./location-form";

type Loc = { id: string; name: string; address: string; latitude: number | null; longitude: number | null; relevantText: string | null };

export default function LocationsPage() {
  const { merchant } = useMerchant();
  const actions = useMemo(() => cardActions(merchant.id), [merchant.id]);
  const [locations, setLocations] = useState<Loc[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const { data } = await supabase().from("locations").select("id, name, address, latitude, longitude, relevant_text").eq("merchant_id", merchant.id).order("created_at");
    setLocations((data ?? []).map((l) => ({ ...l, relevantText: l.relevant_text })));
  }, [merchant.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (!locations) return <p className="text-sm text-neutral-500">Chargement…</p>;

  async function remove(id: string) {
    if (!confirm("Supprimer ce point de vente ?")) return;
    const r = await actions.deleteLocation(id);
    setError(r.error ?? "");
    await load();
  }

  return (
    <>
      <title>Points de vente · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Points de vente</h1>
      <p className="mt-1 text-neutral-600">
        Avec sa position, la carte Apple s&apos;affiche sur l&apos;écran verrouillé de vos clients quand ils passent près du commerce.
      </p>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-6 space-y-4">
        {locations.map((l) => (
          <details key={l.id} className="rounded-lg border bg-white">
            <summary className="flex cursor-pointer items-center gap-3 p-4">
              <span className="font-medium">{l.name}</span>
              <span className="truncate text-sm text-neutral-500">{l.address}</span>
              <span className={`ml-auto shrink-0 text-xs ${l.latitude != null ? "text-green-700" : "text-amber-700"}`}>
                {l.latitude != null ? "Position enregistrée" : "Sans position"}
              </span>
            </summary>
            <div className="space-y-4 border-t p-4">
              <LocationForm location={l} actions={actions} onSaved={load} />
              <Button type="button" variant="ghost" size="sm" className="text-red-600" onClick={() => remove(l.id)}>
                Supprimer ce point de vente
              </Button>
            </div>
          </details>
        ))}
        {locations.length < MAX_LOCATIONS ? (
          <div className="rounded-lg border border-dashed bg-white p-4">
            <p className="mb-4 font-medium">Ajouter un point de vente</p>
            <LocationForm key={locations.length} actions={actions} onSaved={load} />
          </div>
        ) : (
          <p className="text-sm text-neutral-500">{MAX_LOCATIONS} points de vente au plus (limite d&apos;Apple Wallet).</p>
        )}
      </div>
    </>
  );
}

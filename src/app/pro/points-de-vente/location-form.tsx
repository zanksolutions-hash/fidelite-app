"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { cardActions, FormState } from "@/lib/card-setup";

type Loc = { id: string; name: string; address: string; latitude: number | null; longitude: number | null; relevantText: string | null };

export function LocationForm({ location, actions, onSaved }: { location?: Loc; actions: ReturnType<typeof cardActions>; onSaved: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, form) => {
    const r = await actions.saveLocation(prev, form);
    if (r.ok) onSaved();
    return r;
  }, {});
  const [address, setAddress] = useState(location?.address ?? "");
  const [lat, setLat] = useState(location?.latitude?.toString() ?? "");
  const [lng, setLng] = useState(location?.longitude?.toString() ?? "");
  const [geoMsg, setGeoMsg] = useState<string>();
  const [locating, start] = useTransition();
  const fe = state.fieldErrors ?? {};
  const err = (k: string) => (fe[k] ? <p className="text-sm text-red-600">{fe[k]![0]}</p> : null);

  const locate = () =>
    start(async () => {
      setGeoMsg(undefined);
      const r = await actions.geocode(address);
      if (r.error) setGeoMsg(r.error);
      else {
        setLat(String(r.latitude));
        setLng(String(r.longitude));
        setGeoMsg("Position trouvée : vérifiez-la sur la carte.");
      }
    });

  return (
    <form action={action} className="space-y-4">
      {location && <input type="hidden" name="id" value={location.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`name-${location?.id}`}>Nom</Label>
          <Input id={`name-${location?.id}`} name="name" defaultValue={location?.name} placeholder="Boulangerie, place de Binche" required />
          {err("name")}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`address-${location?.id}`}>Adresse</Label>
          <Input id={`address-${location?.id}`} name="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Grand-Place 1, 7130 Binche" required />
          {err("address")}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor={`lat-${location?.id}`}>Latitude</Label>
          <Input id={`lat-${location?.id}`} name="latitude" value={lat} onChange={(e) => setLat(e.target.value)} className="w-36 font-mono" inputMode="decimal" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`lng-${location?.id}`}>Longitude</Label>
          <Input id={`lng-${location?.id}`} name="longitude" value={lng} onChange={(e) => setLng(e.target.value)} className="w-36 font-mono" inputMode="decimal" />
        </div>
        <Button type="button" variant="outline" onClick={locate} disabled={locating || address.trim().length < 5}>
          {locating ? "Recherche…" : "Trouver depuis l'adresse"}
        </Button>
        {lat && lng && (
          <a className="pb-2 text-sm underline" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`} target="_blank" rel="noreferrer">
            Voir sur la carte
          </a>
        )}
      </div>
      {err("latitude")}
      {geoMsg && <p className="text-sm text-neutral-600">{geoMsg}</p>}
      <div className="space-y-2">
        <Label htmlFor={`rt-${location?.id}`}>Message à proximité (facultatif)</Label>
        <Input id={`rt-${location?.id}`} name="relevantText" defaultValue={location?.relevantText ?? ""} maxLength={80} placeholder="Votre café offert vous attend !" />
        {err("relevantText")}
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && !pending && <p className="text-sm text-green-700">Enregistré.</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Enregistrement…" : location ? "Enregistrer" : "Ajouter"}
      </Button>
    </form>
  );
}

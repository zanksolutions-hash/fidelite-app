"use client";

import { defaultProgram, IMAGE_FIELD, programInput, type ImageKind, type ProgramInput } from "@shared/program.ts";
import { locationInput } from "@shared/inputs.ts";
import { programFromRow, programToRow } from "@shared/types.ts";
import { imageUrl, supabase } from "./supabase";

// Mise en place de la carte : partagée par l'espace commerçant (Ma carte, assistant) et par
// le super-admin qui configure la carte avec le commerçant. Les droits sont vérifiés par la
// base (règles RLS) : un responsable ne touche que son commerce, et seulement s'il est à jour.

export type FormState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string[] | undefined> };

const READONLY = "Abonnement en lecture seule : la carte ne peut plus être modifiée. Une question : info@zanksolutions.be";
const failed = (e: { code?: string; message?: string } | null) =>
  e?.code === "42501" || /row-level security|violates/i.test(e?.message ?? "") ? READONLY : "Enregistrement impossible. Réessayez dans un instant.";

/** Après un changement : journal, file des Wallets, puis envoi (sans attendre la réponse). */
async function changed(merchantId: string, action: string, targetId?: string) {
  await supabase().rpc("card_changed", { p_merchant: merchantId, p_action: action, p_target_id: targetId ?? null });
  notifyWallets(merchantId);
}

/** Demande la mise à jour des cartes dans les Wallets (Edge Function notify). */
export function notifyWallets(merchantId: string) {
  supabase()
    .functions.invoke("notify", { body: { merchantId } })
    .catch((e) => console.warn("notify", e));
}

/** Programme du commerce (valeurs de départ de l'assistant et de « Ma carte »). */
export async function loadCardSetup(merchantId: string) {
  const sb = supabase();
  const [m, p, l] = await Promise.all([
    sb.from("merchants").select("id, name, slug").eq("id", merchantId).maybeSingle(),
    sb.from("programs").select("*").eq("merchant_id", merchantId).maybeSingle(),
    sb.from("locations").select("id, name, address, latitude, longitude, relevant_text").eq("merchant_id", merchantId).order("created_at"),
  ]);
  if (!m.data) return null;
  const program = p.data ? programFromRow(p.data) : null;
  const base = defaultProgram(m.data.name);
  const initial = (program ? Object.fromEntries(Object.keys(base).map((k) => [k, program[k as keyof typeof base]])) : base) as ProgramInput;
  return {
    merchant: m.data as { id: string; name: string; slug: string },
    program,
    hasProgram: !!program,
    initial,
    images: { logo: imageUrl(program?.logoKey), icon: imageUrl(program?.iconKey), strip: imageUrl(program?.stripKey) },
    locations: (l.data ?? []) as { id: string; name: string; address: string; latitude: number | null; longitude: number | null; relevant_text: string | null }[],
  };
}

async function ensureProgram(merchantId: string) {
  const sb = supabase();
  const { data } = await sb.from("programs").select("*").eq("merchant_id", merchantId).maybeSingle();
  if (data) return data;
  const { data: m } = await sb.from("merchants").select("name").eq("id", merchantId).single();
  const { data: created, error } = await sb
    .from("programs")
    .insert({ merchant_id: merchantId, ...programToRow(defaultProgram(m!.name)) })
    .select("*")
    .single();
  if (error) throw error;
  return created;
}

const randomName = (kind: string) => `${kind}-${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("")}.png`;

export function cardActions(merchantId: string) {
  const sb = () => supabase();
  return {
    async save(_prev: FormState, form: FormData): Promise<FormState> {
      const parsed = programInput.safeParse(Object.fromEntries(form));
      if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors, error: "Vérifiez les champs signalés." };
      const { error } = await sb()
        .from("programs")
        .upsert({ merchant_id: merchantId, ...programToRow(parsed.data) }, { onConflict: "merchant_id" });
      if (error) return { error: failed(error) };
      await changed(merchantId, "program.update");
      return { ok: true };
    },

    async upload(kind: ImageKind, form: FormData): Promise<{ url?: string; error?: string }> {
      const file = form.get("file");
      if (!(file instanceof Blob)) return { error: "Aucun fichier reçu." };
      try {
        const program = await ensureProgram(merchantId);
        const path = `${merchantId}/${randomName(kind)}`;
        const up = await sb().storage.from("images").upload(path, file, { contentType: "image/png", upsert: false });
        if (up.error) return { error: /size|large/i.test(up.error.message) ? "Image trop lourde (2 Mo au plus)." : failed(null) };
        const field = IMAGE_FIELD[kind];
        const { error } = await sb().from("programs").update({ [field]: path }).eq("merchant_id", merchantId);
        if (error) {
          await sb().storage.from("images").remove([path]);
          return { error: failed(error) };
        }
        if (program[field]) await sb().storage.from("images").remove([program[field]]);
        await changed(merchantId, "image.update");
        return { url: imageUrl(path)! };
      } catch (e) {
        return { error: failed(e as { message?: string }) };
      }
    },

    async remove(kind: ImageKind): Promise<void> {
      const field = IMAGE_FIELD[kind];
      const { data } = await sb().from("programs").select(field).eq("merchant_id", merchantId).maybeSingle();
      const old = (data as Record<string, string | null> | null)?.[field];
      if (!old) return;
      await sb().from("programs").update({ [field]: null }).eq("merchant_id", merchantId);
      await sb().storage.from("images").remove([old]);
      await changed(merchantId, "image.delete");
    },

    async saveLocation(_prev: FormState, form: FormData): Promise<FormState> {
      const parsed = locationInput.safeParse(Object.fromEntries(form));
      if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
      const row = { name: parsed.data.name, address: parsed.data.address, latitude: parsed.data.latitude, longitude: parsed.data.longitude, relevant_text: parsed.data.relevantText ?? null };
      const id = form.get("id");
      if (id) {
        const { data, error } = await sb().from("locations").update(row).eq("id", String(id)).eq("merchant_id", merchantId).select("id");
        if (error) return { error: failed(error) };
        if (!data?.length) return { error: "Point de vente introuvable." };
        await changed(merchantId, "location.update", String(id));
      } else {
        const { data, error } = await sb().from("locations").insert({ ...row, merchant_id: merchantId }).select("id").single();
        if (error) return { error: error.message.includes("MAX_LOCATIONS") ? "10 points de vente au plus." : failed(error) };
        await changed(merchantId, "location.create", data.id);
      }
      return { ok: true };
    },

    async deleteLocation(id: string): Promise<FormState> {
      const { data, error } = await sb().from("locations").delete().eq("id", id).eq("merchant_id", merchantId).select("id");
      if (error) return { error: failed(error) };
      if (!data?.length) return { error: "Point de vente introuvable." };
      await changed(merchantId, "location.delete", id);
      return { ok: true };
    },

    geocode,
  };
}

/**
 * Adresse → coordonnées par Nominatim (OpenStreetMap), depuis le navigateur. Usage léger :
 * un clic du commerçant. Seule l'adresse du commerce est envoyée, jamais de donnée client.
 */
export async function geocode(address: string): Promise<{ latitude?: number; longitude?: number; error?: string }> {
  if (address.trim().length < 5) return { error: "Adresse trop courte." };
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=be,fr,lu,nl&accept-language=fr&q=${encodeURIComponent(address)}`;
    const res = await fetch(url);
    if (!res.ok) return { error: "Service de géolocalisation indisponible." };
    const [hit] = (await res.json()) as { lat: string; lon: string }[];
    return hit
      ? { latitude: Number(Number(hit.lat).toFixed(6)), longitude: Number(Number(hit.lon).toFixed(6)) }
      : { error: "Adresse introuvable : saisissez les coordonnées à la main." };
  } catch {
    return { error: "Service de géolocalisation indisponible." };
  }
}

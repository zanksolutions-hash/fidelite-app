"use client";

import { programFromRow } from "@shared/types.ts";
import { posterPdf } from "./poster-pdf";
import { imageUrl, supabase } from "./supabase";

export const publicPageUrl = (slug: string) => `${window.location.origin}/c/?s=${encodeURIComponent(slug)}`;

/** Affiche A5 du QR code d'inscription, fabriquée dans le navigateur puis ouverte dans un onglet. */
export async function openPoster(merchantId: string) {
  const tab = window.open("", "_blank");
  const sb = supabase();
  const [{ data: m }, { data: row }] = await Promise.all([
    sb.from("merchants").select("name, slug").eq("id", merchantId).single(),
    sb.from("programs").select("*").eq("merchant_id", merchantId).maybeSingle(),
  ]);
  if (!m || !row) {
    tab?.close();
    alert("Configurez d'abord la carte.");
    return;
  }
  const p = programFromRow(row);
  const logoUrl = imageUrl(p.logoKey ?? p.iconKey);
  const logo = logoUrl ? new Uint8Array(await (await fetch(logoUrl)).arrayBuffer()) : null;
  const pdf = posterPdf({
    merchantName: m.name,
    programName: p.name,
    rewardLine: p.type === "STAMPS" ? `${p.stampsRequired} tampons : ${p.rewardText}` : `${p.pointsRequired} points : ${p.rewardText}`,
    url: publicPageUrl(m.slug),
    backgroundColor: p.backgroundColor,
    foregroundColor: p.foregroundColor,
    logo,
  });
  const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" }));
  if (tab) tab.location.href = url;
  else window.location.href = url;
}

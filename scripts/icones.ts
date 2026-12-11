// Icônes de l'appli de scan (PWA) : cible orange sur fond foncé. `npx tsx scripts/icones.ts`
import { writeFileSync } from "node:fs";
import { pixelPng } from "../supabase/functions/_shared/png.ts";

const BG: [number, number, number] = [26, 26, 26];
const FG: [number, number, number] = [232, 89, 12];
function icon(size: number, scale = 1) {
  // Anti-crénelage simple : 4 × 4 échantillons par pixel.
  return pixelPng(size, (x, y) => {
    let hit = 0;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const dx = (x + (i + 0.5) / 4) / size - 0.5;
        const dy = (y + (j + 0.5) / 4) / size - 0.5;
        const d = Math.hypot(dx, dy) / scale;
        if ((d > 0.2 && d < 0.3) || d < 0.09) hit++;
      }
    const a = hit / 16;
    return BG.map((b, k) => Math.round(b + (FG[k] - b) * a)) as [number, number, number];
  });
}
writeFileSync("public/icons/icon-192.png", icon(192));
writeFileSync("public/icons/icon-512.png", icon(512));
writeFileSync("public/icons/maskable-512.png", icon(512, 0.8));
writeFileSync("public/icons/apple-touch-icon.png", icon(180));
console.log("Icônes écrites dans public/icons/");

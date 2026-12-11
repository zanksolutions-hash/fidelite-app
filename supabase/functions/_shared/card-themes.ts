// Thèmes de carte, icônes de tampon et métiers proposés par l'assistant.
// La bande (strip Apple, image héros Google) est décrite ici comme une « scène » de formes simples :
// le serveur la dessine en pixels (scene-raster.ts), l'aperçu du navigateur en SVG (card-preview.tsx).
// Une seule description : l'aperçu montre exactement ce que recevra le Wallet.

import { STRIP_H as H, STRIP_W as W, stampLayout } from "./stamp-layout.ts";

// ── Icônes (traits dans un carré de 100, centrés sur 0) ──

export const ICON_IDS = ["check", "croissant", "cafe", "ciseaux", "coeur", "fleur", "pizza", "vernis", "halteres", "patte", "burger", "verre", "etoile"] as const;
export type IconId = (typeof ICON_IDS)[number];

type IconDef = { name: string; d: string; ellipses?: [number, number, number, number][] };

const star = (r: number, k: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * k : r;
    return `${i ? "L" : "M"}${(Math.cos(a) * rr).toFixed(1)} ${(Math.sin(a) * rr).toFixed(1)}`;
  }).join(" ") + " Z";

export const ICONS: Record<IconId, IconDef> = {
  check: { name: "Coche", d: "M-20 1 L-5 16 L22 -14" },
  croissant: { name: "Croissant", d: "M-46 16 Q-30 -40 0 -36 Q30 -40 46 16 Q34 4 22 4 Q12 12 0 12 Q-12 12 -22 4 Q-34 4 -46 16 Z M-24 -20 L-18 4 M0 -36 L0 12 M24 -20 L18 4" },
  cafe: { name: "Café", d: "M-30 -10 L22 -10 L22 8 C22 24 10 32 -4 32 C-18 32 -30 24 -30 8 Z M22 -2 C36 -2 36 18 21 18 M-14 -22 C-18 -28 -10 -32 -14 -38 M2 -22 C-2 -28 6 -32 2 -38 M-40 40 L32 40" },
  ciseaux: { name: "Ciseaux", d: "M-7 17 L22 -38 M7 17 L-22 -38", ellipses: [[-14, 26, 11, 11], [14, 26, 11, 11]] },
  coeur: { name: "Cœur", d: "M0 32 C-42 6 -38 -30 -13 -30 C-5 -30 0 -23 0 -17 C0 -23 5 -30 13 -30 C38 -30 42 6 0 32 Z" },
  fleur: { name: "Fleur", d: "M-18 -6 C-22 -30 -10 -36 -6 -26 L0 -36 L6 -26 C10 -36 22 -30 18 -6 C14 6 -14 6 -18 -6 Z M0 4 L0 40 M0 26 C-10 16 -22 18 -24 24 C-14 32 -4 30 0 26 M0 32 C8 24 18 24 20 30" },
  pizza: { name: "Pizza", d: "M0 38 L-32 -24 C-12 -34 12 -34 32 -24 Z M-27 -14 C-10 -22 10 -22 27 -14", ellipses: [[-6, -6, 4, 4], [8, 10, 4, 4]] },
  vernis: { name: "Vernis", d: "M-16 -2 L16 -2 L16 34 C16 38 13 40 9 40 L-9 40 C-13 40 -16 38 -16 34 Z M-8 -2 L-8 -40 L8 -40 L8 -2 M-16 14 L16 14" },
  halteres: { name: "Sport", d: "M-26 0 L26 0 M-34 -16 L-34 16 M-26 -24 L-26 24 M34 -16 L34 16 M26 -24 L26 24" },
  patte: { name: "Animaux", d: "M0 30 C-20 30 -22 10 -10 4 C-4 1 4 1 10 4 C22 10 20 30 0 30 Z", ellipses: [[-28, -6, 7, 9], [28, -6, 7, 9], [-11, -26, 7, 9], [11, -26, 7, 9]] },
  burger: { name: "Burger", d: "M-36 -6 C-36 -30 36 -30 36 -6 Z M-38 6 C-26 0 -14 12 0 6 C14 0 26 12 38 6 M-36 18 L36 18 L36 24 C36 30 32 32 26 32 L-26 32 C-32 32 -36 30 -36 24 Z" },
  verre: { name: "Bar", d: "M-28 -34 L28 -34 L0 2 Z M0 2 L0 36 M-18 38 L18 38 M-18 -20 L18 -20" },
  etoile: { name: "Étoile", d: star(38, 0.45) },
};

type Pt = [number, number];

/** Découpe un tracé (M, L, C, Q, Z en absolu) et les ellipses en lignes brisées. */
function flatten(def: IconDef): Pt[][] {
  const out: Pt[][] = [];
  const tok = def.d.match(/[MLCQZ]|-?\d*\.?\d+/g) ?? [];
  let i = 0, cur: Pt[] = [], p: Pt = [0, 0], start: Pt = [0, 0];
  const num = () => Number(tok[i++]);
  while (i < tok.length) {
    const c = tok[i++];
    if (c === "M") {
      if (cur.length > 1) out.push(cur);
      p = [num(), num()];
      start = p;
      cur = [p];
    } else if (c === "L") {
      p = [num(), num()];
      cur.push(p);
    } else if (c === "C" || c === "Q") {
      const pts: Pt[] = c === "C" ? [[num(), num()], [num(), num()], [num(), num()]] : [[num(), num()], [num(), num()]];
      const p0 = p;
      for (let s = 1; s <= 14; s++) {
        const t = s / 14, u = 1 - t;
        cur.push(
          c === "C"
            ? [u * u * u * p0[0] + 3 * u * u * t * pts[0][0] + 3 * u * t * t * pts[1][0] + t * t * t * pts[2][0], u * u * u * p0[1] + 3 * u * u * t * pts[0][1] + 3 * u * t * t * pts[1][1] + t * t * t * pts[2][1]]
            : [u * u * p0[0] + 2 * u * t * pts[0][0] + t * t * pts[1][0], u * u * p0[1] + 2 * u * t * pts[0][1] + t * t * pts[1][1]],
        );
      }
      p = pts[pts.length - 1];
    } else if (c === "Z") {
      cur.push(start);
      p = start;
    }
  }
  if (cur.length > 1) out.push(cur);
  for (const [cx, cy, rx, ry] of def.ellipses ?? [])
    out.push(Array.from({ length: 33 }, (_, k) => [cx + rx * Math.cos((k / 32) * 2 * Math.PI), cy + ry * Math.sin((k / 32) * 2 * Math.PI)] as Pt));
  return out;
}

const FLAT = Object.fromEntries(ICON_IDS.map((id) => [id, flatten(ICONS[id])])) as Record<IconId, Pt[][]>;
export const iconPolylines = (id: IconId) => FLAT[id] ?? FLAT.check;

// ── Couleurs ──

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** Mélange a → b (t = 0 : a, t = 1 : b). */
export const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return hex(x.map((v, k) => v + (y[k] - v) * t));
};

// ── Scène ──

export type Stop = [number, string, number]; // position 0–1, couleur, opacité
export type Paint =
  | { c: string; a?: number }
  | { radial: { cx: number; cy: number; r: number; stops: Stop[] } }
  | { linear: { y0: number; y1: number; stops: Stop[] } }; // vertical

export type Shape =
  | { k: "rect"; paint: Paint }
  | { k: "photo"; opacity: number }
  | { k: "disc"; cx: number; cy: number; r: number; paint: Paint; soft?: number }
  | { k: "ring"; cx: number; cy: number; r: number; w: number; c: string; a?: number; dash?: [number, number] }
  | { k: "poly"; pts: Pt[]; paint: Paint }
  | { k: "lines"; polys: Pt[][]; w: number; c: string; a?: number };

export const THEME_IDS = ["classique", "or", "cire", "photo", "editorial", "verre", "pastel"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEMES: Record<ThemeId, { name: string; note: string; colors: { backgroundColor: string; foregroundColor: string; labelColor: string } }> = {
  classique: { name: "Classique", note: "Pastilles pleines aux couleurs de la carte, la bannière en filigrane.", colors: { backgroundColor: "#1a1a1a", foregroundColor: "#ffffff", labelColor: "#e8590c" } },
  or: { name: "Noir & or", note: "Médaillons dorés frappés de l'icône, fond noir chaud.", colors: { backgroundColor: "#14110e", foregroundColor: "#f2e9d8", labelColor: "#c8a465" } },
  cire: { name: "Cachet de cire", note: "Un cachet de cire à chaque passage, sur papier crème.", colors: { backgroundColor: "#f4eee3", foregroundColor: "#2b211a", labelColor: "#8a5a3c" } },
  photo: { name: "Photo", note: "La photo du commerce en pleine largeur, les tampons posés dessus.", colors: { backgroundColor: "#fbf8f3", foregroundColor: "#1d1b19", labelColor: "#9a5b26" } },
  editorial: { name: "Éditorial", note: "Le solde en grand et une jauge fine. Sobre et très lisible.", colors: { backgroundColor: "#ece5d9", foregroundColor: "#1c1a17", labelColor: "#7d6a52" } },
  verre: { name: "Verre", note: "Couleur de la marque en profondeur, pastilles en verre dépoli.", colors: { backgroundColor: "#1d3a33", foregroundColor: "#eef5f1", labelColor: "#9fcdb9" } },
  pastel: { name: "Pastel", note: "Fond clair, pastilles teintées douces et icône du métier.", colors: { backgroundColor: "#ffffff", foregroundColor: "#2a2523", labelColor: "#b0605a" } },
};

/** Thèmes qui affichent la bannière du commerçant. */
export const usesPhoto = (theme: ThemeId) => theme === "classique" || theme === "photo";

export type SceneInput = {
  theme: ThemeId;
  icon: IconId;
  type: "STAMPS" | "POINTS";
  required: number;
  balance: number;
  backgroundColor: string;
  foregroundColor: string;
  labelColor: string;
  hasPhoto: boolean;
};

/** Grille de pastilles dans une zone : 1 rangée jusqu'à `oneRow`, puis 2, puis 3 ; dernière rangée centrée. */
function grid(n: number, o: { top: number; bottom: number; padX: number; maxD: number; gapR: number; oneRow: number }) {
  const rows = n <= o.oneRow ? 1 : n <= o.oneRow * 2 + 2 ? 2 : 3;
  const cols = Math.ceil(n / rows);
  const h = o.bottom - o.top;
  const d = Math.min(o.maxD, (W - 2 * o.padX) / (cols + (cols - 1) * o.gapR), h / (rows + (rows - 1) * o.gapR));
  const gap = d * o.gapR, top = o.top + (h - (rows * d + (rows - 1) * gap)) / 2;
  return Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols), c = i - r * cols;
    const left = (W - (inRow * d + (inRow - 1) * gap)) / 2;
    return { cx: left + c * (d + gap) + d / 2, cy: top + r * (d + gap) + d / 2, d };
  });
}

/** Icône placée : centre, taille (côté du carré de 100), rotation en degrés. */
function iconAt(id: IconId, cx: number, cy: number, size: number, rot = 0): Pt[][] {
  const s = size / 100, ca = Math.cos((rot * Math.PI) / 180), sa = Math.sin((rot * Math.PI) / 180);
  return iconPolylines(id).map((pl) => pl.map(([x, y]) => [cx + (x * ca - y * sa) * s, cy + (x * sa + y * ca) * s] as Pt));
}
const ic = (id: IconId, cx: number, cy: number, size: number, sw: number, c: string, a = 1, rot = 0): Shape => ({
  k: "lines", polys: iconAt(id, cx, cy, size, rot), w: (sw * size) / 100, c, a,
});

const solid = (c: string, a = 1): Paint => ({ c, a });
const BLACK = "#000000", WHITE = "#ffffff";

/** Bord irrégulier du cachet de cire. */
function waxBlob(cx: number, cy: number, r: number, seed: number): Pt[] {
  return Array.from({ length: 72 }, (_, k) => {
    const a = (k / 72) * Math.PI * 2, rr = r * (1 + 0.045 * Math.sin(11 * a + seed) + 0.025 * Math.sin(5 * a + 2 * seed));
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as Pt;
  });
}

export function stripScene(s: SceneInput): Shape[] {
  const { theme, backgroundColor: bg, foregroundColor: fg, labelColor: lb } = s;
  const out: Shape[] = [];
  const iconId: IconId = s.icon in ICONS ? s.icon : "check";
  const n = Math.max(1, Math.min(30, s.required));
  const got = Math.max(0, Math.min(n, s.balance));

  // Fond
  switch (theme) {
    case "classique":
      out.push({ k: "rect", paint: solid(bg) });
      if (s.hasPhoto) out.push({ k: "photo", opacity: 0.35 });
      break;
    case "or":
      out.push({ k: "rect", paint: { radial: { cx: W / 2, cy: H * 0.45, r: W * 0.6, stops: [[0, mix(bg, "#c8a465", 0.12), 1], [1, bg, 1]] } } });
      out.push({ k: "lines", polys: [[[0, 1.5], [W, 1.5]], [[0, H - 1.5], [W, H - 1.5]]], w: 3, c: lb, a: 0.35 });
      break;
    case "cire":
      out.push({ k: "rect", paint: solid(mix(bg, fg, 0.04)) });
      break;
    case "photo":
      out.push({ k: "rect", paint: solid(mix(fg, lb, 0.35)) });
      if (s.hasPhoto) out.push({ k: "photo", opacity: 1 });
      out.push({ k: "rect", paint: { linear: { y0: H * 0.25, y1: H, stops: [[0, BLACK, 0], [1, BLACK, 0.62]] } } });
      break;
    case "editorial":
      out.push({ k: "rect", paint: solid(mix(bg, fg, 0.05)) });
      break;
    case "verre":
      out.push({ k: "rect", paint: solid(mix(bg, BLACK, 0.15)) });
      out.push({ k: "rect", paint: { radial: { cx: W * 0.18, cy: H * 0.2, r: W * 0.55, stops: [[0, mix(bg, WHITE, 0.2), 0.75], [1, mix(bg, WHITE, 0.2), 0]] } } });
      out.push({ k: "rect", paint: { radial: { cx: W * 0.88, cy: H * 0.95, r: W * 0.6, stops: [[0, mix(bg, fg, 0.45), 0.35], [1, mix(bg, fg, 0.45), 0]] } } });
      break;
    case "pastel":
      out.push({ k: "rect", paint: solid(mix(lb, WHITE, 0.9)) });
      break;
  }

  // Points : une jauge aux couleurs du thème
  if (s.type === "POINTS") {
    const frac = Math.max(0, Math.min(1, s.balance / Math.max(1, s.required)));
    const thin = theme === "editorial";
    const w = thin ? 12 : 34, y = H - 64 - 17, left = 70 + w / 2, right = W - 70 - w / 2;
    const [track, trackA, fill] =
      theme === "or" ? [lb, 0.3, lb]
      : theme === "cire" ? [fg, 0.15, "#8f2630"]
      : theme === "photo" ? [WHITE, 0.3, WHITE]
      : theme === "verre" ? [WHITE, 0.18, fg]
      : theme === "pastel" ? [mix(lb, WHITE, 0.62), 1, lb]
      : theme === "editorial" ? [fg, 0.14, fg]
      : [fg, 0.3, fg];
    out.push({ k: "lines", polys: [[[left, y], [right, y]]], w, c: track, a: trackA });
    if (frac > 0) out.push({ k: "lines", polys: [[[left, y], [left + (right - left) * frac, y]]], w, c: fill });
    return out;
  }

  // Tampons
  if (theme === "editorial") {
    const left = 39, right = W - 39, gap = n > 12 ? 8 : 16, seg = (right - left - gap * (n - 1)) / n, y = H - 70, h = 12;
    for (let i = 0; i < n; i++) {
      const x0 = left + i * (seg + gap) + h / 2, x1 = Math.max(x0, left + i * (seg + gap) + seg - h / 2);
      out.push({ k: "lines", polys: [[[x0, y], [x1, y]]], w: h, c: fg, a: i < got ? 1 : 0.14 });
    }
    return out;
  }

  const slots =
    theme === "classique" ? stampLayout(n).slots.map((p) => ({ ...p, d: stampLayout(n).d }))
    : theme === "photo" ? grid(n, { top: H * 0.4, bottom: H - 14, padX: 30, maxD: 94, gapR: 0.15, oneRow: 12 })
    : grid(n, { top: 20, bottom: H - 20, padX: 70, maxD: 160, gapR: 0.22, oneRow: 6 });
  const rots = [-14, 9, -5, 16, -10, 6, -16, 11, -7, 3];

  slots.forEach(({ cx, cy, d }, i) => {
    const r = d / 2, earned = i < got, last = i === n - 1;
    switch (theme) {
      case "classique":
        if (earned) {
          out.push({ k: "disc", cx, cy, r, paint: solid(fg) });
          out.push(ic(iconId, cx, cy, iconId === "check" ? d : d * 0.6, iconId === "check" ? 10 : 7, bg));
        } else {
          out.push({ k: "ring", cx, cy, r: r - d * 0.0175, w: d * 0.035, c: fg, a: 0.55 });
          if (last) out.push({ k: "poly", pts: iconAt("etoile", cx, cy, d * 0.42 * (100 / 76))[0], paint: solid(fg, 0.55) });
        }
        break;
      case "or":
        if (earned) {
          out.push({ k: "disc", cx, cy: cy + 5, r, paint: solid(BLACK, 0.45), soft: 6 });
          out.push({ k: "disc", cx, cy, r, paint: { radial: { cx: cx - d * 0.15, cy: cy - d * 0.22, r: d * 0.8, stops: [[0, "#fff1c9", 1], [0.35, "#e2bd70", 1], [0.75, "#a87c35", 1], [1, "#7d5a24", 1]] } } });
          out.push({ k: "ring", cx, cy, r: r * 0.84, w: 2.5, c: "#6e4d1c", a: 0.55 });
          out.push({ k: "ring", cx, cy, r: r * 0.84 - 3, w: 2, c: "#fff3cf", a: 0.35 });
          out.push(ic(iconId, cx, cy, iconId === "check" ? d * 0.9 : d * 0.56, 7.5, "#4a3312"));
        } else {
          out.push({ k: "ring", cx, cy, r: r - 2, w: 3, c: lb, a: 0.38 });
          if (last) out.push(ic("etoile", cx, cy, d * 0.42, 5, lb, 0.75));
          else out.push({ k: "disc", cx, cy, r: 4, paint: solid(lb, 0.38) });
        }
        break;
      case "cire": {
        if (earned) {
          const rot = rots[i % rots.length];
          const blob = waxBlob(cx, cy, r, i);
          out.push({ k: "poly", pts: blob.map(([x, y]) => [x + 2, y + 5] as Pt), paint: solid("#3a0a10", 0.28) });
          out.push({ k: "poly", pts: blob, paint: { radial: { cx: cx - d * 0.12, cy: cy - d * 0.18, r: d * 0.78, stops: [[0, "#c2525a", 1], [0.55, "#8f2630", 1], [1, "#5e121b", 1]] } } });
          out.push({ k: "ring", cx, cy, r: r * 0.66, w: 4, c: "#4a0d14", a: 0.55 });
          out.push({ k: "ring", cx: cx - 1.5, cy: cy - 1.5, r: r * 0.66, w: 2, c: WHITE, a: 0.16 });
          const size = iconId === "check" ? d * 0.75 : d * 0.46;
          out.push(ic(iconId, cx - 1.5, cy - 1.5, size, 8, WHITE, 0.16, rot));
          out.push(ic(iconId, cx, cy, size, 8, "#4a0d14", 0.8, rot));
        } else {
          out.push({ k: "ring", cx, cy, r: r * 0.9, w: 3, c: fg, a: 0.26, dash: [7, 9] });
          if (last) out.push(ic("etoile", cx, cy, d * 0.4, 5, lb, 0.8));
        }
        break;
      }
      case "photo":
        if (earned) {
          out.push({ k: "disc", cx, cy: cy + 3, r, paint: solid(BLACK, 0.3), soft: 3 });
          out.push({ k: "disc", cx, cy, r, paint: solid(bg) });
          out.push(ic(iconId, cx, cy, iconId === "check" ? d : d * 0.62, iconId === "check" ? 10 : 8, lb));
        } else {
          out.push({ k: "disc", cx, cy, r, paint: solid(WHITE, 0.14) });
          out.push({ k: "ring", cx, cy, r: r - 1.5, w: 3, c: WHITE, a: 0.55 });
          if (last) out.push(ic("etoile", cx, cy, d * 0.46, 6, WHITE, 0.9));
          else if (iconId !== "check") out.push(ic(iconId, cx, cy, d * 0.62, 7, WHITE, 0.45));
        }
        break;
      case "verre":
        if (earned) {
          out.push({ k: "disc", cx, cy: cy + 6, r, paint: solid(BLACK, 0.25), soft: 6 });
          out.push({ k: "disc", cx, cy, r, paint: solid(fg) });
          out.push(ic(iconId, cx, cy, iconId === "check" ? d * 0.95 : d * 0.58, iconId === "check" ? 10 : 7.5, bg));
        } else {
          out.push({ k: "disc", cx, cy, r, paint: { linear: { y0: cy - r, y1: cy + r, stops: [[0, WHITE, 0.22], [1, WHITE, 0.06]] } } });
          out.push({ k: "ring", cx, cy, r: r - 1.5, w: 3, c: WHITE, a: 0.28 });
          const arc: Pt[] = Array.from({ length: 13 }, (_, k) => {
            const a = ((-141 + (65 * k) / 12) * Math.PI) / 180;
            return [cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8];
          });
          out.push({ k: "lines", polys: [arc], w: 4, c: WHITE, a: 0.45 });
          if (last) out.push(ic("etoile", cx, cy, d * 0.44, 5.5, lb));
        }
        break;
      case "pastel": {
        const tint = mix(lb, WHITE, 0.62);
        if (earned) {
          out.push({ k: "disc", cx, cy, r, paint: solid(tint) });
          out.push(ic(iconId, cx, cy, iconId === "check" ? d * 0.9 : d * 0.6, iconId === "check" ? 9 : 6.5, mix(lb, BLACK, 0.2)));
        } else {
          out.push({ k: "disc", cx, cy, r, paint: solid(WHITE) });
          out.push({ k: "ring", cx, cy, r: r - 1.5, w: 3, c: tint });
          if (last) out.push(ic("etoile", cx, cy, d * 0.46, 6, lb));
          else if (iconId !== "check") out.push(ic(iconId, cx, cy, d * 0.6, 5.5, mix(lb, WHITE, 0.55)));
        }
        break;
      }
    }
  });
  return out;
}

// ── Métiers (assistant) ──

export type Preset = { id: string; name: string; icon: IconId; theme: ThemeId; reward: string; stamps: number };

export const PRESETS: Preset[] = [
  { id: "boulangerie", name: "Boulangerie, pâtisserie", icon: "croissant", theme: "cire", reward: "1 viennoiserie offerte", stamps: 10 },
  { id: "cafe", name: "Café, salon de thé", icon: "cafe", theme: "verre", reward: "1 café offert", stamps: 9 },
  { id: "bar", name: "Bar", icon: "verre", theme: "or", reward: "1 verre offert", stamps: 10 },
  { id: "coiffeur", name: "Coiffeur, barbier", icon: "ciseaux", theme: "or", reward: "1 coupe offerte", stamps: 8 },
  { id: "institut", name: "Institut, onglerie", icon: "vernis", theme: "pastel", reward: "1 soin offert", stamps: 8 },
  { id: "fleuriste", name: "Fleuriste", icon: "fleur", theme: "pastel", reward: "1 bouquet de saison", stamps: 8 },
  { id: "pizzeria", name: "Pizzeria, restaurant", icon: "pizza", theme: "photo", reward: "1 pizza offerte", stamps: 10 },
  { id: "snack", name: "Snack, friterie, burger", icon: "burger", theme: "photo", reward: "1 menu offert", stamps: 10 },
  { id: "sport", name: "Salle de sport, coach", icon: "halteres", theme: "editorial", reward: "1 séance offerte", stamps: 10 },
  { id: "animaux", name: "Animalerie, toilettage", icon: "patte", theme: "verre", reward: "1 toilettage offert", stamps: 8 },
  { id: "boutique", name: "Boutique, cadeaux", icon: "coeur", theme: "editorial", reward: "10 € offerts", stamps: 10 },
  { id: "autre", name: "Autre commerce", icon: "etoile", theme: "classique", reward: "1 produit offert", stamps: 10 },
];

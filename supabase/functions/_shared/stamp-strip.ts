import { stripScene, type IconId, type Paint, type Shape, type ThemeId } from "./card-themes.ts";
import { decodePngPixels, encodePng } from "./png.ts";
import { STRIP_H, STRIP_W } from "./stamp-layout.ts";

// Bande de la carte (strip Apple, image héros Google), dessinée pour chaque solde selon le thème choisi.
// La scène (formes simples) vient de card-themes.ts ; ici on la peint en pixels, avec un anticrénelage
// par distance au bord. Pas de canvas ni de librairie : marche dans un Worker.

export { STRIP_H, STRIP_W };

export type StripInput = {
  type: "STAMPS" | "POINTS";
  required: number; // tampons ou points pour la récompense
  balance: number;
  backgroundColor: string;
  foregroundColor: string;
  labelColor?: string;
  theme?: ThemeId;
  icon?: IconId;
  /** Bannière du commerçant (PNG), facultative. */
  photo?: Uint8Array | null;
};

type Rgb = [number, number, number];
const rgbOf = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Couleur et opacité d'une peinture en un point. */
function painter(p: Paint): (x: number, y: number) => [number, number, number, number] {
  if ("c" in p) {
    const c = rgbOf(p.c), a = p.a ?? 1;
    return () => [c[0], c[1], c[2], a];
  }
  const stops = ("radial" in p ? p.radial.stops : p.linear.stops).map(([t, c, a]) => ({ t, c: rgbOf(c), a }));
  const at = (t: number): [number, number, number, number] => {
    t = clamp01(t);
    let i = 0;
    while (i < stops.length - 2 && t > stops[i + 1].t) i++;
    const s0 = stops[i], s1 = stops[Math.min(i + 1, stops.length - 1)];
    const u = s1.t > s0.t ? clamp01((t - s0.t) / (s1.t - s0.t)) : 0;
    return [s0.c[0] + (s1.c[0] - s0.c[0]) * u, s0.c[1] + (s1.c[1] - s0.c[1]) * u, s0.c[2] + (s1.c[2] - s0.c[2]) * u, s0.a + (s1.a - s0.a) * u];
  };
  if ("radial" in p) {
    const { cx, cy, r } = p.radial;
    return (x, y) => at(Math.hypot(x - cx, y - cy) / r);
  }
  const { y0, y1 } = p.linear;
  return (_x, y) => at((y - y0) / (y1 - y0));
}

const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? clamp01(((px - ax) * dx + (py - ay) * dy) / l) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

function decodePhoto(photo: Uint8Array | null | undefined) {
  try {
    return photo && photo[0] === 0x89 ? decodePngPixels(photo) : null;
  } catch {
    return null; // photo illisible : on s'en passe
  }
}

/** Peint une scène dans un tampon RVB de la taille de la bande. */
export function rasterScene(shapes: Shape[], photo?: Uint8Array | null): Uint8Array {
  const px = new Uint8Array(STRIP_W * STRIP_H * 3);
  const put = (x: number, y: number, c: ArrayLike<number>, a: number) => {
    if (a <= 0) return;
    const o = (y * STRIP_W + x) * 3;
    for (let k = 0; k < 3; k++) px[o + k] = Math.round(px[o + k] * (1 - a) + c[k] * a);
  };
  const box = (x0: number, y0: number, x1: number, y1: number, f: (x: number, y: number) => void) => {
    const a = Math.max(0, Math.floor(x0)), b = Math.min(STRIP_W - 1, Math.ceil(x1));
    const c = Math.max(0, Math.floor(y0)), d = Math.min(STRIP_H - 1, Math.ceil(y1));
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) f(x, y);
  };
  const img = shapes.some((s) => s.k === "photo") ? decodePhoto(photo) : null;

  for (const s of shapes) {
    switch (s.k) {
      case "rect": {
        const pt = painter(s.paint);
        box(0, 0, STRIP_W, STRIP_H, (x, y) => {
          const c = pt(x + 0.5, y + 0.5);
          put(x, y, c, c[3]);
        });
        break;
      }
      case "photo": {
        if (!img) break;
        // Mise à l'échelle « cover » au plus proche voisin (la bannière est déjà au bon format).
        const sc = Math.max(STRIP_W / img.width, STRIP_H / img.height);
        const gray = img.channels <= 2, hasA = img.channels === 2 || img.channels === 4;
        box(0, 0, STRIP_W, STRIP_H, (x, y) => {
          const sx = Math.min(img.width - 1, Math.floor((x + (img.width * sc - STRIP_W) / 2) / sc));
          const sy = Math.min(img.height - 1, Math.floor((y + (img.height * sc - STRIP_H) / 2) / sc));
          const p = (sy * img.width + sx) * img.channels;
          const c = gray ? [img.px[p], img.px[p], img.px[p]] : [img.px[p], img.px[p + 1], img.px[p + 2]];
          put(x, y, c, s.opacity * (hasA ? img.px[p + img.channels - 1] / 255 : 1));
        });
        break;
      }
      case "disc": {
        const pt = painter(s.paint), soft = s.soft ?? 1, m = s.r + soft + 1;
        box(s.cx - m, s.cy - m, s.cx + m, s.cy + m, (x, y) => {
          const X = x + 0.5, Y = y + 0.5;
          const cov = clamp01((s.r - Math.hypot(X - s.cx, Y - s.cy)) / soft + 0.5);
          if (cov) {
            const c = pt(X, Y);
            put(x, y, c, c[3] * cov);
          }
        });
        break;
      }
      case "ring": {
        const c = rgbOf(s.c), a = s.a ?? 1, m = s.r + s.w + 1;
        box(s.cx - m, s.cy - m, s.cx + m, s.cy + m, (x, y) => {
          const X = x + 0.5 - s.cx, Y = y + 0.5 - s.cy;
          let cov = clamp01(s.w / 2 - Math.abs(Math.hypot(X, Y) - s.r) + 0.5);
          if (cov && s.dash) {
            const len = (Math.atan2(Y, X) + Math.PI) * s.r;
            if (len % (s.dash[0] + s.dash[1]) > s.dash[0]) cov = 0;
          }
          put(x, y, c, a * cov);
        });
        break;
      }
      case "poly": {
        const pt = painter(s.paint), P = s.pts;
        const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
        box(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1, (x, y) => {
          const X = x + 0.5, Y = y + 0.5;
          let inside = false, md = Infinity;
          for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
            const [xi, yi] = P[i], [xj, yj] = P[j];
            if (yi > Y !== yj > Y && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) inside = !inside;
            md = Math.min(md, segDist(X, Y, xi, yi, xj, yj));
          }
          const cov = clamp01(inside ? 0.5 + md : 0.5 - md);
          if (cov) {
            const c = pt(X, Y);
            put(x, y, c, c[3] * cov);
          }
        });
        break;
      }
      case "lines": {
        const c = rgbOf(s.c), a = s.a ?? 1, hw = s.w / 2;
        for (const pl of s.polys) {
          // Chaque ligne brisée est peinte d'un bloc (distance minimale à ses segments) : pas de surépaisseur aux jonctions.
          const xs = pl.map((p) => p[0]), ys = pl.map((p) => p[1]);
          box(Math.min(...xs) - hw - 1, Math.min(...ys) - hw - 1, Math.max(...xs) + hw + 1, Math.max(...ys) + hw + 1, (x, y) => {
            const X = x + 0.5, Y = y + 0.5;
            let md = Infinity;
            for (let i = 1; i < pl.length; i++) md = Math.min(md, segDist(X, Y, pl[i - 1][0], pl[i - 1][1], pl[i][0], pl[i][1]));
            put(x, y, c, a * clamp01(hw - md + 0.5));
          });
        }
        break;
      }
    }
  }
  return px;
}

export function stripPng(input: StripInput): Uint8Array {
  const shapes = stripScene({
    theme: input.theme ?? "classique",
    icon: input.icon ?? "check",
    type: input.type,
    required: input.required,
    balance: input.balance,
    backgroundColor: input.backgroundColor,
    foregroundColor: input.foregroundColor,
    labelColor: input.labelColor ?? input.foregroundColor,
    hasPhoto: !!input.photo,
  });
  return encodePng(STRIP_W, STRIP_H, rasterScene(shapes, input.photo));
}

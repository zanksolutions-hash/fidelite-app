import { zlibSync } from "fflate";
import { decodePngPixels } from "@shared/png.ts";
import QRCode from "qrcode";

// Affiche A5 à poser sur le comptoir, en PDF écrit à la main (pas de librairie, marche dans
// un Worker) : bandeau aux couleurs de la carte, logo, QR code vectoriel vers la page
// d'inscription, trois étapes et la récompense. Polices standard Helvetica (aucun fichier).

const W = 420; // A5 en points (148 × 210 mm)
const H = 595;
const M = 36; // marge

// ── Texte : encodage WinAnsi et largeur des caractères (Helvetica, millièmes d'em) ──

const REG =
  "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584";
const BOLD =
  "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584";
const widths = { F1: REG.split(" ").map(Number), F2: BOLD.split(" ").map(Number) };
type Font = keyof typeof widths;

const WIN_ANSI: Record<string, number> = { "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "œ": 0x9c, "Œ": 0x8c, " ": 0xa0 };

function charWidth(ch: string, font: Font) {
  const base = ch.normalize("NFD")[0]; // é → e
  const code = base.charCodeAt(0);
  if (code >= 32 && code <= 126) return widths[font][code - 32];
  if (ch === "’" || ch === "‘") return font === "F1" ? 222 : 278;
  return 556;
}

export const textWidth = (s: string, font: Font, size: number) => ([...s].reduce((w, ch) => w + charWidth(ch, font), 0) * size) / 1000;

/** Chaîne PDF littérale en WinAnsi : caractères hors Latin-1 remplacés par « ? ». */
function pdfString(s: string) {
  let out = "(";
  for (const ch of s) {
    const code = WIN_ANSI[ch] ?? (ch.charCodeAt(0) <= 0xff ? ch.charCodeAt(0) : 63);
    if (ch === "(" || ch === ")" || ch === "\\") out += `\\${ch}`;
    else if (code < 32 || code > 126) out += `\\${code.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(code);
  }
  return `${out})`;
}

/** Coupe un texte en lignes de largeur maximale `max` points. */
export function wrap(s: string, font: Font, size: number, max: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, font, size) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3)).join(" ");
};

// ── Images : JPEG tel quel, PNG 8 bits décodé (alpha → masque) ──

type PdfImage = { width: number; height: number; colors: 1 | 3; filter: "DCTDecode" | "FlateDecode"; data: Uint8Array; alpha?: Uint8Array };

function jpegInfo(b: Uint8Array): PdfImage | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker >= 0xc0 && marker <= 0xc2) {
      const comps = b[i + 9];
      if (comps !== 1 && comps !== 3) return null;
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8], colors: comps, filter: "DCTDecode", data: b };
    }
    i += 2 + len;
  }
  return null;
}

/** PNG décodé, préparé pour le PDF (couleurs et alpha séparés, recompressés). */
export function decodePng(b: Uint8Array): PdfImage | null {
  const img = decodePngPixels(b);
  if (!img) return null;
  const { width, height, channels, px } = img;
  const colors = channels <= 2 ? 1 : 3;
  const hasAlpha = channels === 2 || channels === 4;
  if (!hasAlpha) return { width, height, colors, filter: "FlateDecode", data: zlibSync(px) };
  const color = new Uint8Array(width * height * colors);
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p++) {
    for (let k = 0; k < colors; k++) color[p * colors + k] = px[p * channels + k];
    alpha[p] = px[p * channels + colors];
  }
  return { width, height, colors, filter: "FlateDecode", data: zlibSync(color), alpha: zlibSync(alpha) };
}

export function readImage(b: Uint8Array | null): PdfImage | null {
  if (!b) return null;
  try {
    if (b[0] === 0xff && b[1] === 0xd8) return jpegInfo(b);
    if (b[0] === 0x89 && b[1] === 0x50) return decodePng(b);
  } catch {
    // image illisible : l'affiche sort sans logo
  }
  return null;
}

// ── Affiche ──

export type PosterInput = {
  merchantName: string;
  programName: string;
  rewardLine: string; // ex. « 10 tampons : un café offert »
  url: string; // page d'inscription
  backgroundColor: string;
  foregroundColor: string;
  logo: Uint8Array | null;
};

export function posterPdf(p: PosterInput): Uint8Array {
  const ops: string[] = [];
  const text = (s: string, font: Font, size: number, x: number, y: number, color: string) =>
    ops.push(`BT /${font} ${size} Tf ${rgb(color)} rg ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfString(s)} Tj ET`);
  const centered = (s: string, font: Font, size: number, y: number, color: string) => text(s, font, size, (W - textWidth(s, font, size)) / 2, y, color);
  const ink = "#1a1a1a";
  const muted = "#555555";

  // Bandeau aux couleurs de la carte
  const bandH = 150;
  ops.push(`${rgb(p.backgroundColor)} rg 0 ${H - bandH} ${W} ${bandH} re f`);
  const logo = readImage(p.logo);
  let y = H - 34;
  if (logo) {
    const h = Math.min(56, (logo.height * (W - 2 * M)) / logo.width);
    const w = (logo.width * h) / logo.height;
    y -= h;
    ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((W - w) / 2).toFixed(2)} ${y.toFixed(2)} cm /Im1 Do Q`);
    y -= 26;
  } else {
    for (const line of wrap(p.merchantName, "F2", 24, W - 2 * M).slice(0, 2)) {
      y -= 26;
      centered(line, "F2", 24, y, p.foregroundColor);
    }
    y -= 26;
  }
  for (const line of wrap(p.programName, "F1", 14, W - 2 * M).slice(0, 2)) {
    centered(line, "F1", 14, Math.max(y, H - bandH + 14), p.foregroundColor);
    y -= 18;
  }

  // Titre
  y = H - bandH - 44;
  centered("Votre carte de fidélité", "F2", 22, y, ink);
  centered("dans votre téléphone", "F2", 22, y - 26, ink);

  // QR code vectoriel (modules noirs regroupés par lignes)
  const qr = QRCode.create(p.url, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const size = 180;
  const cell = size / (n + 8); // zone blanche de 4 modules autour
  const qx = (W - size) / 2;
  const qy = y - 26 - 22 - size;
  ops.push(`1 1 1 rg ${qx} ${qy} ${size} ${size} re f 0 0 0 rg`);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; ) {
      if (!qr.modules.get(r, c)) {
        c++;
        continue;
      }
      let e = c;
      while (e < n && qr.modules.get(r, e)) e++;
      const x = qx + (c + 4) * cell;
      const yy = qy + size - (r + 5) * cell;
      ops.push(`${x.toFixed(2)} ${yy.toFixed(2)} ${((e - c) * cell + 0.05).toFixed(2)} ${(cell + 0.05).toFixed(2)} re`);
      c = e;
    }
  }
  ops.push("f");

  // Étapes et récompense
  y = qy - 26;
  centered("Scannez le code avec l'appareil photo", "F2", 13, y, ink);
  y -= 24;
  const steps = ["1. Indiquez votre prénom", "2. Ajoutez la carte à Apple Wallet ou Google Wallet", "3. Montrez-la à chaque passage"];
  for (const s of steps) {
    centered(s, "F1", 11, y, muted);
    y -= 17;
  }
  y -= 6;
  for (const line of wrap(p.rewardLine, "F2", 13, W - 2 * M).slice(0, 2)) {
    centered(line, "F2", 13, y, ink);
    y -= 17;
  }

  // Pied de page
  centered("Aucune application à installer · " + p.url.replace(/^https?:\/\//, ""), "F1", 8, 24, muted);

  // ── Assemblage du fichier PDF ──
  const content = zlibSync(new TextEncoder().encode(ops.join("\n")));
  const objects: (string | Uint8Array)[][] = [];
  const add = (...parts: (string | Uint8Array)[]) => objects.push(parts) && objects.length;
  const font = (name: string) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
  const stream = (dict: string, data: Uint8Array) => add(`<< ${dict} /Length ${data.length} >>\nstream\n`, data, "\nendstream");

  const catalog = add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  const f1 = font("Helvetica");
  const f2 = font("Helvetica-Bold");
  const contentRef = stream("/Filter /FlateDecode", content);
  let xobj = "";
  if (logo) {
    const mask = logo.alpha ? stream(`/Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, logo.alpha) : 0;
    const img = stream(
      `/Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /${logo.colors === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /${logo.filter}${mask ? ` /SMask ${mask} 0 R` : ""}`,
      logo.data,
    );
    xobj = ` /XObject << /Im1 ${img} 0 R >>`;
  }
  const page = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xobj} >> /Contents ${contentRef} 0 R >>`);
  objects[1] = [`<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`];

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [enc.encode("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")];
  let offset = chunks[0].length;
  const xref: number[] = [];
  objects.forEach((parts, i) => {
    xref.push(offset);
    for (const part of [`${i + 1} 0 obj\n`, ...parts, "\nendobj\n"]) {
      const bytes = typeof part === "string" ? enc.encode(part) : part;
      chunks.push(bytes);
      offset += bytes.length;
    }
  });
  const trailer = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${xref.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${offset}\n%%EOF\n`;
  chunks.push(enc.encode(trailer));
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
}

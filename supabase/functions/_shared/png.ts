import { unzlibSync, zlibSync } from "fflate";

// Petit encodeur et décodeur PNG sans dépendance (marche dans un Worker) : icône de secours,
// bande de tampons des cartes, logo de l'affiche PDF.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

const rgbOf = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function solidPng(size: number, hex: string): Uint8Array {
  const c = rgbOf(hex);
  return pixelPng(size, () => c);
}

/** PNG carré RVB dont chaque pixel est donné par `pixel(x, y)`. */
export function pixelPng(size: number, pixel: (x: number, y: number) => [number, number, number]): Uint8Array {
  const rgb = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgb.set(pixel(x, y), (y * size + x) * 3);
  return encodePng(size, size, rgb);
}

/** Encode des pixels RVB (3 octets par pixel, ligne par ligne) en PNG. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8 bits, RVB
  const stride = width * 3;
  const raw = new Uint8Array(height * (1 + stride));
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * stride, (y + 1) * stride), y * (1 + stride) + 1);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlibSync(raw)), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * Décode un PNG 8 bits non entrelacé (gris, RVB, avec ou sans alpha) en pixels bruts.
 * null pour les autres formats (palette, 16 bits, entrelacé).
 */
export function decodePngPixels(b: Uint8Array): { width: number; height: number; channels: number; px: Uint8Array } | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let width = 0, height = 0, type = -1;
  const idat: Uint8Array[] = [];
  for (let i = 8; i + 8 <= b.length; ) {
    const len = view.getUint32(i);
    const name = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const data = b.subarray(i + 8, i + 8 + len);
    if (name === "IHDR") {
      width = view.getUint32(i + 8);
      height = view.getUint32(i + 12);
      type = data[9];
      if (data[8] !== 8 || data[12] !== 0 || ![0, 2, 4, 6].includes(type)) return null;
    } else if (name === "IDAT") idat.push(data);
    else if (name === "IEND") break;
    i += 12 + len;
  }
  if (!width || !idat.length) return null;
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[type as 0 | 2 | 4 | 6];
  const all = new Uint8Array(idat.reduce((s, d) => s + d.length, 0));
  let o = 0;
  for (const d of idat) (all.set(d, o), (o += d.length));
  const raw = unzlibSync(all);
  const stride = width * channels;
  const px = new Uint8Array(stride * height);
  // Annule les filtres PNG ligne par ligne (None, Sub, Up, Average, Paeth).
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[dst + x - channels] : 0;
      const up = y ? px[dst - stride + x] : 0;
      const c = y && x >= channels ? px[dst - stride + x - channels] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const p = a + up - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      px[dst + x] = v & 255;
    }
  }
  return { width, height, channels, px };
}

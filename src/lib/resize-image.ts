// Redimensionnement dans le navigateur avant l'envoi : le serveur (Worker) ne traite pas d'images.
// Tailles @3x d'Apple : logo 160×50 pt, bannière 375×123 pt ; logo carré Google 660×660.

export const IMAGE_SPECS = {
  logo: { w: 480, h: 150, fit: "contain", type: "image/png" },
  icon: { w: 660, h: 660, fit: "contain", type: "image/png" },
  // PNG partout : Apple n'accepte que ce format dans un pass.
  strip: { w: 1125, h: 369, fit: "cover", type: "image/png" },
} as const;

export type ImageKindClient = keyof typeof IMAGE_SPECS;

export async function resizeImage(file: File, kind: ImageKindClient): Promise<Blob> {
  const spec = IMAGE_SPECS[kind];
  const bmp = await createImageBitmap(file);
  let w: number, h: number, sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (spec.fit === "contain") {
    // Le logo garde ses proportions dans la boîte, sans fond ajouté.
    const r = Math.min(spec.w / bmp.width, spec.h / bmp.height, 1);
    w = Math.round(bmp.width * r);
    h = Math.round(bmp.height * r);
  } else {
    // La bannière est recadrée au centre pour remplir exactement le format.
    w = spec.w;
    h = spec.h;
    const r = Math.max(spec.w / bmp.width, spec.h / bmp.height);
    sw = spec.w / r;
    sh = spec.h / r;
    sx = (bmp.width - sw) / 2;
    sy = (bmp.height - sh) / 2;
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  bmp.close();
  return new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("Conversion impossible"))), spec.type, 0.85));
}

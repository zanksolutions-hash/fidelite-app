import { describe, expect, it } from "vitest";
import { ICON_IDS, iconPolylines, PRESETS, stripScene, THEME_IDS, THEMES } from "@shared/card-themes.ts";
import { decodePngPixels, encodePng } from "@shared/png.ts";
import { STRIP_H, STRIP_W, stampLayout } from "@shared/stamp-layout.ts";
import { stripPng } from "@shared/stamp-strip.ts";

const at = (png: Uint8Array, x: number, y: number) => {
  const img = decodePngPixels(png)!;
  const o = (Math.round(y) * img.width + Math.round(x)) * img.channels;
  return [...img.px.subarray(o, o + 3)];
};

describe("bande de la carte", () => {
  it("place 10 tampons sur 2 rangées, dans la bande", () => {
    const { d, slots } = stampLayout(10);
    expect(slots).toHaveLength(10);
    expect(new Set(slots.map((s) => s.cy)).size).toBe(2);
    for (const s of slots) {
      expect(s.cx - d / 2).toBeGreaterThan(0);
      expect(s.cx + d / 2).toBeLessThan(STRIP_W);
      expect(s.cy + d / 2).toBeLessThan(STRIP_H);
    }
    expect(stampLayout(30).slots).toHaveLength(30);
  });

  it("remplit les tampons obtenus et laisse les autres vides", () => {
    const png = stripPng({ type: "STAMPS", required: 10, balance: 4, backgroundColor: "#000000", foregroundColor: "#ffffff" });
    const img = decodePngPixels(png)!;
    expect([img.width, img.height]).toEqual([STRIP_W, STRIP_H]);
    const { d, slots } = stampLayout(10);
    // Bord intérieur d'une pastille (hors coche) : blanc si obtenue, noir sinon.
    expect(at(png, slots[3].cx, slots[3].cy - d * 0.4)).toEqual([255, 255, 255]);
    expect(at(png, slots[4].cx, slots[4].cy - d * 0.4)).toEqual([0, 0, 0]);
  });

  it("fond la bannière du commerçant dans la couleur de la carte", () => {
    const photo = encodePng(4, 4, new Uint8Array(48).fill(255));
    const png = stripPng({ type: "POINTS", required: 100, balance: 0, backgroundColor: "#000000", foregroundColor: "#ffffff", photo });
    expect(at(png, 5, 5)).toEqual([89, 89, 89]); // 35 % de blanc sur noir
  });
});

describe("thèmes de carte", () => {
  it("dessine chaque thème, avec une différence nette entre tampon obtenu et vide", () => {
    for (const theme of THEME_IDS) {
      const t0 = performance.now();
      const png = stripPng({ type: "STAMPS", required: 10, balance: 3, ...THEMES[theme].colors, theme, icon: "cafe" });
      expect(performance.now() - t0).toBeLessThan(1500); // dessiné à la volée dans le Worker
      const img = decodePngPixels(png)!;
      expect([img.width, img.height]).toEqual([STRIP_W, STRIP_H]);
      const full = stripPng({ type: "STAMPS", required: 10, balance: 10, ...THEMES[theme].colors, theme, icon: "cafe" });
      expect(Buffer.from(full).equals(Buffer.from(png))).toBe(false);
      expect(decodePngPixels(stripPng({ type: "POINTS", required: 100, balance: 40, ...THEMES[theme].colors, theme }))!.width).toBe(STRIP_W);
    }
  });

  it("garde 30 tampons dans la bande, quel que soit le thème", () => {
    for (const theme of THEME_IDS) {
      for (const s of stripScene({ theme, icon: "check", type: "STAMPS", required: 30, balance: 12, ...THEMES[theme].colors, hasPhoto: false })) {
        if (s.k === "disc" || s.k === "ring") {
          expect(s.cx - s.r).toBeGreaterThan(-1);
          expect(s.cx + s.r).toBeLessThan(STRIP_W + 1);
          expect(s.cy + s.r).toBeLessThan(STRIP_H + 8); // ombre portée comprise
        }
      }
    }
  });

  it("chaque icône se découpe en traits, chaque métier pointe un thème et une icône connus", () => {
    for (const id of ICON_IDS) {
      const polys = iconPolylines(id);
      expect(polys.length).toBeGreaterThan(0);
      for (const pl of polys) for (const [x, y] of pl) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(50);
    }
    for (const p of PRESETS) {
      expect(THEME_IDS).toContain(p.theme);
      expect(ICON_IDS).toContain(p.icon);
    }
  });

  it("le thème Photo pose la bannière en entier, le Classique en filigrane", () => {
    const photo = encodePng(4, 4, new Uint8Array(48).fill(255));
    const top = (theme: "photo" | "classique") =>
      at(stripPng({ type: "STAMPS", required: 10, balance: 0, backgroundColor: "#000000", foregroundColor: "#ffffff", labelColor: "#ffffff", theme, photo }), 2, 2);
    expect(top("photo")).toEqual([255, 255, 255]);
    expect(top("classique")).toEqual([89, 89, 89]);
  });
});

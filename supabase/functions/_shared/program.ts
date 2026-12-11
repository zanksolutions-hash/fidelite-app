import { z } from "zod";
import { HEX_RE } from "./colors.ts";
import { ICON_IDS, THEME_IDS } from "./card-themes.ts";

// Programme de fidélité et design de la carte.
// Les limites de longueur suivent ce qui reste lisible sur un pass Apple et une carte Google.

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus`)
    .transform((v) => v || null)
    .nullable()
    .optional();

const color = z.string().regex(HEX_RE, "Couleur au format #rrggbb");

export const programInput = z
  .object({
    type: z.enum(["STAMPS", "POINTS"]),
    name: z.string().trim().min(2, "Nom trop court").max(40, "40 caractères au plus"),
    rewardText: z.string().trim().min(2, "Texte trop court").max(60, "60 caractères au plus"),
    stampsRequired: z.coerce.number().int().min(2, "2 au moins").max(30, "30 au plus"),
    pointsPerEuro: z.coerce.number().int().min(1, "1 au moins").max(100, "100 au plus"),
    pointsRequired: z.coerce.number().int().min(10, "10 au moins").max(100000, "100 000 au plus"),
    backgroundColor: color,
    foregroundColor: color,
    labelColor: color,
    theme: z.enum(THEME_IDS).default("classique"),
    stampIcon: z.enum(ICON_IDS).default("check"),
    openingHours: optText(500),
    phone: optText(30),
    website: optText(200).refine((v) => !v || /^https?:\/\/\S+\.\S+$/i.test(v), "Adresse complète, avec https://"),
    terms: optText(1500),
    newsDailyLimit: z.coerce.number().int().min(0).max(2).default(1),
  });

export type ProgramInput = z.infer<typeof programInput>;

/** Valeurs proposées tant que le commerçant n'a rien enregistré. */
export function defaultProgram(merchantName: string): ProgramInput {
  return {
    type: "STAMPS",
    name: `Carte ${merchantName}`.slice(0, 40),
    rewardText: "1 produit offert",
    stampsRequired: 10,
    pointsPerEuro: 1,
    pointsRequired: 100,
    backgroundColor: "#1a1a1a",
    foregroundColor: "#ffffff",
    labelColor: "#e8590c",
    theme: "classique",
    stampIcon: "check",
    openingHours: null,
    phone: null,
    website: null,
    terms: null,
    newsDailyLimit: 1,
  };
}

/** Seuil de récompense selon le type de programme. */
export const rewardThreshold = (p: { type: "STAMPS" | "POINTS"; stampsRequired: number; pointsRequired: number }) =>
  p.type === "STAMPS" ? p.stampsRequired : p.pointsRequired;

export type ImageKind = "logo" | "icon" | "strip";
export const IMAGE_FIELD = { logo: "logo_path", icon: "icon_path", strip: "strip_path" } as const;

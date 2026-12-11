import { z } from "zod";
import { SLUG_RE, slugify } from "./slug.ts";

// Formulaires validés à la fois dans le navigateur et dans les Edge Functions.

export const merchantInput = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .transform((s) => slugify(s))
    .refine((s) => SLUG_RE.test(s), "Adresse invalide (lettres, chiffres et tirets)"),
  email: z.string().trim().toLowerCase().email("E-mail du commerce invalide"),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  ownerName: z.string().trim().min(2, "Nom du responsable trop court").max(80),
  ownerEmail: z.string().trim().toLowerCase().email("E-mail de connexion invalide"),
});
export type MerchantInput = z.infer<typeof merchantInput>;

export const MAX_STAFF = 20;
export const staffInput = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(60),
  email: z.string().trim().toLowerCase().email("E-mail invalide").max(200),
});

/** Premier message d'erreur d'une validation zod. */
export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Formulaire invalide";

export function credentialsEmail(p: { appName: string; appUrl: string; merchantName: string; name: string; email: string; tempPassword: string }) {
  const texte = [
    `Bonjour ${p.name},`,
    ``,
    `Votre espace ${p.appName} pour « ${p.merchantName} » est prêt.`,
    ``,
    `Adresse de connexion : ${p.appUrl}/connexion/`,
    `E-mail : ${p.email}`,
    `Mot de passe provisoire : ${p.tempPassword}`,
    ``,
    `Vous devrez choisir votre propre mot de passe à la première connexion.`,
    ``,
    `Zank Solutions`,
  ].join("\n");
  return { a: p.email, sujet: `Vos accès ${p.appName}`, texte };
}

// Points de vente. Apple n'utilise que 10 positions par pass : on s'y limite.
export const MAX_LOCATIONS = 10;

const coord = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : Number(String(v).replace(",", "."))), z.number().min(min).max(max).nullable());

export const locationInput = z
  .object({
    name: z.string().trim().min(2, "Nom trop court").max(60),
    address: z.string().trim().min(5, "Adresse trop courte").max(200),
    latitude: coord(-90, 90),
    longitude: coord(-180, 180),
    relevantText: z
      .string()
      .trim()
      .max(80, "80 caractères au plus")
      .transform((v) => v || null)
      .nullable()
      .optional(),
  })
  .refine((v) => (v.latitude == null) === (v.longitude == null), { message: "Latitude et longitude vont ensemble", path: ["latitude"] });

export type LocationInput = z.infer<typeof locationInput>;


export const NEWS_MAX = 200;

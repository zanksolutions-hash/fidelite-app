// Types métier partagés par les pages et les Edge Functions, avec la conversion depuis
// les lignes de la base (snake_case). Les noms suivent l'ancien code (camelCase).

export type ProgramType = "STAMPS" | "POINTS";

export type Merchant = { id: string; name: string; slug: string; email: string; phone: string | null; status: "active" | "suspended"; createdAt: Date };
export type Location = { id: string; merchantId: string; name: string; address: string; latitude: number | null; longitude: number | null; relevantText: string | null };
export type LoyaltyProgram = {
  merchantId: string;
  type: ProgramType;
  name: string;
  rewardText: string;
  stampsRequired: number;
  pointsPerEuro: number;
  pointsRequired: number;
  logoKey: string | null;
  iconKey: string | null;
  stripKey: string | null;
  backgroundColor: string;
  foregroundColor: string;
  labelColor: string;
  theme: string;
  stampIcon: string;
  openingHours: string | null;
  phone: string | null;
  website: string | null;
  terms: string | null;
  newsDailyLimit: number;
  updatedAt: Date;
};
export type Customer = { id: string; firstName: string; email: string | null };
export type Card = {
  id: string;
  merchantId: string;
  customerId: string;
  serial: string;
  appleAuthToken: string;
  balance: number;
  platform: "none" | "apple" | "google";
  googleObjectId: string | null;
  updatedAt: Date;
};
export type NewsMessage = { id: string; body: string; sentAt: Date };

export type FullCard = Card & { customer: Customer; merchant: Merchant & { program: LoyaltyProgram | null; locations: Location[]; news?: NewsMessage[] } };

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const date = (v: unknown) => new Date(v as string);

export const merchantFromRow = (r: Row): Merchant => ({ id: r.id, name: r.name, slug: r.slug, email: r.email, phone: r.phone ?? null, status: r.status, createdAt: date(r.created_at) });
export const locationFromRow = (r: Row): Location => ({
  id: r.id,
  merchantId: r.merchant_id,
  name: r.name,
  address: r.address,
  latitude: r.latitude ?? null,
  longitude: r.longitude ?? null,
  relevantText: r.relevant_text ?? null,
});
export const programFromRow = (r: Row): LoyaltyProgram => ({
  merchantId: r.merchant_id,
  type: r.type === "points" ? "POINTS" : "STAMPS",
  name: r.name,
  rewardText: r.reward_text,
  stampsRequired: r.stamps_required,
  pointsPerEuro: r.points_per_euro,
  pointsRequired: r.points_required,
  logoKey: r.logo_path ?? null,
  iconKey: r.icon_path ?? null,
  stripKey: r.strip_path ?? null,
  backgroundColor: r.background_color,
  foregroundColor: r.foreground_color,
  labelColor: r.label_color,
  theme: r.theme,
  stampIcon: r.stamp_icon,
  openingHours: r.opening_hours ?? null,
  phone: r.phone ?? null,
  website: r.website ?? null,
  terms: r.terms ?? null,
  newsDailyLimit: r.news_daily_limit,
  updatedAt: date(r.updated_at),
});
/** Champs modifiables du programme, au format de la table programs. */
type ProgramFields = Omit<LoyaltyProgram, "merchantId" | "logoKey" | "iconKey" | "stripKey" | "updatedAt" | "openingHours" | "phone" | "website" | "terms"> & {
  openingHours?: string | null;
  phone?: string | null;
  website?: string | null;
  terms?: string | null;
};
export const programToRow = (p: ProgramFields) => ({
  type: p.type === "POINTS" ? "points" : "stamps",
  name: p.name,
  reward_text: p.rewardText,
  stamps_required: p.stampsRequired,
  points_per_euro: p.pointsPerEuro,
  points_required: p.pointsRequired,
  background_color: p.backgroundColor,
  foreground_color: p.foregroundColor,
  label_color: p.labelColor,
  theme: p.theme,
  stamp_icon: p.stampIcon,
  opening_hours: p.openingHours || null,
  phone: p.phone || null,
  website: p.website || null,
  terms: p.terms || null,
  news_daily_limit: p.newsDailyLimit,
});
export const customerFromRow = (r: Row): Customer => ({ id: r.id, firstName: r.first_name, email: r.email ?? null });
export const cardFromRow = (r: Row): Card => ({
  id: r.id,
  merchantId: r.merchant_id,
  customerId: r.customer_id,
  serial: r.serial,
  appleAuthToken: r.apple_auth_token,
  balance: r.balance,
  platform: r.platform,
  googleObjectId: r.google_object_id ?? null,
  updatedAt: date(r.updated_at),
});
export const newsFromRow = (r: Row): NewsMessage => ({ id: r.id, body: r.body, sentAt: date(r.sent_at) });

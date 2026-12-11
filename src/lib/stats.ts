// Statistiques du tableau de bord : la base renvoie les passages par jour (heure de Bruxelles),
// on remplit ici les 30 derniers jours et les 12 dernières semaines.

export const INACTIVE_DAYS = 30;
const TZ = "Europe/Brussels";

const brusselsDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: TZ });
function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mondayOf(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export type Bucket = { day: string; count: number };
export type Stats = { customers: number; apple: number; google: number; inactive: number; rewards: number; rewards30: number; visits30: number; locations: number; days: Bucket[]; weeks: Bucket[] };

export function buildStats(raw: Omit<Stats, "days" | "weeks"> & { days: Record<string, number> }, now = new Date()): Stats {
  const today = brusselsDay(now);
  const firstDay = addDays(today, -29);
  const firstWeek = addDays(mondayOf(today), -7 * 11);
  const count = (day: string) => raw.days[day] ?? 0;
  return {
    ...raw,
    days: Array.from({ length: 30 }, (_, i) => {
      const day = addDays(firstDay, i);
      return { day, count: count(day) };
    }),
    weeks: Array.from({ length: 12 }, (_, i) => {
      const monday = addDays(firstWeek, i * 7);
      let n = 0;
      for (let d = 0; d < 7; d++) n += count(addDays(monday, d));
      return { day: monday, count: n };
    }),
  };
}

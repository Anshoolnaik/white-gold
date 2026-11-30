// All "now" / "today" logic is done in Toronto time.
// The Vercel server runs in UTC and the developer's laptop may be in another
// country, so we never trust the machine's local clock.

export const TORONTO_TZ = "America/Toronto";

/** Current Toronto wall-clock time as "YYYY-MM-DDTHH:mm" (same format Open-Meteo uses). */
export function torontoNow(instant: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Today's date in Toronto as "YYYY-MM-DD". */
export function torontoToday(instant: Date = new Date()): string {
  return torontoNow(instant).slice(0, 10);
}

/**
 * "2026-12-01" -> "Tue, Dec 1".
 * We parse the date as UTC and format it as UTC on purpose: `new Date("2026-12-01")`
 * is midnight UTC, which is still Nov 30 in Toronto, so formatting it in local
 * time would show the wrong day.
 */
export function formatDateLabel(isoDate: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

/** "Today", "Tomorrow" or "Tue, Dec 1". */
export function friendlyDay(isoDate: string, today: string): string {
  if (isoDate === today) return "Today";
  const tomorrow = addDays(today, 1);
  if (isoDate === tomorrow) return "Tomorrow";
  return formatDateLabel(isoDate);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "2026-12-01T16:43" -> "4:43 PM" (the string is already Toronto local time). */
export function formatClock(localDateTime: string): string {
  const [h, m] = localDateTime.slice(11, 16).split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
}

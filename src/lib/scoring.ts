// Showing recommendation logic.
// Pure functions only (no network, no database) so it is easy to test and explain.
//
// Rules (every slot starts at 100 points, then loses points):
//   Rain/snow chance   -0.5 per % chance (max -50)  biggest factor: no visitors, muddy floors
//   Heavy precip       -10 if >= 2 mm in the slot
//   Snow               -20 if any snow falls        slippery walkways, people stay home
//   Freezing rain      -40                          icy steps: a safety risk for visitors
//   Thunderstorm       -20
//   Feels-like temp    -25 below -10°C, -15 below 0°C, -5 below 5°C, -15 above 30°C
//   Wind gusts         -20 at 50+ km/h, -10 at 35+ km/h
//   Darkness           -15 if the slot ends after sunset (bad photos, kerb appeal)
//
// Score 70-100 = Good, 40-69 = OK, 0-39 = Poor.

import { describeWeather, isFreezingPrecip, isThunderstorm } from "./weather-codes";
import { formatClock } from "./time";

export type Num = number | null;

/** The subset of the Open-Meteo response we use. */
export interface ForecastData {
  hourly: {
    time: string[];
    temperature_2m: Num[];
    apparent_temperature: Num[];
    precipitation_probability: Num[];
    precipitation: Num[];
    snowfall: Num[];
    wind_speed_10m: Num[];
    wind_gusts_10m: Num[];
    weather_code: Num[];
  };
  daily: {
    time: string[];
    sunrise: string[];
    sunset: string[];
    weather_code: Num[];
    temperature_2m_max: Num[];
    temperature_2m_min: Num[];
    precipitation_probability_max: Num[];
    precipitation_sum: Num[];
    snowfall_sum: Num[];
    wind_gusts_10m_max: Num[];
  };
}

export const SLOTS = [
  { id: "10-12", startHour: 10, endHour: 12, label: "10 AM – 12 PM" },
  { id: "12-14", startHour: 12, endHour: 14, label: "12 – 2 PM" },
  { id: "14-16", startHour: 14, endHour: 16, label: "2 – 4 PM" },
  { id: "16-18", startHour: 16, endHour: 18, label: "4 – 6 PM" },
] as const;

export type SlotId = (typeof SLOTS)[number]["id"];
export const SLOT_IDS = SLOTS.map((s) => s.id) as [SlotId, ...SlotId[]];

export type Rating = "good" | "ok" | "poor";

export interface SlotConditions {
  precipChance: number; // max % chance during the slot
  precipMm: number; // total mm
  snowCm: number; // total cm
  temp: number; // average °C
  feelsLike: number; // average °C
  gustKmh: number; // max km/h
  weatherCode: number; // worst code in the slot
  endsAfterSunset: boolean;
  sunset: string | null; // "YYYY-MM-DDTHH:mm"
}

export interface ScoredSlot {
  date: string; // "YYYY-MM-DD"
  slotId: SlotId;
  slotLabel: string;
  score: number;
  rating: Rating;
  reason: string;
  conditions: SlotConditions;
}

const pad = (n: number) => String(n).padStart(2, "0");
const round = (n: number) => Math.round(n);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const avg = (xs: number[]) => sum(xs) / xs.length;

/** Combine the hourly rows inside one slot into one set of conditions. */
export function slotConditions(
  data: ForecastData,
  date: string,
  slot: (typeof SLOTS)[number],
): SlotConditions | null {
  const h = data.hourly;
  const rows: number[] = [];
  for (let hour = slot.startHour; hour < slot.endHour; hour++) {
    const i = h.time.indexOf(`${date}T${pad(hour)}:00`);
    // Skip hours that are missing or have no temperature/precip data.
    if (i !== -1 && h.temperature_2m[i] != null && h.precipitation_probability[i] != null) {
      rows.push(i);
    }
  }
  if (rows.length === 0) return null;

  const pick = (arr: Num[]) => rows.map((i) => arr[i] ?? 0);
  const dayIndex = data.daily.time.indexOf(date);
  const sunset = dayIndex !== -1 ? data.daily.sunset[dayIndex] : null;
  const slotEnd = `${date}T${pad(slot.endHour)}:00`;

  return {
    precipChance: Math.max(...pick(h.precipitation_probability)),
    precipMm: sum(pick(h.precipitation)),
    snowCm: sum(pick(h.snowfall)),
    temp: avg(pick(h.temperature_2m)),
    feelsLike: avg(pick(h.apparent_temperature)),
    gustKmh: Math.max(...pick(h.wind_gusts_10m)),
    weatherCode: Math.max(...pick(h.weather_code)), // higher WMO code = worse weather
    endsAfterSunset: sunset != null && sunset < slotEnd,
    sunset,
  };
}

export function scoreConditions(c: SlotConditions): number {
  let score = 100;

  score -= Math.min(50, c.precipChance * 0.5);
  if (c.precipMm >= 2) score -= 10;
  if (c.snowCm > 0) score -= 20;
  if (isFreezingPrecip(c.weatherCode)) score -= 40;
  if (isThunderstorm(c.weatherCode)) score -= 20;

  if (c.feelsLike < -10) score -= 25;
  else if (c.feelsLike < 0) score -= 15;
  else if (c.feelsLike < 5) score -= 5;
  else if (c.feelsLike > 30) score -= 15;

  if (c.gustKmh >= 50) score -= 20;
  else if (c.gustKmh >= 35) score -= 10;

  if (c.endsAfterSunset) score -= 15;

  return Math.max(0, Math.min(100, round(score)));
}

export function ratingFor(score: number): Rating {
  if (score >= 70) return "good";
  if (score >= 40) return "ok";
  return "poor";
}

/** Short plain-English reason, e.g. "Dry, 8°C, light wind". */
export function describeConditions(c: SlotConditions): string {
  const parts: string[] = [];

  const isSnow = c.snowCm > 0 || (c.precipChance >= 30 && c.temp <= 0);
  const kind = isSnow ? "snow" : "rain";
  if (isFreezingPrecip(c.weatherCode)) parts.push("Freezing rain, icy steps likely");
  else if (isThunderstorm(c.weatherCode)) parts.push("Thunderstorms possible");
  else if (c.precipChance < 20) parts.push("Dry");
  else if (c.precipChance >= 70) parts.push(isSnow ? "Snow likely" : "Rain likely");
  else parts.push(`${round(c.precipChance)}% chance of ${kind}`);

  let temp = `${round(c.temp)}°C`;
  if (Math.abs(c.feelsLike - c.temp) >= 3) temp += ` (feels ${round(c.feelsLike)}°C)`;
  parts.push(temp);

  if (c.gustKmh >= 50) parts.push(`strong gusts up to ${round(c.gustKmh)} km/h`);
  else if (c.gustKmh >= 35) parts.push("gusty");
  else if (c.gustKmh >= 20) parts.push("breezy");
  else parts.push("light wind");

  if (c.endsAfterSunset && c.sunset) parts.push(`dark after ${formatClock(c.sunset)}`);

  return parts.join(", ");
}

export function scoreSlot(data: ForecastData, date: string, slotId: SlotId): ScoredSlot | null {
  const slot = SLOTS.find((s) => s.id === slotId);
  if (!slot) return null;
  const conditions = slotConditions(data, date, slot);
  if (!conditions) return null;
  const score = scoreConditions(conditions);
  return {
    date,
    slotId,
    slotLabel: slot.label,
    score,
    rating: ratingFor(score),
    reason: describeConditions(conditions),
    conditions,
  };
}

/**
 * Every upcoming slot in the forecast, best first.
 * `now` is Toronto local time ("YYYY-MM-DDTHH:mm"); slots that have already
 * started are left out because you can't book them any more.
 */
export function rankSlots(data: ForecastData, now: string): ScoredSlot[] {
  const result: ScoredSlot[] = [];
  for (const date of data.daily.time) {
    for (const slot of SLOTS) {
      if (`${date}T${pad(slot.startHour)}:00` <= now) continue;
      const scored = scoreSlot(data, date, slot.id);
      if (scored) result.push(scored);
    }
  }
  // Best score first; ties go to the earlier slot.
  return result.sort(
    (a, b) => b.score - a.score || (a.date + a.slotId).localeCompare(b.date + b.slotId),
  );
}

export interface DaySummary {
  date: string;
  label: string;
  code: number | null; // WMO weather code (UI draws the icon)
  high: number | null;
  low: number | null;
  precipChance: number | null;
  precipMm: number | null;
  snowCm: number | null;
  maxGust: number | null;
  sunset: string;
}

/** One row per day for the week-ahead view. */
export function summarizeDays(data: ForecastData): DaySummary[] {
  const d = data.daily;
  return d.time.map((date, i) => {
    const w = describeWeather(d.weather_code[i]);
    return {
      date,
      label: w.label,
      code: d.weather_code[i],
      high: d.temperature_2m_max[i],
      low: d.temperature_2m_min[i],
      precipChance: d.precipitation_probability_max[i],
      precipMm: d.precipitation_sum[i],
      snowCm: d.snowfall_sum[i],
      maxGust: d.wind_gusts_10m_max[i],
      sunset: d.sunset[i],
    };
  });
}

/**
 * A saved showing "turned bad" when it was Good or OK at booking time
 * and the current forecast now rates it Poor.
 */
export function hasTurnedBad(bookedRating: Rating | null, currentRating: Rating | null): boolean {
  if (!bookedRating || !currentRating) return false;
  return bookedRating !== "poor" && currentRating === "poor";
}

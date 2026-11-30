// Weather data: Open-Meteo -> Supabase cache -> our API.
//
// Caching rule: each city is fetched from Open-Meteo at most once per hour.
// Every visitor in that hour is served from the Supabase copy, so with 6 cities
// the app calls Open-Meteo at most 6 x 24 = 144 times a day, no matter how many
// realtors use it.
//
// If Open-Meteo is slow or down we fall back to the last cached copy (even if it
// is older than an hour) and mark it as "stale" so the UI can say so.
import "server-only";
import { z } from "zod";
import type { City } from "./cities";
import { supabase } from "./supabase";
import type { ForecastData } from "./scoring";
import { TORONTO_TZ } from "./time";

export const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const FETCH_TIMEOUT_MS = 8000;

const HOURLY = [
  "temperature_2m",
  "apparent_temperature",
  "precipitation_probability",
  "precipitation",
  "snowfall",
  "wind_speed_10m",
  "wind_gusts_10m",
  "weather_code",
] as const;

const DAILY = [
  "sunrise",
  "sunset",
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "precipitation_probability_max",
  "precipitation_sum",
  "snowfall_sum",
  "wind_gusts_10m_max",
] as const;

// Validate the response shape so a surprise from the API can't crash the scoring code.
const nums = z.array(z.number().nullable());
const strs = z.array(z.string());
const forecastSchema = z.object({
  hourly: z.object({
    time: strs,
    temperature_2m: nums,
    apparent_temperature: nums,
    precipitation_probability: nums,
    precipitation: nums,
    snowfall: nums,
    wind_speed_10m: nums,
    wind_gusts_10m: nums,
    weather_code: nums,
  }),
  daily: z.object({
    time: strs,
    sunrise: strs,
    sunset: strs,
    weather_code: nums,
    temperature_2m_max: nums,
    temperature_2m_min: nums,
    precipitation_probability_max: nums,
    precipitation_sum: nums,
    snowfall_sum: nums,
    wind_gusts_10m_max: nums,
  }),
});

export interface ForecastResult {
  data: ForecastData;
  fetchedAt: string; // ISO timestamp of the Open-Meteo fetch
  stale: boolean; // true = Open-Meteo failed and this is an older cached copy
}

export class WeatherUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("Weather data is unavailable", { cause });
    this.name = "WeatherUnavailableError";
  }
}

export async function fetchFromOpenMeteo(city: City): Promise<ForecastData> {
  const params = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    hourly: HOURLY.join(","),
    daily: DAILY.join(","),
    timezone: TORONTO_TZ, // times come back in Toronto local time, not UTC
    forecast_days: "7",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Open-Meteo responded with ${res.status}`);
  return forecastSchema.parse(await res.json());
}

async function readCache(cityId: string) {
  try {
    const { data, error } = await supabase()
      .from("weather_cache")
      .select("data, fetched_at")
      .eq("city", cityId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const parsed = forecastSchema.safeParse(data.data);
    if (!parsed.success) return null;
    return { data: parsed.data as ForecastData, fetchedAt: data.fetched_at as string };
  } catch (err) {
    // A cache problem should never stop us from showing the weather.
    console.error("Weather cache read failed:", err);
    return null;
  }
}

async function writeCache(cityId: string, data: ForecastData, fetchedAt: string) {
  // Never throws: failing to save the cache must not hide fresh weather from the user.
  try {
    const { error } = await supabase()
      .from("weather_cache")
      .upsert({ city: cityId, data, fetched_at: fetchedAt });
    if (error) throw error;
  } catch (err) {
    console.error("Weather cache write failed:", err);
  }
}

export async function getForecast(city: City, nowMs: number = Date.now()): Promise<ForecastResult> {
  const cached = await readCache(city.id);
  if (cached && nowMs - new Date(cached.fetchedAt).getTime() < CACHE_TTL_MS) {
    return { ...cached, stale: false };
  }

  try {
    const data = await fetchFromOpenMeteo(city);
    const fetchedAt = new Date(nowMs).toISOString();
    await writeCache(city.id, data, fetchedAt);
    return { data, fetchedAt, stale: false };
  } catch (err) {
    console.error(`Open-Meteo fetch failed for ${city.id}:`, err);
    if (cached) return { ...cached, stale: true };
    throw new WeatherUnavailableError(err);
  }
}

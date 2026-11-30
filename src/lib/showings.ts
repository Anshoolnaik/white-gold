// Saved showings: validation, saving (with a forecast snapshot) and listing
// (re-checked against the current forecast).
import "server-only";
import { z } from "zod";
import { CITY_IDS, findCity, type City } from "./cities";
import { getForecast, type ForecastResult } from "./forecast";
import { SLOTS, SLOT_IDS, hasTurnedBad, scoreSlot, type Rating, type SlotId } from "./scoring";
import { supabase } from "./supabase";
import { addDays, torontoNow } from "./time";
import type { ShowingView, SlotVerdict } from "./api-types";

export const showingInput = z.object({
  address: z
    .string({ error: "Please enter the property address" })
    .trim()
    .min(3, "Please enter the property address")
    .max(200, "Address is too long"),
  agentName: z
    .string({ error: "Please enter your name" })
    .trim()
    .min(1, "Please enter your name")
    .max(100, "Name is too long"),
  city: z.enum(CITY_IDS, { error: "Please pick a city" }),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Please pick a date"),
  slot: z.enum(SLOT_IDS, { error: "Please pick a time slot" }),
});

export type ShowingInput = z.infer<typeof showingInput>;

/** Thrown for problems the user can fix (shown to them as-is). */
export class ShowingError extends Error {
  constructor(
    message: string,
    public status: 400 | 409,
    public field?: keyof ShowingInput,
  ) {
    super(message);
  }
}

const slotStart = (slotId: SlotId) => SLOTS.find((s) => s.id === slotId)!.startHour;
const slotEnd = (slotId: SlotId) => SLOTS.find((s) => s.id === slotId)!.endHour;
const at = (date: string, hour: number) => `${date}T${String(hour).padStart(2, "0")}:00`;

function verdict(forecast: ForecastResult | null, date: string, slotId: SlotId): SlotVerdict | null {
  if (!forecast) return null;
  const s = scoreSlot(forecast.data, date, slotId);
  return s ? { score: s.score, rating: s.rating, reason: s.reason } : null;
}

async function forecastOrNull(city: City): Promise<ForecastResult | null> {
  try {
    return await getForecast(city);
  } catch {
    return null; // weather down: still allow saving / listing
  }
}

export async function createShowing(input: ShowingInput, now: string = torontoNow()) {
  const today = now.slice(0, 10);
  const lastDay = addDays(today, 6);
  if (input.date < today || input.date > lastDay) {
    throw new ShowingError("Please pick a date within the next 7 days", 400, "date");
  }
  if (at(input.date, slotStart(input.slot)) <= now) {
    throw new ShowingError("That time slot has already started", 400, "slot");
  }

  const city = findCity(input.city)!;
  const booked = verdict(await forecastOrNull(city), input.date, input.slot);

  const { data, error } = await supabase()
    .from("showings")
    .insert({
      address: input.address,
      agent_name: input.agentName,
      city: input.city,
      showing_date: input.date,
      slot: input.slot,
      booked_score: booked?.score ?? null,
      booked_rating: booked?.rating ?? null,
      booked_reason: booked?.reason ?? null,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new ShowingError("This property is already booked for that time slot", 409, "slot");
    }
    throw error;
  }
  return { id: data.id as string, booked };
}

interface ShowingRow {
  id: string;
  address: string;
  agent_name: string;
  city: string;
  showing_date: string;
  slot: SlotId;
  booked_score: number | null;
  booked_rating: Rating | null;
  booked_reason: string | null;
}

export async function listUpcomingShowings(now: string = torontoNow()): Promise<ShowingView[]> {
  const today = now.slice(0, 10);
  const { data, error } = await supabase()
    .from("showings")
    .select("id, address, agent_name, city, showing_date, slot, booked_score, booked_rating, booked_reason")
    .gte("showing_date", today)
    .order("showing_date", { ascending: true })
    .order("slot", { ascending: true })
    .limit(200);
  if (error) throw error;

  // Hide showings that have already finished today.
  const rows = (data as ShowingRow[]).filter((r) => at(r.showing_date, slotEnd(r.slot)) > now);

  // One forecast lookup per city (served from the cache), not one per showing.
  const cityIds = [...new Set(rows.map((r) => r.city))];
  const forecasts = new Map<string, ForecastResult | null>();
  await Promise.all(
    cityIds.map(async (id) => {
      const city = findCity(id);
      forecasts.set(id, city ? await forecastOrNull(city) : null);
    }),
  );

  return rows.map((r) => {
    const forecast = forecasts.get(r.city) ?? null;
    const booked: SlotVerdict | null =
      r.booked_score != null && r.booked_rating && r.booked_reason
        ? { score: r.booked_score, rating: r.booked_rating, reason: r.booked_reason }
        : null;
    const current = verdict(forecast, r.showing_date, r.slot);
    return {
      id: r.id,
      address: r.address,
      agentName: r.agent_name,
      city: r.city,
      cityName: findCity(r.city)?.name ?? r.city,
      date: r.showing_date,
      slotId: r.slot,
      slotLabel: SLOTS.find((s) => s.id === r.slot)!.label,
      booked,
      current,
      turnedBad: hasTurnedBad(booked?.rating ?? null, current?.rating ?? null),
      forecastStale: forecast?.stale ?? false,
    };
  });
}

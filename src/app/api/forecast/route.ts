// GET /api/forecast?city=brampton
// Returns the week-ahead summary and every upcoming slot ranked best-first.
import { json } from "@/lib/http";
import type { NextRequest } from "next/server";
import { findCity } from "@/lib/cities";
import { WeatherUnavailableError, getForecast } from "@/lib/forecast";
import { rankSlots, summarizeDays } from "@/lib/scoring";
import { torontoNow } from "@/lib/time";
import type { ApiError, ForecastResponse } from "@/lib/api-types";

export async function GET(request: NextRequest) {
  const city = findCity(request.nextUrl.searchParams.get("city") ?? "");
  if (!city) {
    return json<ApiError>({ error: "Please pick one of the listed cities." }, { status: 400 });
  }

  try {
    const forecast = await getForecast(city);
    const now = torontoNow();
    const today = now.slice(0, 10);
    const body: ForecastResponse = {
      city: city.id,
      cityName: city.name,
      today,
      fetchedAt: forecast.fetchedAt,
      stale: forecast.stale,
      // A stale cache can contain days that are already over; hide them.
      days: summarizeDays(forecast.data).filter((d) => d.date >= today),
      slots: rankSlots(forecast.data, now),
    };
    return json<ForecastResponse>(body);
  } catch (err) {
    if (err instanceof WeatherUnavailableError) {
      return json<ApiError>(
        { error: "We couldn't get the weather forecast right now. Please try again in a few minutes." },
        { status: 503 },
      );
    }
    console.error("GET /api/forecast failed:", err);
    return json<ApiError>(
      { error: "Something went wrong on our side. Please try again." },
      { status: 500 },
    );
  }
}

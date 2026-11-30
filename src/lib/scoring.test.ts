import { describe, expect, it } from "vitest";
import {
  type ForecastData,
  type SlotConditions,
  describeConditions,
  hasTurnedBad,
  rankSlots,
  ratingFor,
  scoreConditions,
  scoreSlot,
} from "./scoring";

// ---- Test helpers -------------------------------------------------------

type HourOverrides = Partial<{
  temp: number;
  feels: number;
  chance: number;
  mm: number;
  snow: number;
  gust: number;
  code: number;
}>;

/**
 * Builds a fake Open-Meteo forecast. Every hour is a pleasant 12°C dry day
 * unless overridden for a given "YYYY-MM-DDTHH" key.
 */
function makeForecast(
  dates: string[],
  overrides: Record<string, HourOverrides> = {},
  sunset = "16:43",
): ForecastData {
  const hourly: ForecastData["hourly"] = {
    time: [],
    temperature_2m: [],
    apparent_temperature: [],
    precipitation_probability: [],
    precipitation: [],
    snowfall: [],
    wind_speed_10m: [],
    wind_gusts_10m: [],
    weather_code: [],
  };
  for (const date of dates) {
    for (let h = 0; h < 24; h++) {
      const key = `${date}T${String(h).padStart(2, "0")}`;
      const o = overrides[key] ?? {};
      hourly.time.push(`${key}:00`);
      hourly.temperature_2m.push(o.temp ?? 12);
      hourly.apparent_temperature.push(o.feels ?? o.temp ?? 12);
      hourly.precipitation_probability.push(o.chance ?? 0);
      hourly.precipitation.push(o.mm ?? 0);
      hourly.snowfall.push(o.snow ?? 0);
      hourly.wind_speed_10m.push(5);
      hourly.wind_gusts_10m.push(o.gust ?? 10);
      hourly.weather_code.push(o.code ?? 0);
    }
  }
  return {
    hourly,
    daily: {
      time: dates,
      sunrise: dates.map((d) => `${d}T07:30`),
      sunset: dates.map((d) => `${d}T${sunset}`),
      weather_code: dates.map(() => 0),
      temperature_2m_max: dates.map(() => 12),
      temperature_2m_min: dates.map(() => 5),
      precipitation_probability_max: dates.map(() => 0),
      precipitation_sum: dates.map(() => 0),
      snowfall_sum: dates.map(() => 0),
      wind_gusts_10m_max: dates.map(() => 10),
    },
  };
}

/** Apply the same override to both hours of a 2-hour slot. */
function slot(date: string, startHour: number, o: HourOverrides) {
  const h = (n: number) => `${date}T${String(n).padStart(2, "0")}`;
  return { [h(startHour)]: o, [h(startHour + 1)]: o };
}

const pleasant: SlotConditions = {
  precipChance: 0,
  precipMm: 0,
  snowCm: 0,
  temp: 12,
  feelsLike: 12,
  gustKmh: 10,
  weatherCode: 0,
  endsAfterSunset: false,
  sunset: "2026-12-01T16:43",
};

const DAY = "2026-12-01";
const EARLY_MORNING = `${DAY}T06:00`; // before any slot starts

// ---- Scoring rules ------------------------------------------------------

describe("scoreConditions", () => {
  it("gives a dry, mild, calm daytime slot a perfect score", () => {
    expect(scoreConditions(pleasant)).toBe(100);
    expect(ratingFor(100)).toBe("good");
  });

  it("penalises chance of rain proportionally, capped at 50 points", () => {
    expect(scoreConditions({ ...pleasant, precipChance: 40 })).toBe(80);
    expect(scoreConditions({ ...pleasant, precipChance: 100 })).toBe(50);
  });

  it("treats snow as worse than the same chance of rain", () => {
    const rain = scoreConditions({ ...pleasant, precipChance: 60, precipMm: 1 });
    const snow = scoreConditions({ ...pleasant, precipChance: 60, snowCm: 1 });
    expect(snow).toBeLessThan(rain);
  });

  it("penalises freezing rain heavily (icy steps)", () => {
    const score = scoreConditions({ ...pleasant, precipChance: 60, weatherCode: 66 });
    expect(ratingFor(score)).toBe("poor");
  });

  it("penalises cold, heat and strong gusts", () => {
    expect(scoreConditions({ ...pleasant, feelsLike: -5 })).toBe(85);
    expect(scoreConditions({ ...pleasant, feelsLike: -15 })).toBe(75);
    expect(scoreConditions({ ...pleasant, feelsLike: 33 })).toBe(85);
    expect(scoreConditions({ ...pleasant, gustKmh: 40 })).toBe(90);
    expect(scoreConditions({ ...pleasant, gustKmh: 60 })).toBe(80);
  });

  it("penalises slots that end after sunset", () => {
    expect(scoreConditions({ ...pleasant, endsAfterSunset: true })).toBe(85);
  });

  it("never goes below 0", () => {
    const awful: SlotConditions = {
      ...pleasant,
      precipChance: 100,
      precipMm: 10,
      snowCm: 5,
      weatherCode: 67,
      feelsLike: -20,
      gustKmh: 80,
      endsAfterSunset: true,
    };
    expect(scoreConditions(awful)).toBe(0);
  });
});

describe("ratingFor", () => {
  it("uses 70 / 40 as the Good / OK / Poor boundaries", () => {
    expect(ratingFor(70)).toBe("good");
    expect(ratingFor(69)).toBe("ok");
    expect(ratingFor(40)).toBe("ok");
    expect(ratingFor(39)).toBe("poor");
  });
});

// ---- Plain-English reasons ----------------------------------------------

describe("describeConditions", () => {
  it("writes a short plain-English reason", () => {
    expect(describeConditions(pleasant)).toBe("Dry, 12°C, light wind");
  });

  it("mentions chance of snow when it is freezing", () => {
    expect(describeConditions({ ...pleasant, precipChance: 50, temp: -2, feelsLike: -2 })).toBe(
      "50% chance of snow, -2°C, light wind",
    );
  });

  it("mentions wind chill, gusts and darkness", () => {
    expect(
      describeConditions({
        ...pleasant,
        precipChance: 80,
        temp: 3,
        feelsLike: -2,
        gustKmh: 55,
        endsAfterSunset: true,
      }),
    ).toBe("Rain likely, 3°C (feels -2°C), strong gusts up to 55 km/h, dark after 4:43 PM");
  });
});

// ---- Turning hourly data into slots -------------------------------------

describe("scoreSlot", () => {
  it("uses the worst hour in a slot for rain chance and gusts", () => {
    const data = makeForecast([DAY], {
      [`${DAY}T10`]: { chance: 10, gust: 10 },
      [`${DAY}T11`]: { chance: 60, gust: 45 },
    });
    const s = scoreSlot(data, DAY, "10-12")!;
    expect(s.conditions.precipChance).toBe(60);
    expect(s.conditions.gustKmh).toBe(45);
  });

  it("flags the 4–6 PM slot as dark when sunset is 4:43 PM", () => {
    const data = makeForecast([DAY]);
    expect(scoreSlot(data, DAY, "14-16")!.conditions.endsAfterSunset).toBe(false);
    const late = scoreSlot(data, DAY, "16-18")!;
    expect(late.conditions.endsAfterSunset).toBe(true);
    expect(late.reason).toContain("dark after 4:43 PM");
  });

  it("returns null when the forecast has no data for that slot", () => {
    const data = makeForecast([DAY]);
    expect(scoreSlot(data, "2026-12-25", "10-12")).toBeNull();
  });

  it("skips hours with missing (null) data instead of crashing", () => {
    const data = makeForecast([DAY]);
    const i = data.hourly.time.indexOf(`${DAY}T10:00`);
    data.hourly.temperature_2m[i] = null;
    data.hourly.precipitation_probability[i] = null;
    const s = scoreSlot(data, DAY, "10-12");
    expect(s).not.toBeNull();
    expect(s!.conditions.temp).toBe(12);
  });
});

// ---- Ranking --------------------------------------------------------------

describe("rankSlots", () => {
  it("ranks a dry slot above a rainy one", () => {
    const data = makeForecast([DAY], slot(DAY, 10, { chance: 90, mm: 3, code: 63 }));
    const ranked = rankSlots(data, EARLY_MORNING);
    expect(ranked[0].slotId).not.toBe("10-12");
    expect(ranked.at(-1)!.slotId).toBe("10-12");
  });

  it("breaks ties by putting the earlier slot first", () => {
    const data = makeForecast(["2026-12-01", "2026-12-02"]);
    const ranked = rankSlots(data, EARLY_MORNING);
    expect(ranked[0]).toMatchObject({ date: "2026-12-01", slotId: "10-12" });
    expect(ranked[1]).toMatchObject({ date: "2026-12-01", slotId: "12-14" });
  });

  it("leaves out slots that have already started (Toronto time)", () => {
    const data = makeForecast([DAY, "2026-12-02"]);
    // 12:30 PM in Toronto: 10-12 is over and 12-2 is in progress.
    const ranked = rankSlots(data, `${DAY}T12:30`);
    const today = ranked.filter((s) => s.date === DAY).map((s) => s.slotId);
    expect(today.sort()).toEqual(["14-16", "16-18"]);
    expect(ranked).toHaveLength(2 + 4);
  });
});

// ---- Saved showings --------------------------------------------------------

describe("hasTurnedBad", () => {
  it("flags a showing that was Good or OK when booked and is now Poor", () => {
    expect(hasTurnedBad("good", "poor")).toBe(true);
    expect(hasTurnedBad("ok", "poor")).toBe(true);
  });

  it("does not flag showings that are still fine, or were already Poor", () => {
    expect(hasTurnedBad("good", "ok")).toBe(false);
    expect(hasTurnedBad("poor", "poor")).toBe(false);
    expect(hasTurnedBad(null, "poor")).toBe(false);
    expect(hasTurnedBad("good", null)).toBe(false);
  });
});

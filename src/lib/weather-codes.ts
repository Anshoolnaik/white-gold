// WMO weather codes returned by Open-Meteo -> plain English.
// https://open-meteo.com/en/docs (see "WMO Weather interpretation codes")

const CODES: Record<number, { label: string }> = {
  0: { label: "Clear" },
  1: { label: "Mostly clear" },
  2: { label: "Partly cloudy" },
  3: { label: "Cloudy" },
  45: { label: "Fog" },
  48: { label: "Freezing fog" },
  51: { label: "Light drizzle" },
  53: { label: "Drizzle" },
  55: { label: "Heavy drizzle" },
  56: { label: "Freezing drizzle" },
  57: { label: "Freezing drizzle" },
  61: { label: "Light rain" },
  63: { label: "Rain" },
  65: { label: "Heavy rain" },
  66: { label: "Freezing rain" },
  67: { label: "Freezing rain" },
  71: { label: "Light snow" },
  73: { label: "Snow" },
  75: { label: "Heavy snow" },
  77: { label: "Snow grains" },
  80: { label: "Rain showers" },
  81: { label: "Rain showers" },
  82: { label: "Heavy showers" },
  85: { label: "Snow showers" },
  86: { label: "Heavy snow showers" },
  95: { label: "Thunderstorm" },
  96: { label: "Thunderstorm with hail" },
  99: { label: "Thunderstorm with hail" },
};

export function describeWeather(code: number | null | undefined) {
  return (code != null && CODES[code]) || { label: "Unknown" };
}

/** Freezing rain / drizzle = icy steps and driveways. */
export function isFreezingPrecip(code: number): boolean {
  return [56, 57, 66, 67].includes(code);
}

export function isThunderstorm(code: number): boolean {
  return code >= 95;
}

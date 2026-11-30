// Hard-coded GTA cities. The brief allows this, and it removes a second
// external API (geocoding) that could fail.
export const CITIES = [
  { id: "brampton", name: "Brampton", latitude: 43.7315, longitude: -79.7624 },
  { id: "mississauga", name: "Mississauga", latitude: 43.589, longitude: -79.6441 },
  { id: "toronto", name: "Toronto", latitude: 43.6532, longitude: -79.3832 },
  { id: "vaughan", name: "Vaughan", latitude: 43.8361, longitude: -79.4983 },
  { id: "oakville", name: "Oakville", latitude: 43.4675, longitude: -79.6877 },
  { id: "milton", name: "Milton", latitude: 43.5183, longitude: -79.8774 },
] as const;

export type City = (typeof CITIES)[number];
export type CityId = City["id"];

export const CITY_IDS = CITIES.map((c) => c.id) as [CityId, ...CityId[]];

export function findCity(id: string): City | undefined {
  return CITIES.find((c) => c.id === id);
}

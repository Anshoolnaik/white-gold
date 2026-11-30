# Showing Day Planner

Pick a GTA city, see the week ahead, and get the best days and times to hold a showing or open house, ranked by weather. Agents can book a showing and the app warns them if the forecast for it turns bad.

**Live app:** _add Vercel URL here_

Built with Next.js 16 (App Router, TypeScript), Tailwind, Supabase and the [Open-Meteo](https://open-meteo.com/) forecast API.

## Run it locally

Requires Node 20.9+.

```bash
npm install
cp .env.example .env.local     # then fill in SUPABASE_URL and SUPABASE_SECRET_KEY
npm run dev                    # http://localhost:3000
npm test                       # 27 tests: scoring rules, ranking, Toronto time
```

Database: run [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) once in the Supabase SQL editor.

## How a slot is scored

Each day has four slots: 10–12, 12–2, 2–4 and 4–6. For each slot I take the hourly forecast for those two hours (the **worst** hour for rain chance and gusts, the average for temperature). Every slot starts at 100 points and loses points for:

| Condition | Penalty | Why |
|---|---|---|
| Chance of rain/snow | −0.5 per %, max −50 | The biggest factor: fewer visitors, wet floors |
| 2 mm+ of precipitation | −10 | A downpour is worse than a passing shower |
| Any snow | −20 | Slippery walkways, people stay home |
| Freezing rain | −40 | Icy steps are a safety risk, so this should always end up Poor |
| Thunderstorm | −20 | |
| Feels like below 5 / 0 / −10°C | −5 / −15 / −25 | Wind chill matters more than the thermometer at the door |
| Feels like above 30°C | −15 | |
| Gusts 35+ / 50+ km/h | −10 / −20 | Uncomfortable at the door, bad for yard photos |
| Slot ends after sunset | −15 | In December the sun sets around 4:45 PM, so the 4–6 PM slot is partly dark (bad photos, poor kerb appeal) |

**Good** = 70+, **OK** = 40–69, **Poor** = under 40. Slots are ranked by score (ties go to the earlier slot), and each comes with a plain-English reason such as "Dry, 8°C, light wind". If every slot is Poor, the top card says "Least-bad time" rather than pretending it's a good day.

The rules live in one pure function file ([`src/lib/scoring.ts`](src/lib/scoring.ts)), so they're easy to change and test.

## Toronto time

- Open-Meteo is called with `timezone=America/Toronto`, so the hours are local, not UTC.
- "Now" and "today" are always calculated in Toronto time ([`src/lib/time.ts`](src/lib/time.ts)), never from the server clock (Vercel runs in UTC) or the visitor's device.
- Slots that have already started are hidden and can't be booked.
- Times are shown on a 12-hour clock ("2 – 4 PM").

## Caching: how often we call Open-Meteo

```
Browser → /api/forecast → Supabase weather_cache (fresher than 1 hour?) → yes: use it
                                                                        → no:  Open-Meteo → save to cache
```

- Forecasts only update about hourly, so each city is fetched **at most once per hour**, however many people use the app. Worst case is 6 cities × 24 = **144 calls a day**.
- **If Open-Meteo is slow or down** (8 s timeout), we serve the last cached forecast with a yellow notice "Showing the last forecast we saved (2 hours ago)".
- If there's no cached copy, the user sees a clear message and a **Try again** button. Saved showings keep working.
- If Supabase fails to save the cache, the fresh forecast is still shown.

## Saved showings and "turned bad"

When a showing is booked, the server saves a **snapshot** of that slot's forecast (score, rating, reason). The list re-scores each upcoming showing against the current forecast and flags it in red when it was **Good or OK at booking and is now Poor**. The flag also shows what the weather was when it was booked. Booking the same address and slot twice is blocked (unique index, returns 409).

## Security

- The browser never talks to Supabase. All reads and writes go through Next.js API routes using the **secret key**, which only exists on the server (no `NEXT_PUBLIC_` prefix, and [`src/lib/supabase.ts`](src/lib/supabase.ts) imports `server-only`, so the build fails if client code imports it).
- Row Level Security is on with no policies, and `anon` has no grants. I checked with the public key: reading and writing both return "permission denied".
- All input is validated on the server with zod (and again by database constraints).

## Assumptions

- A showing also needs a **city** (to know which forecast to use). It uses the city selected at the top.
- No login (per the brief), so the agent types their name; the app remembers it on that phone.
- Showings can only be booked within the 7-day forecast window.
- Cities are hard-coded (allowed by the brief), which avoids a second API that could fail.

## What I'd do next

- Edit/cancel showings, and filter the list by agent
- Notify the agent (email/SMS) when a showing turns bad, instead of only flagging it in the list
- Run a scheduled job to refresh the cache, so no user ever waits for Open-Meteo
- Avoid duplicate Open-Meteo calls when several users hit an expired cache at the same moment
- Integration tests for the API routes with a mocked Supabase, and Playwright tests on a phone viewport
- Let agents tune the rules (e.g. some don't mind cold)

## How I used AI

_Write this in your own words._ Notes on what actually happened during the build:

- I used Claude Code to write most of the code, and reviewed and tested every step.
- **A test caught a weak rule.** Freezing rain was first −25, which rated an icy slot "OK". The test expected "Poor", so I raised it to −40.
- **A reliability bug in the first version:** if saving to the cache failed, the user saw "weather unavailable" even though fresh weather had just been fetched. Fixed so a cache failure never hides good data.
- **React lint caught state being set inside effects** (extra re-renders); restructured into derived state and `useSyncExternalStore`.
- **Environment issues:** the newest vitest needs Node 22.12+ (pinned to vitest 3), and an `&` in the folder path broke npm scripts on Windows.
- **Date gotcha I checked for:** `new Date("2026-12-01")` is midnight UTC, which is still Nov 30 in Toronto. Date-only strings are formatted as UTC to avoid showing the wrong day, and a test covers it.

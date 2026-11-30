"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CITIES, type CityId } from "@/lib/cities";
import type { ForecastResponse } from "@/lib/api-types";
import { SLOTS, type DaySummary, type ScoredSlot } from "@/lib/scoring";
import { formatClock, friendlyDay } from "@/lib/time";
import { fetchJson } from "./api";
import { useHydrated, useLocalStorage } from "./hooks";
import { ShowingsPanel, type BookingSelection } from "./ShowingsPanel";
import { WeatherIcon } from "./WeatherIcon";
import { Button, Notice, RATING_DOT, RATING_SOFT, RATING_TEXT, RatingTag, Section } from "./ui";

const CITY_KEY = "sdp:city";

type ForecastState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ForecastResponse; updated: string };

// Result of one request, tagged with what was requested so we can tell
// whether it belongs to the current city (otherwise we're still loading).
type Tagged = { key: string; state: ForecastState };

function minutesAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}

export function Planner() {
  const hydrated = useHydrated();
  const [savedCity, setSavedCity] = useLocalStorage(CITY_KEY);
  // Remember the last city on this phone; default to Toronto.
  const cityId: CityId | null = !hydrated
    ? null
    : CITIES.some((c) => c.id === savedCity)
      ? (savedCity as CityId)
      : "toronto";

  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Tagged | null>(null);
  const [selection, setSelection] = useState<BookingSelection | null>(null);

  const requestKey = cityId ? `${cityId}#${attempt}` : null;
  const forecast: ForecastState =
    result && result.key === requestKey ? result.state : { status: "loading" };

  useEffect(() => {
    if (!cityId || !requestKey) return;
    let cancelled = false;
    fetchJson<ForecastResponse>(`/api/forecast?city=${cityId}`)
      .then((data) => {
        if (!cancelled) {
          setResult({
            key: requestKey,
            state: { status: "ready", data, updated: minutesAgo(data.fetchedAt) },
          });
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setResult({ key: requestKey, state: { status: "error", message: err.message } });
      });
    return () => {
      cancelled = true;
    };
  }, [cityId, requestKey]);

  const book = useCallback((slot: ScoredSlot) => {
    setSelection({ date: slot.date, slotId: slot.slotId, nonce: Date.now() });
    document.getElementById("book")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const cityName = CITIES.find((c) => c.id === cityId)?.name ?? "";

  return (
    <div className="min-h-dvh">
      <div className="bg-ink text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-2.5 px-4 py-2.5">
          <span aria-hidden className="h-3 w-3 bg-brass" />
          <span className="text-sm font-semibold tracking-wide">White &amp; Gold</span>
        </div>
      </div>

      <div className="mx-auto w-full max-w-2xl px-4 pb-16">
        <header className="pt-7 pb-5">
          <h1 className="sign-type text-[2.9rem] sm:text-[3.6rem]">Showing day planner</h1>
          <p className="mt-3 max-w-md text-[17px] leading-snug text-ink-soft">
            When to hold your showing this week, ranked by rain, wind, cold and daylight.
          </p>
        </header>

        <nav
          aria-label="Choose a city"
          className="sticky top-0 z-20 -mx-4 border-b border-line bg-paper/95 px-4 backdrop-blur"
        >
          <div className="flex gap-6 overflow-x-auto [scrollbar-width:none]">
            {CITIES.map((c) => {
              const active = c.id === cityId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSavedCity(c.id)}
                  aria-pressed={active}
                  className={`min-h-12 shrink-0 border-b-[3px] text-[16px] font-semibold transition-colors ${
                    active ? "border-brass text-ink" : "border-transparent text-ink-soft hover:text-ink"
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </nav>

        <main className="mt-6 flex flex-col gap-10">
          {forecast.status === "loading" && <ForecastLoading cityName={cityName} />}

          {forecast.status === "error" && (
            <Notice
              tone="error"
              title={`Weather for ${cityName} isn't available`}
              action={
                <Button variant="quiet" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </Button>
              }
            >
              {forecast.message} Your saved showings below still work.
            </Notice>
          )}

          {forecast.status === "ready" && (
            <ForecastView data={forecast.data} updated={forecast.updated} onBook={book} />
          )}

          <ShowingsPanel
            cityId={cityId}
            cityName={cityName}
            slots={forecast.status === "ready" ? forecast.data.slots : []}
            selection={selection}
            onSelect={setSelection}
          />
        </main>

        <footer className="mt-14 border-t border-line pt-4 text-sm text-ink-soft">
          Forecast from{" "}
          <a className="underline underline-offset-2" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
          , refreshed hourly. All times are Toronto time.
        </footer>
      </div>
    </div>
  );
}

function ForecastView({
  data,
  updated,
  onBook,
}: {
  data: ForecastResponse;
  updated: string;
  onBook: (slot: ScoredSlot) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const best = data.slots[0];
  const others = data.slots.slice(1, showAll ? undefined : 5);

  return (
    <>
      {data.stale && (
        <Notice tone="warning" title="The weather service isn't responding">
          You&apos;re seeing the last forecast we saved ({updated}). It may be slightly out of date.
        </Notice>
      )}

      {best ? (
        <BestTimeSign slot={best} today={data.today} cityName={data.cityName} onBook={onBook} />
      ) : (
        <Notice tone="info" title="No showing times left in this forecast">
          Check back tomorrow morning for the new week.
        </Notice>
      )}

      <Section title="The week" aside={data.stale ? undefined : `Updated ${updated}`}>
        <WeekBars data={data} onBook={onBook} />
      </Section>

      {others.length > 0 && (
        <Section title="Next best times">
          <ol className="border-y border-line">
            {others.map((s, i) => (
              <li key={`${s.date}-${s.slotId}`} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => onBook(s)}
                  className="flex w-full items-center gap-4 py-3 text-left hover:bg-card"
                >
                  <span className="sign-type w-7 shrink-0 text-right text-[1.9rem] text-brass">{i + 2}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {friendlyDay(s.date, data.today)}, {s.slotLabel}
                    </span>
                    <span className="note block text-[17px] leading-snug text-ink-soft">{s.reason}</span>
                  </span>
                  <RatingTag rating={s.rating} score={s.score} />
                </button>
              </li>
            ))}
          </ol>
          {data.slots.length > 5 && (
            <Button variant="quiet" className="mt-4 w-full" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show fewer" : `Show all ${data.slots.length} times`}
            </Button>
          )}
        </Section>
      )}
    </>
  );
}

/** The two rings a sign (or its rider) hangs from. */
function Rings({ inset }: { inset: string }) {
  return (
    <div aria-hidden className={`flex justify-between ${inset}`}>
      <span className="-my-1 h-4 w-3 rounded-full border-2 border-ink" />
      <span className="-my-1 h-4 w-3 rounded-full border-2 border-ink" />
    </div>
  );
}

/** The top pick, drawn as an open-house sign hanging from its arm, with a rider underneath. */
function BestTimeSign({
  slot,
  today,
  cityName,
  onBook,
}: {
  slot: ScoredSlot;
  today: string;
  cityName: string;
  onBook: (slot: ScoredSlot) => void;
}) {
  const noGoodTimes = slot.rating === "poor";
  return (
    <div>
      <div aria-hidden className="h-2 rounded-full bg-ink" />
      <Rings inset="px-10" />
      <div className="bg-ink p-1.5">
        <div className="border border-brass/70 px-5 pt-4 pb-5 text-white">
          <p className="text-[13px] font-semibold tracking-[0.14em] text-brass-light uppercase">
            {noGoodTimes ? "Least-bad time" : "Best time to show"} · {cityName}
          </p>
          <p className="sign-type mt-3 text-[3.2rem] sm:text-[3.8rem]">{friendlyDay(slot.date, today)}</p>
          <p className="sign-type mt-1 text-[2.1rem] text-brass-light sm:text-[2.5rem]">{slot.slotLabel}</p>
        </div>
      </div>
      <Rings inset="px-16" />
      <div className="mx-8 border-2 border-ink bg-card px-4 py-3">
        <RatingTag rating={slot.rating} score={slot.score} />
        <p className="note mt-1 text-[19px] leading-snug">{slot.reason}</p>
        {noGoodTimes && (
          <p className="mt-1 text-sm text-poor">Rough week. If you can, wait for the next forecast.</p>
        )}
      </div>
      <Button className="mt-5 w-full" onClick={() => onBook(slot)}>
        Book this time
      </Button>
    </div>
  );
}

// The bars run from 10 AM to 6 PM.
const BAR_START_MIN = 10 * 60;
const BAR_SPAN_MIN = 8 * 60;

function sunsetPercent(day: DaySummary): number {
  const [h, m] = day.sunset.slice(11, 16).split(":").map(Number);
  return ((h * 60 + m - BAR_START_MIN) / BAR_SPAN_MIN) * 100;
}

function WeekBars({ data, onBook }: { data: ForecastResponse; onBook: (slot: ScoredSlot) => void }) {
  const bySlot = useMemo(() => {
    const map = new Map<string, ScoredSlot>();
    for (const s of data.slots) map.set(`${s.date}|${s.slotId}`, s);
    return map;
  }, [data.slots]);

  return (
    <div>
      <div aria-hidden className="relative mb-1 h-4 text-xs font-medium text-ink-soft">
        {["10", "12", "2", "4", "6 PM"].map((label, i) => (
          <span
            key={label}
            className="absolute"
            style={i === 4 ? { right: 0 } : { left: `${i * 25}%` }}
          >
            {label}
          </span>
        ))}
      </div>

      <ul className="flex flex-col gap-4">
        {data.days.map((day) => {
          const pct = sunsetPercent(day);
          const darkInBar = pct < 100;
          return (
            <li key={day.date}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <p className="font-semibold">{friendlyDay(day.date, data.today)}</p>
                <p className="flex items-center gap-1.5 text-sm text-ink-soft">
                  <WeatherIcon code={day.code} className="h-[18px] w-[18px] self-center text-ink" />
                  <span className="sr-only">{day.label}, </span>
                  {day.high != null && day.low != null && (
                    <span>
                      <span className="font-semibold text-ink">{Math.round(day.high)}°</span> / {Math.round(day.low)}°
                    </span>
                  )}
                  {day.precipChance != null && day.precipChance >= 20 && <span>· {day.precipChance}% precip</span>}
                </p>
              </div>

              <div className="relative flex h-12 gap-[3px]">
                {SLOTS.map((s, i) => {
                  const slot = bySlot.get(`${day.date}|${s.id}`);
                  // How much of this slot (0-100%) falls after sunset.
                  const darkShare = Math.min(100, Math.max(0, ((i + 1) * 25 - pct) * 4));
                  if (!slot) {
                    return (
                      <span
                        key={s.id}
                        className="flex flex-1 items-center justify-center bg-line/60 text-xs text-ink-soft"
                        aria-label={`${s.label}: already passed`}
                      >
                        passed
                      </span>
                    );
                  }
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onBook(slot)}
                      title={slot.reason}
                      aria-label={`${friendlyDay(day.date, data.today)} ${s.label}: ${RATING_TEXT[slot.rating]}, ${slot.score} out of 100. ${slot.reason}. Tap to book.`}
                      className={`relative flex flex-1 items-center justify-center overflow-hidden text-[15px] font-bold transition-[filter] hover:brightness-95 ${RATING_SOFT[slot.rating]}`}
                    >
                      {darkShare > 0 && (
                        <span aria-hidden className="after-dark absolute inset-y-0 right-0" style={{ width: `${darkShare}%` }} />
                      )}
                      <span className={`relative ${darkShare > 0 ? "rounded-[3px] bg-card/90 px-1.5" : ""}`}>{slot.score}</span>
                    </button>
                  );
                })}

                {darkInBar && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -inset-y-1 w-[2px] bg-dusk"
                    style={{ left: `${Math.max(0, pct)}%` }}
                  />
                )}
              </div>

              {/* Label sits just left of the sunset line (or at the right edge if sunset is after 6 PM). */}
              <div className="relative mt-1 h-4 text-xs text-ink-soft">
                <span
                  className="absolute whitespace-nowrap pr-1.5"
                  style={darkInBar ? { right: `${100 - Math.max(0, pct)}%` } : { right: 0 }}
                >
                  Sunset {formatClock(day.sunset)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ink-soft">
        <Key className={RATING_DOT.good} label="Good 70+" />
        <Key className={RATING_DOT.ok} label="OK 40–69" />
        <Key className={RATING_DOT.poor} label="Poor under 40" />
        <Key className="after-dark" label="After sunset" />
        <span>Tap a time to book it</span>
      </div>
    </div>
  );
}

function Key({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={`h-3 w-3 ${className}`} />
      {label}
    </span>
  );
}

function ForecastLoading({ cityName }: { cityName: string }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <p className="text-ink-soft" role="status">
        Checking the weather{cityName ? ` for ${cityName}` : ""}…
      </p>
      <div className="loading-block h-56" />
      <div className="flex flex-col gap-3 pt-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="loading-block h-12" />
        ))}
      </div>
    </div>
  );
}

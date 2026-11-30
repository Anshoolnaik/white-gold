"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { CityId } from "@/lib/cities";
import type { ShowingView, ShowingsResponse } from "@/lib/api-types";
import { SLOTS, type ScoredSlot, type SlotId } from "@/lib/scoring";
import { addDays, friendlyDay, torontoNow } from "@/lib/time";
import { RequestError, fetchJson } from "./api";
import { useHydrated, useLocalStorage } from "./hooks";
import { Button, Notice, RATING_TEXT, RatingTag, Section } from "./ui";

/** The date + time chosen in the booking form (set by the form or by tapping a slot). */
export interface BookingSelection {
  date: string;
  slotId: SlotId | "";
  nonce: number; // changes when a slot is tapped elsewhere on the page
}

const AGENT_KEY = "sdp:agent";

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ShowingsResponse };

export function ShowingsPanel({
  cityId,
  cityName,
  slots,
  selection,
  onSelect,
}: {
  cityId: CityId | null;
  cityName: string;
  slots: ScoredSlot[];
  selection: BookingSelection | null;
  onSelect: (selection: BookingSelection) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; state: ListState } | null>(null);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const list: ListState = result && result.attempt === attempt ? result.state : { status: "loading" };

  useEffect(() => {
    let cancelled = false;
    fetchJson<ShowingsResponse>("/api/showings")
      .then((data) => {
        if (!cancelled) setResult({ attempt, state: { status: "ready", data } });
      })
      .catch((err: Error) => {
        if (!cancelled) setResult({ attempt, state: { status: "error", message: err.message } });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const count = list.status === "ready" ? list.data.showings.length : 0;
  const flagged = list.status === "ready" ? list.data.showings.filter((s) => s.turnedBad).length : 0;

  return (
    <>
      <Section id="book" title="Book a showing">
        <BookingForm
          cityId={cityId}
          cityName={cityName}
          slots={slots}
          selection={selection}
          onSelect={onSelect}
          onSaved={reload}
        />
      </Section>

      <Section
        title="Team schedule"
        aside={
          count > 0 ? (
            <span>
              {count} upcoming
              {flagged > 0 && <span className="font-semibold text-poor"> · {flagged} need attention</span>}
            </span>
          ) : undefined
        }
      >
        {list.status === "loading" && (
          <div aria-busy="true" className="flex flex-col gap-3">
            <div className="loading-block h-24" />
            <div className="loading-block h-24" />
          </div>
        )}
        {list.status === "error" && (
          <Notice
            tone="error"
            title="Couldn't load the schedule"
            action={
              <Button variant="quiet" onClick={reload}>
                Try again
              </Button>
            }
          >
            {list.message}
          </Notice>
        )}
        {list.status === "ready" && count === 0 && (
          <Notice tone="info" title="Nothing booked yet">
            Book a showing above and it will appear here for the whole team.
          </Notice>
        )}
        {list.status === "ready" && count > 0 && (
          <ShowingList showings={list.data.showings} today={list.data.today} />
        )}
      </Section>
    </>
  );
}

function BookingForm({
  cityId,
  cityName,
  slots,
  selection,
  onSelect,
  onSaved,
}: {
  cityId: CityId | null;
  cityName: string;
  slots: ScoredSlot[];
  selection: BookingSelection | null;
  onSelect: (selection: BookingSelection) => void;
  onSaved: () => void;
}) {
  // Current Toronto time, only known once we're in the browser.
  const hydrated = useHydrated();
  const now = useMemo(() => (hydrated ? torontoNow() : null), [hydrated]);

  const [address, setAddress] = useState("");
  // The agent's name is remembered on this phone; typing overrides it.
  const [storedAgent, setStoredAgent] = useLocalStorage(AGENT_KEY);
  const [agentDraft, setAgentDraft] = useState<string | null>(null);
  const agentName = agentDraft ?? storedAgent ?? "";

  const date = selection?.date ?? "";
  const slotId = selection?.slotId ?? "";
  const nonce = selection?.nonce ?? 0;
  const setDate = (d: string) => onSelect({ date: d, slotId, nonce });
  const setSlotId = (s: SlotId | "") => onSelect({ date, slotId: s, nonce });

  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // A slot tapped elsewhere on the page starts a fresh booking: clear old messages.
  const [seenNonce, setSeenNonce] = useState(nonce);
  if (seenNonce !== nonce) {
    setSeenNonce(nonce);
    setResult(null);
    setErrors({});
  }

  const today = now?.slice(0, 10) ?? "";
  const dates = today ? Array.from({ length: 7 }, (_, i) => addDays(today, i)) : [];
  const slotStarted = (d: string, s: (typeof SLOTS)[number]) =>
    !!now && `${d}T${String(s.startHour).padStart(2, "0")}:00` <= now;

  const selected = slots.find((s) => s.date === date && s.slotId === slotId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!cityId) return;
    setSaving(true);
    setErrors({});
    setResult(null);
    try {
      await fetchJson("/api/showings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, agentName, city: cityId, date, slot: slotId }),
      });
      setStoredAgent(agentName.trim());
      setAgentDraft(null);
      const label = SLOTS.find((s) => s.id === slotId)?.label;
      setResult({ tone: "success", text: `${address.trim()} is booked for ${friendlyDay(date, today)}, ${label}.` });
      setAddress("");
      onSaved();
    } catch (err) {
      const e2 = err as RequestError;
      setErrors(e2.fields ?? {});
      setResult({ tone: "error", text: e2.message });
    } finally {
      setSaving(false);
    }
  }

  const field =
    "mt-1.5 block min-h-12 w-full rounded-[4px] border-2 bg-card px-3 text-[16px] text-ink placeholder:text-ink-soft/55 focus:border-ink focus:outline-none";
  const border = (name: string) => (errors[name] ? "border-poor" : "border-line");
  const label = "text-[13px] font-semibold tracking-[0.08em] text-ink-soft uppercase";
  const err = (name: string) =>
    errors[name] && <span className="mt-1 block text-sm font-medium text-poor">{errors[name]}</span>;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <p className="text-[15px] text-ink-soft">
        Booking in <span className="font-semibold text-ink">{cityName || "…"}</span>. Change the city at the top.
      </p>

      <label className="block">
        <span className={label}>Property address</span>
        <input
          className={`${field} ${border("address")}`}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="24 Elm Drive"
          autoComplete="street-address"
          aria-invalid={!!errors.address}
        />
        {err("address")}
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={label}>Day</span>
          <select
            className={`${field} ${border("date")}`}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={!!errors.date}
          >
            <option value="">Choose</option>
            {dates.map((d) => (
              <option key={d} value={d}>
                {friendlyDay(d, today)}
              </option>
            ))}
          </select>
          {err("date")}
        </label>

        <label className="block">
          <span className={label}>Time</span>
          <select
            className={`${field} ${border("slot")}`}
            value={slotId}
            onChange={(e) => setSlotId(e.target.value as SlotId)}
            aria-invalid={!!errors.slot}
          >
            <option value="">Choose</option>
            {SLOTS.map((s) => (
              <option key={s.id} value={s.id} disabled={!!date && slotStarted(date, s)}>
                {s.label}
              </option>
            ))}
          </select>
          {err("slot")}
        </label>
      </div>

      {selected && (
        <div className="border-l-4 border-brass bg-card px-4 py-2.5">
          <RatingTag rating={selected.rating} score={selected.score} />
          <p className="note mt-0.5 text-[17px] leading-snug">{selected.reason}</p>
        </div>
      )}

      <label className="block">
        <span className={label}>Your name</span>
        <input
          className={`${field} ${border("agentName")}`}
          value={agentName}
          onChange={(e) => setAgentDraft(e.target.value)}
          placeholder="Priya Sharma"
          autoComplete="name"
          aria-invalid={!!errors.agentName}
        />
        {err("agentName")}
      </label>

      {result && (
        <Notice tone={result.tone} title={result.tone === "success" ? "Showing booked" : undefined}>
          {result.text}
        </Notice>
      )}

      <Button type="submit" disabled={saving || !cityId}>
        {saving ? "Booking…" : "Book showing"}
      </Button>
    </form>
  );
}

/** "2026-12-02" -> { month: "DEC", day: "2", weekday: "WED" } (UTC parse so the day never shifts). */
function dateParts(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", ...o }).format(d).replace(".", "");
  return { month: fmt({ month: "short" }), day: fmt({ day: "numeric" }), weekday: fmt({ weekday: "short" }) };
}

function ShowingList({ showings, today }: { showings: ShowingView[]; today: string }) {
  return (
    <ul className="flex flex-col gap-3">
      {showings.map((s) => {
        const d = dateParts(s.date);
        const isToday = s.date === today;
        return (
          <li key={s.id} className={`flex bg-card ${s.turnedBad ? "outline-2 outline-poor" : ""}`}>
            {/* tear-off calendar date */}
            <div
              className={`flex w-[4.25rem] shrink-0 flex-col items-center justify-center py-3 ${
                s.turnedBad ? "bg-poor text-white" : "bg-ink text-white"
              }`}
            >
              <span className="text-[11px] font-semibold tracking-[0.12em] uppercase opacity-80">
                {isToday ? "Today" : d.month}
              </span>
              <span className="sign-type text-[2.1rem]">{d.day}</span>
              <span className="text-[11px] font-semibold tracking-[0.12em] uppercase opacity-80">{d.weekday}</span>
            </div>

            <div className="min-w-0 flex-1 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{s.slotLabel}</p>
                  <p className="truncate text-[15px]">
                    {s.address}, {s.cityName}
                  </p>
                  <p className="text-sm text-ink-soft">{s.agentName}</p>
                </div>
                {s.current && <RatingTag rating={s.current.rating} score={s.current.score} />}
              </div>

              {s.turnedBad && s.booked ? (
                <div className="mt-2 border-l-4 border-poor bg-poor-soft px-3 py-2 text-[15px]" role="status">
                  <p className="font-semibold text-poor">Weather has turned bad since booking</p>
                  <p className="note text-[16px] leading-snug">Now: {s.current?.reason}</p>
                  <p className="text-sm text-ink-soft">
                    Was {RATING_TEXT[s.booked.rating]} when booked ({s.booked.reason}). Consider moving it.
                  </p>
                </div>
              ) : (
                <p className="note mt-1 text-[16px] leading-snug text-ink-soft">
                  {s.current
                    ? `${s.current.reason}${s.forecastStale ? " (last saved forecast)" : ""}`
                    : "Forecast for this time isn't available right now."}
                </p>
              )}
              {!s.booked && (
                <p className="mt-1 text-xs text-ink-soft">The forecast wasn&apos;t available when this was booked.</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

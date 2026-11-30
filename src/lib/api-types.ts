// Shapes returned by our API routes. Shared by the server routes and the
// browser UI (no server-only code in here).
import type { DaySummary, Rating, ScoredSlot, SlotId } from "./scoring";

export interface ForecastResponse {
  city: string;
  cityName: string;
  today: string; // Toronto "YYYY-MM-DD"
  fetchedAt: string;
  stale: boolean;
  days: DaySummary[];
  slots: ScoredSlot[]; // upcoming slots, best first
}

export interface SlotVerdict {
  score: number;
  rating: Rating;
  reason: string;
}

export interface ShowingView {
  id: string;
  address: string;
  agentName: string;
  city: string;
  cityName: string;
  date: string;
  slotId: SlotId;
  slotLabel: string;
  booked: SlotVerdict | null; // forecast when it was saved
  current: SlotVerdict | null; // forecast now (null if unavailable)
  turnedBad: boolean;
  forecastStale: boolean;
}

export interface ShowingsResponse {
  today: string;
  showings: ShowingView[];
}

export interface ApiError {
  error: string;
  fields?: Record<string, string>;
}

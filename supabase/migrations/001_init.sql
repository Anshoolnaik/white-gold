-- Showing Day Planner schema.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- 1. Weather cache: one row per city, overwritten at most once per hour.
create table if not exists public.weather_cache (
  city        text primary key
              check (city in ('brampton', 'mississauga', 'toronto', 'vaughan', 'oakville', 'milton')),
  data        jsonb not null,               -- the Open-Meteo response we use
  fetched_at  timestamptz not null default now()
);

-- 2. Saved showings.
create table if not exists public.showings (
  id            uuid primary key default gen_random_uuid(),
  address       text not null check (char_length(btrim(address)) between 3 and 200),
  agent_name    text not null check (char_length(btrim(agent_name)) between 1 and 100),
  city          text not null
                check (city in ('brampton', 'mississauga', 'toronto', 'vaughan', 'oakville', 'milton')),
  showing_date  date not null,              -- Toronto local date
  slot          text not null check (slot in ('10-12', '12-14', '14-16', '16-18')),

  -- Forecast snapshot taken when the showing was booked, so we can tell later
  -- whether the weather has "turned bad since it was booked".
  -- Nullable: if the weather service is down we still let the agent save.
  booked_score  smallint check (booked_score between 0 and 100),
  booked_rating text check (booked_rating in ('good', 'ok', 'poor')),
  booked_reason text,

  created_at    timestamptz not null default now()
);

-- The list page reads "upcoming showings ordered by date and slot".
create index if not exists showings_date_slot_idx on public.showings (showing_date, slot);

-- Stop the same property being booked twice for the same slot (e.g. a double tap).
create unique index if not exists showings_unique_booking
  on public.showings (lower(btrim(address)), showing_date, slot);

-- 3. Security.
-- Row Level Security is ON with NO policies, so the public "anon"/"publishable"
-- key cannot read or write anything. Only our Next.js server, using the secret
-- key (which bypasses RLS and never reaches the browser), can access the tables.
alter table public.weather_cache enable row level security;
alter table public.showings enable row level security;

revoke all on public.weather_cache from anon, authenticated;
revoke all on public.showings from anon, authenticated;

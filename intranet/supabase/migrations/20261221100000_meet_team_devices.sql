-- GRID Meet: Geräte des Teams merken. Einmal übers Intranet bestätigt,
-- erkennt meet.grid-agency.de das Gerät (auch über Outlook-Links) als
-- Gastgeber*in: direkt in den Call und Wartebereich verwalten.
create table if not exists public.meet_team_devices (
  token_hash text primary key,
  email text not null,
  name text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.meet_team_devices enable row level security;

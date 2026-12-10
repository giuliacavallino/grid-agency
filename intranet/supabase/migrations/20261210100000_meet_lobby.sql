-- Wartebereich für GRID Meet: Externe klopfen an und kommen erst in den
-- Call, wenn jemand aus dem Team sie annimmt. Wer übers Intranet (mit
-- GRID-Konto) beitritt, braucht keinen Einlass.
create table if not exists public.meeting_lobby (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  name text not null,
  secret_hash text not null,
  status text not null default 'wartet' check (status in ('wartet', 'zugelassen', 'abgelehnt', 'drin')),
  last_seen_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz
);
create index if not exists meeting_lobby_waiting on public.meeting_lobby (meeting_id, status, last_seen_at);
alter table public.meeting_lobby enable row level security;

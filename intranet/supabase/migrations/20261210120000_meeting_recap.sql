-- Recap eines Calls: besprochene Themen mit Punkten, Entscheidungen, offene Fragen
alter table public.meeting_recordings add column if not exists recap jsonb;

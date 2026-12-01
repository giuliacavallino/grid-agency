-- Rechnungen in CC an eine zweite Adresse (z. B. Rechnungsabteilung als
-- Empfänger, Ansprechpartnerin in CC). Gilt für Versand, Serien und Mahnungen.
alter table public.customers add column if not exists billing_cc text;

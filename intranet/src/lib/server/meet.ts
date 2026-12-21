import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { CommunicationIdentityClient } from "@azure/communication-identity";
import { lastOccurrence, nextOccurrence, rhythmLabel, type Recurrence } from "@/lib/jourfix";
import { db, sb } from "./db";

// Video-Calls unter meet.grid-agency.de über Azure Communication Services
// (ACS): Termine bekommen einen Raum mit kurzem Code statt eines
// Teams-Links. Der Raum ist ein ACS-Gruppenanruf; die Zugangstoken stellt
// nur dieser Server aus, und nur für Räume, die es gibt und nicht abgelaufen
// sind. Ohne ACS_CONNECTION_STRING bleibt es bei Teams.

export const MEET_URL = (process.env.MEET_URL ?? "https://meet.grid-agency.de").replace(/\/$/, "");

/** Wie lange ein Raum nach dem Ende noch offen ist (für Verschiebungen) */
const GRACE_MS = 7 * 24 * 60 * 60_000;

/** Ohne verwechselbare Zeichen (0/o, 1/l/i) */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const CODE = /^[a-z2-9]{3}-[a-z2-9]{4}-[a-z2-9]{3}$/;

export class MeetError extends Error {
  constructor(message: string, readonly status = 404) {
    super(message);
  }
}

export const meetEnabled = () => !!process.env.ACS_CONNECTION_STRING;

export const meetUrl = (code: string) => `${MEET_URL}/${code}`;

export function newCode() {
  const chars = Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${chars.slice(0, 3)}-${chars.slice(3, 7)}-${chars.slice(7)}`;
}

/** Wozu der Raum gehört; daraus findet die Auswertung das Kundenprojekt */
export type RoomLink = { lead_id?: string | null; customer_id?: string | null; application_id?: string | null };

/** Legt einen Raum für einen Termin an und liefert dessen Link */
export async function createRoom(input: { title: string; start: number; minutes: number; host?: string; hostName?: string; link?: RoomLink; record?: boolean }) {
  const code = newCode();
  const { error } = await sb()
    .from("meetings")
    .insert({
      code,
      title: input.title,
      starts_at: new Date(input.start).toISOString(),
      ends_at: new Date(input.start + input.minutes * 60_000).toISOString(),
      host: input.host ?? null,
      host_name: input.hostName ?? null,
      // Nur bei „nicht aufzeichnen“ setzen; sonst gilt der Standard der Tabelle
      ...(input.record === false ? { record: false } : {}),
      ...input.link,
    });
  if (error) throw new Error(error.message);
  return { code, url: meetUrl(code) };
}

/** Raum nachträglich zuordnen (z. B. sobald der Lead feststeht) */
export async function linkRoom(code: string, link: RoomLink) {
  const { error } = await sb().from("meetings").update(link).eq("code", code);
  if (error) console.error(error);
}

/** Zusätze einer Jour-fixe-Serie im Feld recurrence (neben pattern/range) */
export type SeriesRecurrence = Recurrence & { video?: boolean; location?: string | null; attendees?: string[] };

type Room = {
  id: string;
  code: string;
  group_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  host_name: string | null;
  participants: { name: string; at: string }[] | null;
  recurrence: SeriesRecurrence | null;
  valid_until: string | null;
  /** false: Call wird nicht aufgezeichnet */
  record?: boolean | null;
  cancelled_at: string | null;
};

/** Bis wann der Raum offen ist (ms). Einzeltermin: Ende + 7 Tage.
 * Serie: valid_until + 7 Tage, ohne valid_until unbegrenzt; beendete Serie
 * (cancelled_at) nur bis valid_until, also ab dem Beenden zu. */
export function openUntil(room: Pick<Room, "ends_at" | "recurrence" | "valid_until" | "cancelled_at">) {
  if (!room.recurrence) return Date.parse(room.ends_at) + GRACE_MS;
  if (room.cancelled_at) return Date.parse(room.valid_until ?? room.cancelled_at);
  return room.valid_until ? Date.parse(room.valid_until) + GRACE_MS : Infinity;
}

async function room(code: string) {
  if (!CODE.test(code)) throw new MeetError("Diesen Link gibt es nicht.");
  const [data] = (await db().list("meetings", { code })) as unknown as Room[];
  if (!data) throw new MeetError("Diesen Link gibt es nicht.");
  // Jour fixe ohne Video-Call: Termin mit Ort, der Raum ist nicht in Gebrauch
  if (data.recurrence?.video === false) throw new MeetError("Diesen Link gibt es nicht.");
  if (openUntil({ ...data, recurrence: data.recurrence ?? null, valid_until: data.valid_until ?? null, cancelled_at: data.cancelled_at ?? null }) < Date.now()) {
    throw new MeetError("Dieser Call ist vorbei.", 410);
  }
  return data;
}

/** series: Rhythmus einer Jour-fixe-Serie, z. B. „Jeden Dienstag, 10:00“;
 * starts_at/ends_at sind dann der nächste (oder zuletzt der letzte) Termin. */
export type RoomView = { title: string; starts_at: string; ends_at: string; host_name: string | null; series?: string | null; record: boolean };

/** Nächster Termin einer Serie (bzw. der letzte, wenn keiner mehr kommt) */
export function seriesSlot(room: Pick<Room, "starts_at" | "ends_at" | "recurrence">, now = Date.now()) {
  const minutes = Math.round((Date.parse(room.ends_at) - Date.parse(room.starts_at)) / 60_000);
  if (!room.recurrence) return { start: Date.parse(room.starts_at), minutes };
  const start = nextOccurrence(room.recurrence, room.starts_at, now, minutes) ?? lastOccurrence(room.recurrence, room.starts_at) ?? Date.parse(room.starts_at);
  return { start, minutes };
}

/** Öffentliche Angaben zum Raum für die Vorschau vor dem Beitreten */
export async function roomView(code: string): Promise<RoomView> {
  const data = await room(code);
  const { title, host_name } = data;
  const record = data.record !== false;
  if (!data.recurrence) return { title, starts_at: data.starts_at, ends_at: data.ends_at, host_name, record };
  const { start, minutes } = seriesSlot(data);
  return {
    title,
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + minutes * 60_000).toISOString(),
    host_name,
    series: rhythmLabel(data.recurrence, data.starts_at),
    record,
  };
}

/** ID des Raums für die Aufnahme (wirft, wenn es ihn nicht gibt) */
export async function roomId(code: string) {
  return (await room(code)).id;
}

/** Einzeltermin verschoben: Zeit des Raums anpassen (Serien nicht) */
export async function moveRoom(code: string, start: number, minutes: number, title?: string) {
  const data = await room(code);
  if (data.recurrence) return;
  await sb()
    .from("meetings")
    .update({
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + minutes * 60_000).toISOString(),
      ...(title ? { title: title.slice(0, 200) } : {}),
    })
    .eq("id", data.id);
}

// ---------- Team-Geräte (Gastgeber*in auch über Outlook-Links) ----------

const DEVICE_DAYS = 180;
export const TEAM_HEADER = "x-grid-team";

/** Gerät einer Person aus dem Team merken; liefert das Token fürs Gerät */
export async function issueTeamDevice(email: string, name: string) {
  const token = randomBytes(32).toString("base64url");
  const { error } = await sb()
    .from("meet_team_devices")
    .insert({ token_hash: lobbyHash(token), email: email.toLowerCase(), name, expires_at: new Date(Date.now() + DEVICE_DAYS * 86_400_000).toISOString() });
  if (error) throw new Error(error.message);
  return token;
}

/** E-Mail und Name zum Geräte-Token (verlängert die Laufzeit bei Nutzung) */
export async function teamDevice(token: string) {
  if (!token || token.length < 20) return null;
  const hash = lobbyHash(token);
  const { data } = await sb().from("meet_team_devices").select("email,name,expires_at").eq("token_hash", hash).maybeSingle();
  if (!data || Date.parse(data.expires_at as string) < Date.now()) return null;
  await sb()
    .from("meet_team_devices")
    .update({ last_used_at: new Date().toISOString(), expires_at: new Date(Date.now() + DEVICE_DAYS * 86_400_000).toISOString() })
    .eq("token_hash", hash);
  return { email: data.email as string, name: (data.name as string | null) ?? (data.email as string) };
}

// ---------- Wartebereich ----------

/** So lange gilt jemand im Wartebereich als da (fragt alle 2 s nach) */
const LOBBY_SEEN_MS = 30_000;
const lobbyHash = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Externe Person klopft an: Eintrag im Wartebereich, Antwort mit Geheimnis
 * zum Nachfragen (lobbyStatus) */
export async function knock(code: string, name: string) {
  const data = await room(code);
  if (!meetEnabled()) throw new MeetError("Video-Calls sind gerade nicht verfügbar.", 503);
  const clean = name.trim().slice(0, 80);
  if (!clean) throw new MeetError("Bitte gib deinen Namen ein.", 400);
  const secret = randomBytes(24).toString("base64url");
  const { data: row, error } = await sb().from("meeting_lobby").insert({ meeting_id: data.id, name: clean, secret_hash: lobbyHash(secret) }).select("id").single();
  if (error) throw new Error(error.message);
  return { waiting: true as const, request_id: row.id as string, secret };
}

/** Gast fragt nach: wartet, abgelehnt oder (einmalig) der Zugang zum Call */
export async function lobbyStatus(code: string, id: string, secret: string) {
  const data = await room(code);
  const { data: row } = await sb().from("meeting_lobby").select("id,meeting_id,name,status,secret_hash").eq("id", id).maybeSingle();
  if (!row || row.meeting_id !== data.id || row.secret_hash !== lobbyHash(secret)) throw new MeetError("Anfrage nicht gefunden. Bitte erneut beitreten.", 404);
  if (row.status === "abgelehnt") return { status: "abgelehnt" as const };
  if (row.status === "wartet") {
    await sb().from("meeting_lobby").update({ last_seen_at: new Date().toISOString() }).eq("id", id);
    return { status: "wartet" as const };
  }
  // Zugelassen: Zugang genau einmal ausgeben
  const { data: taken } = await sb().from("meeting_lobby").update({ status: "drin" }).eq("id", id).eq("status", "zugelassen").select("id").maybeSingle();
  if (!taken) throw new MeetError("Bitte erneut beitreten.", 409);
  return { status: "zugelassen" as const, ...(await joinRoom(code, row.name as string)) };
}

/** Team: wer gerade im Wartebereich steht */
export async function lobbyList(code: string) {
  const data = await room(code);
  const { data: rows } = await sb()
    .from("meeting_lobby")
    .select("id,name,created_at")
    .eq("meeting_id", data.id)
    .eq("status", "wartet")
    .gt("last_seen_at", new Date(Date.now() - LOBBY_SEEN_MS).toISOString())
    .order("created_at");
  return (rows ?? []) as { id: string; name: string; created_at: string }[];
}

/** Team: annehmen oder ablehnen */
export async function lobbyDecide(code: string, id: string, admit: boolean, by: string) {
  const data = await room(code);
  await sb()
    .from("meeting_lobby")
    .update({ status: admit ? "zugelassen" : "abgelehnt", decided_by: by, decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("meeting_id", data.id)
    .eq("status", "wartet");
  return lobbyList(code);
}

/** Raum für die Aufnahme: ID und ob aufgezeichnet werden darf */
export async function recordingRoom(code: string) {
  const data = await room(code);
  return { id: data.id, record: data.record !== false };
}

/** Zugang zum Anruf: neue ACS-Identität mit VoIP-Token (4 Stunden). Der
 * Name kommt in die Teilnehmerliste (für die Auswertung des Transkripts). */
export async function joinRoom(code: string, name: string) {
  const { id, group_id, participants } = await room(code);
  if (!meetEnabled()) throw new MeetError("Video-Calls sind gerade nicht verfügbar.", 503);
  const clean = name.trim().slice(0, 80);
  if (clean && !(participants ?? []).some((p) => p.name === clean)) {
    await sb()
      .from("meetings")
      .update({ participants: [...(participants ?? []), { name: clean, at: new Date().toISOString() }] })
      .eq("id", id);
  }
  const client = new CommunicationIdentityClient(process.env.ACS_CONNECTION_STRING!);
  const { token, expiresOn } = await client.createUserAndToken(["voip"], { tokenExpiresInMinutes: 240 });
  return { token, expires_on: expiresOn.toISOString(), group_id };
}

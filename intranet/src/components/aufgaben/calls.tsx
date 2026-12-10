"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Bot, Check, ChevronDown, Copy, FileText, Mail, PenLine, RotateCcw, Trash2, Video, X } from "lucide-react";
import { DOMAIN } from "@/lib/config";
import { graphErrorMessage, graphFor } from "@/lib/graph";
import { useMe } from "@/components/access";
import { signatureHtml, textToHtml } from "@/components/sales/mail/signature";
import { cn as clsx } from "@/lib/cn";
import { api } from "@/lib/api";
import { revalidate, useRows } from "@/lib/data";
import type { TaskProject } from "@/lib/tasks";
import { Badge, Button, Empty, Select, Spinner, useToast } from "@/components/ui";
import { PageBar } from "@/components/sales/shell";

// Aufgaben → Aus Calls: Je aufgezeichnetem Call (meet.grid-agency.de)
// Zusammenfassung, Transkript und vorgeschlagene Aufgaben. Ein Klick
// übernimmt einen Vorschlag als To-do ins Kundenprojekt.

type Meeting = {
  id: string;
  title: string;
  starts_at: string;
  host_name: string | null;
  participants: { name: string }[] | null;
  recurrence: { attendees?: string[] } | null;
};
type FollowUp = { subject: string; body: string; created_at: string };
type Recording = {
  id: string;
  created_at: string;
  meeting_id: string;
  status: "laeuft" | "verarbeitung" | "fertig" | "fehler";
  error: string | null;
  duration_ms: number | null;
  chunks: unknown[] | null;
  transcript: { phrases?: { speaker: number | null; offset_ms: number; text: string }[] } | null;
  summary: string | null;
  follow_up: FollowUp | null;
  recap: { topics: { title: string; points: string[] }[]; decisions: string[]; open_questions: string[] } | null;
};
type Proposal = {
  id: string;
  recording_id: string;
  title: string;
  notes: string | null;
  owner: "grid" | "kunde";
  due_on: string | null;
  status: "vorschlag" | "uebernommen" | "verworfen";
  project_id: string | null;
  decided_by: string | null;
};

const dateTime = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dateShort = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "short" });
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")}`;

function ProposalRow({ proposal, projects, fixed }: { proposal: Proposal; projects: TaskProject[]; fixed?: string }) {
  const toast = useToast();
  const [project, setProject] = useState(fixed ?? proposal.project_id ?? "");
  const [busy, setBusy] = useState<"uebernehmen" | "agent" | "verwerfen" | null>(null);
  const open = proposal.status === "vorschlag";

  async function decide(action: "uebernehmen" | "verwerfen", agent = false) {
    setBusy(agent ? "agent" : action);
    try {
      const saved = await api<Proposal & { task_id?: string | null }>(`/api/aufgaben/vorschlaege/${proposal.id}`, { method: "POST", body: JSON.stringify({ action, project_id: project || undefined }) });
      // Übernommen und direkt an den Agenten: er bearbeitet das To-do sofort
      if (agent && saved.task_id) await api(`/api/aufgaben/agent/${saved.task_id}`, { method: "POST" });
      revalidate("/api/sales/meeting_tasks");
      if (action === "uebernehmen") {
        revalidate("/api/sales/tasks");
        toast(agent ? `„${proposal.title}“ an den Agenten übergeben` : `„${proposal.title}“ übernommen`);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Hat nicht geklappt", "error");
    }
    setBusy(null);
  }

  return (
    <li className={clsx("flex flex-col gap-3 rounded-2xl border border-snow/10 bg-surface p-4 md:flex-row md:items-start", !open && "opacity-60")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className={clsx("font-medium", proposal.status === "verworfen" && "line-through")}>{proposal.title}</p>
          <Badge color={proposal.owner === "kunde" ? "#4f5bd5" : "#fa7e1e"}>{proposal.owner === "kunde" ? "Kunde" : "GRID"}</Badge>
          {proposal.due_on && <Badge>bis {dateShort.format(new Date(`${proposal.due_on}T12:00:00`))}</Badge>}
        </div>
        {proposal.notes && <p className="mt-1 text-sm whitespace-pre-line text-snow/65">{proposal.notes}</p>}
        {!open && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-snow/50">
            {proposal.status === "uebernommen" ? <Check className="h-3.5 w-3.5 text-success" /> : <X className="h-3.5 w-3.5" />}
            {proposal.status === "uebernommen" ? `Übernommen${projects.find((p) => p.id === proposal.project_id) ? ` in ${projects.find((p) => p.id === proposal.project_id)!.name}` : ""}` : "Verworfen"}
            {proposal.decided_by && ` von ${proposal.decided_by}`}
          </p>
        )}
      </div>
      {open && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!fixed && <Select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Kunde" className="h-9 w-48">
            <option value="">Kunde wählen …</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>}
          {proposal.owner !== "kunde" && (
            <Button size="sm" variant="primary" icon={<Bot className="h-4 w-4" />} onClick={() => decide("uebernehmen", true)} disabled={!project || !!busy} loading={busy === "agent"} loadingText="Wird übergeben …">
              An Agent
            </Button>
          )}
          <Button size="sm" variant={proposal.owner === "kunde" ? "primary" : "secondary"} icon={<Check className="h-4 w-4" />} onClick={() => decide("uebernehmen")} disabled={!project || !!busy} loading={busy === "uebernehmen"} loadingText="Wird übernommen …">
            Übernehmen
          </Button>
          <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => decide("verwerfen")} disabled={!!busy} loading={busy === "verwerfen"} loadingText="…">
            Löschen
          </Button>
        </div>
      )}
    </li>
  );
}

/** Recap: besprochene Themen mit Punkten, Entscheidungen, offene Fragen */
function RecapView({ recap }: { recap: NonNullable<Recording["recap"]> }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="mt-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 text-sm font-medium text-snow/70 hover:text-snow" aria-expanded={open}>
        Themen ({recap.topics.length})
        <ChevronDown className={clsx("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-3 grid gap-3">
          {recap.topics.map((topic, i) => (
            <section key={i} className="rounded-2xl bg-snow/[0.04] px-4 py-3">
              <h3 className="text-sm font-semibold">{topic.title}</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-snow/75">
                {topic.points.map((point, j) => (
                  <li key={j}>{point}</li>
                ))}
              </ul>
            </section>
          ))}
          {[
            ["Entschieden", recap.decisions],
            ["Offen", recap.open_questions],
          ].map(([label, list]) =>
            (list as string[]).length ? (
              <section key={label as string} className="rounded-2xl border border-snow/10 px-4 py-3">
                <h3 className="text-sm font-semibold">{label as string}</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-snow/75">
                  {(list as string[]).map((point, j) => (
                    <li key={j}>{point}</li>
                  ))}
                </ul>
              </section>
            ) : null
          )}
        </div>
      )}
    </div>
  );
}

/** Follow-up-Mail an den Kunden: legt sie als Entwurf (mit Signatur) im
 * eigenen Outlook an, an die Kunden-Adressen aus der Einladung. Gesendet wird
 * erst nach dem Gegenlesen aus Outlook. */
function FollowUpBox({ recording, meeting }: { recording: Recording; meeting?: Meeting }) {
  const toast = useToast();
  const me = useMe();
  const [busy, setBusy] = useState<"write" | "draft" | null>(null);
  const [open, setOpen] = useState(false);
  const followUp = recording.follow_up;
  const to = (meeting?.recurrence?.attendees ?? []).filter((a) => !a.toLowerCase().endsWith(`@${DOMAIN}`));

  async function draft() {
    if (!followUp || !me.data) return;
    setBusy("draft");
    try {
      const mailbox = me.data.email;
      await graphFor(mailbox).saveDraft({ to, cc: [], subject: followUp.subject, body: `${textToHtml(followUp.body)}${signatureHtml(me.data.name || mailbox, mailbox)}`, html: true });
      toast(`Entwurf in deinem Outlook unter „Entwürfe“ angelegt${to.length ? ` (an ${to.join(", ")})` : ", Empfänger bitte ergänzen"}`);
    } catch (e) {
      toast(graphErrorMessage(e), "error");
    }
    setBusy(null);
  }

  async function write() {
    setBusy("write");
    try {
      await api<FollowUp>(`/api/aufgaben/aufnahmen/${recording.id}/follow-up`, { method: "POST" });
      revalidate("/api/sales/meeting_recordings");
      setOpen(true);
      toast("Recap und Follow-up-Mail neu erstellt");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Hat nicht geklappt", "error");
    }
    setBusy(null);
  }

  if (!followUp) {
    return (
      <div className="mt-4">
        <Button size="sm" icon={<PenLine className="h-4 w-4" />} onClick={write} loading={busy === "write"} loadingText="Wird geschrieben …">
          Recap und Follow-up-Mail erstellen
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-4 rounded-2xl border border-snow/10 bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Mail className="h-4 w-4 text-snow/60" />
        <button type="button" onClick={() => setOpen((v) => !v)} className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:text-snow" aria-expanded={open}>
          Follow-up: {followUp.subject}
        </button>
        <Button size="sm" variant="primary" icon={<Mail className="h-4 w-4" />} onClick={draft} loading={busy === "draft"} loadingText="Wird angelegt …" disabled={!me.data || busy !== null}>
          Entwurf in Outlook
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<Copy className="h-4 w-4" />}
          aria-label="Text kopieren"
          onClick={() => navigator.clipboard.writeText(`${followUp.subject}\n\n${followUp.body}`).then(() => toast("Kopiert"))}
        />
        <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={write} loading={busy === "write"} loadingText="…" disabled={busy !== null} aria-label="Recap neu erstellen" title="Recap und Follow-up aus dem Transkript neu erstellen (Aufgaben bleiben)" />
      </div>
      {open && <p className="mt-3 text-sm whitespace-pre-line text-snow/75">{followUp.body}</p>}
    </div>
  );
}

function RecordingCard({ recording, meeting, proposals, projects, fixed }: { recording: Recording; meeting?: Meeting; proposals: Proposal[]; projects: TaskProject[]; fixed?: string }) {
  const toast = useToast();
  const [retrying, setRetrying] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const phrases = recording.transcript?.phrases ?? [];
  const open = proposals.filter((p) => p.status === "vorschlag");

  async function retry() {
    setRetrying(true);
    try {
      await api(`/api/aufgaben/aufnahmen/${recording.id}`, { method: "POST" });
      revalidate("/api/sales/meeting_recordings");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Hat nicht geklappt", "error");
    }
    setRetrying(false);
  }

  return (
    <section className="rounded-3xl border border-snow/10 bg-panel p-5">
      <header className="flex flex-wrap items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-snow/[0.08]">
          <Video className="h-5 w-5 text-snow/70" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-medium">{meeting?.title ?? "Call"}</h2>
          <p className="text-[13px] text-snow/55">
            {dateTime.format(new Date(meeting?.starts_at ?? recording.created_at))} Uhr
            {recording.duration_ms ? ` · ${Math.max(1, Math.round(recording.duration_ms / 60_000))} Min.` : ""}
            {meeting?.participants?.length ? ` · ${meeting.participants.map((p) => p.name).join(", ")}` : ""}
          </p>
        </div>
        {recording.status === "laeuft" && <Badge color="#d62976">Aufnahme läuft</Badge>}
        {recording.status === "verarbeitung" && (
          <span className="inline-flex items-center gap-1.5 text-xs text-snow/60">
            <Spinner className="h-3.5 w-3.5" /> Wird ausgewertet …
          </span>
        )}
        {recording.status === "fertig" && open.length > 0 && <Badge color="#fa7e1e">{open.length} offen</Badge>}
      </header>

      {recording.status === "fehler" && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-error/10 px-4 py-3 text-sm text-error">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{recording.error ?? "Auswertung fehlgeschlagen"}</span>
          {recording.chunks && (
            <Button size="sm" variant="secondary" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={retry} loading={retrying} loadingText="Wird gestartet …">
              Erneut versuchen
            </Button>
          )}
        </div>
      )}

      {recording.summary && <p className="mt-4 text-[15px] leading-relaxed text-snow/80">{recording.summary}</p>}
      {recording.recap && <RecapView recap={recording.recap} />}
      {recording.status === "fertig" && recording.summary && <FollowUpBox recording={recording} meeting={meeting} />}

      {/* Verworfene verschwinden (bleiben nur gespeichert, damit sie nicht wiederkommen) */}
      {proposals.some((p) => p.status !== "verworfen") && (
        <ul className="mt-4 flex flex-col gap-2">
          {proposals.filter((p) => p.status !== "verworfen").map((p) => (
            <ProposalRow key={p.id} proposal={p} projects={projects} fixed={fixed} />
          ))}
        </ul>
      )}
      {recording.status === "fertig" && proposals.length === 0 && <p className="mt-4 text-sm text-snow/50">Keine Aufgaben erkannt.</p>}

      {phrases.length > 0 && (
        <div className="mt-4">
          <button type="button" onClick={() => setShowTranscript((v) => !v)} className="inline-flex items-center gap-1.5 text-sm text-snow/60 hover:text-snow" aria-expanded={showTranscript}>
            <FileText className="h-4 w-4" /> Transkript
            <ChevronDown className={clsx("h-4 w-4 transition-transform", showTranscript && "rotate-180")} />
          </button>
          {showTranscript && (
            <ol className="mt-3 max-h-96 space-y-2 overflow-y-auto rounded-2xl bg-snow/[0.04] p-4 text-sm">
              {phrases.map((p, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-10 shrink-0 text-right text-xs text-snow/40 tabular-nums">{clock(p.offset_ms)}</span>
                  <span className="w-20 shrink-0 text-xs font-medium text-snow/55">{p.speaker ? `Sprecher ${p.speaker}` : "–"}</span>
                  <span className="min-w-0 flex-1 text-snow/80">{p.text}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

/** Alle Calls (Aufgaben → Aus Calls) oder nur die eines Kunden (Kundenakte) */
export function CallResults({ projectId, header }: { projectId?: string; header?: React.ReactNode } = {}) {
  const recordings = useRows<Recording>("meeting_recordings");
  const proposals = useRows<Proposal>("meeting_tasks");
  const meetings = useRows<Meeting>("meetings");
  const projects = useRows<TaskProject>("task_projects");
  const active = useMemo(() => (projects.data ?? []).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name, "de")), [projects.data]);
  const byMeeting = useMemo(() => new Map((meetings.data ?? []).map((m) => [m.id, m])), [meetings.data]);
  const relevant = (proposals.data ?? []).filter((p) => !projectId || p.project_id === projectId);
  const openCount = relevant.filter((p) => p.status === "vorschlag").length;
  const shown = (recordings.data ?? []).filter((r) => !projectId || relevant.some((p) => p.recording_id === r.id));
  const error = recordings.error ?? proposals.error ?? meetings.error;

  return (
    <div className="flex h-full flex-col">
      {header ?? <PageBar title="Aus Calls" meta={proposals.data && `${openCount} ${openCount === 1 ? "Vorschlag" : "Vorschläge"} offen`} />}
      {error ? (
        <Empty title="Calls konnten nicht geladen werden" text={error.message} />
      ) : recordings.loading || proposals.loading ? (
        <div className="grid flex-1 place-items-center">
          <Spinner />
        </div>
      ) : !shown.length ? (
        <Empty
          icon={<Video className="h-8 w-8" />}
          title="Noch keine Calls ausgewertet"
          text="Calls unter meet.grid-agency.de werden aufgezeichnet und transkribiert. Danach stehen hier Zusammenfassung und vorgeschlagene Aufgaben zur Freigabe."
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4 pb-10 md:p-6">
            {shown.map((r) => (
              <RecordingCard
                key={r.id}
                recording={r}
                meeting={byMeeting.get(r.meeting_id)}
                proposals={relevant.filter((p) => p.recording_id === r.id)}
                projects={active}
                fixed={projectId}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

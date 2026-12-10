import { requireUser } from "@/lib/server/auth";
import { getMember } from "@/lib/server/members";
import { joinRoom, knock, MeetError, roomView } from "@/lib/server/meet";
import { recordingEnabled } from "@/lib/server/meet-recording";

// Öffentliche API der Video-Calls (meet.grid-agency.de/…). Zugang nur über
// den Code aus dem Link; keine Anmeldung.

type Context = { params: Promise<{ code: string }> };

const headers = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  if (error instanceof MeetError) return Response.json({ error: error.message }, { status: error.status, headers });
  console.error(error);
  return Response.json({ error: "Da ist etwas schiefgelaufen. Bitte versuch es erneut." }, { status: 500, headers });
}

export async function GET(_request: Request, { params }: Context) {
  const { code } = await params;
  try {
    // recording: Hinweis zur Aufzeichnung unter „Jetzt beitreten“
    const view = await roomView(code);
    return Response.json({ ...view, recording: recordingEnabled() && view.record }, { headers });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { code } = await params;
  const body = (await request.json().catch(() => ({}))) as { name?: string };
  try {
    // GRID-Team (übers Intranet angemeldet): direkt in den Call; alle anderen
    // klopfen an und warten, bis jemand aus dem Team sie annimmt
    const member = await requireUser(request)
      .then((token) => getMember(token.email))
      .catch(() => null);
    if (member) return Response.json({ ...(await joinRoom(code, String(body.name ?? ""))), host: true }, { headers });
    return Response.json(await knock(code, String(body.name ?? "")), { headers });
  } catch (error) {
    return fail(error);
  }
}

import { lobbyDecide, lobbyList, MeetError } from "@/lib/server/meet";
import { meetTeamUser } from "@/lib/server/meet-team";

// Wartebereich eines Calls fürs Team: wer anklopft, annehmen oder ablehnen.
// Nur fürs GRID-Team (Intranet-Konto oder verbundenes Gerät).

type Context = { params: Promise<{ code: string }> };
const headers = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  if (error instanceof MeetError) return Response.json({ error: error.message }, { status: error.status, headers });
  throw error;
}

export async function GET(request: Request, { params }: Context) {
  const { code } = await params;
  if (!(await meetTeamUser(request))) return Response.json({ error: "Nur fürs GRID-Team" }, { status: 401, headers });
  try {
    return Response.json(await lobbyList(code), { headers });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { code } = await params;
  const user = await meetTeamUser(request);
  if (!user) return Response.json({ error: "Nur fürs GRID-Team" }, { status: 401, headers });
  const body = (await request.json().catch(() => ({}))) as { id?: string; admit?: boolean };
  if (!body.id) return Response.json({ error: "id fehlt" }, { status: 400, headers });
  try {
    return Response.json(await lobbyDecide(code, body.id, body.admit === true, user.name), { headers });
  } catch (error) {
    return fail(error);
  }
}

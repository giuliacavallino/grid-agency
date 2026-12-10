import { withUser } from "@/lib/server/auth";
import { lobbyDecide, lobbyList, MeetError } from "@/lib/server/meet";

// Wartebereich eines Calls fürs Team: wer anklopft, annehmen oder ablehnen.
// Nur mit GRID-Konto (Intranet).

type Context = { params: Promise<{ code: string }> };
const headers = { "Cache-Control": "no-store" };

const fail = (error: unknown) => {
  if (error instanceof MeetError) return Response.json({ error: error.message }, { status: error.status, headers });
  throw error;
};

export const GET = withUser(async (_user, _request, { params }: Context) => {
  const { code } = await params;
  try {
    return Response.json(await lobbyList(code), { headers });
  } catch (error) {
    return fail(error);
  }
});

export const POST = withUser(async (user, request, { params }: Context) => {
  const { code } = await params;
  const body = (await request.json().catch(() => ({}))) as { id?: string; admit?: boolean };
  if (!body.id) return Response.json({ error: "id fehlt" }, { status: 400 });
  try {
    return Response.json(await lobbyDecide(code, body.id, body.admit === true, user.name), { headers });
  } catch (error) {
    return fail(error);
  }
});

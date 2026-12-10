import { lobbyStatus, MeetError } from "@/lib/server/meet";

// Gast im Wartebereich fragt nach (?secret=…): wartet, abgelehnt oder Zugang

type Context = { params: Promise<{ code: string; id: string }> };
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request, { params }: Context) {
  const { code, id } = await params;
  try {
    return Response.json(await lobbyStatus(code, id, new URL(request.url).searchParams.get("secret") ?? ""), { headers });
  } catch (error) {
    if (error instanceof MeetError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error(error);
    return Response.json({ error: "Da ist etwas schiefgelaufen." }, { status: 500, headers });
  }
}

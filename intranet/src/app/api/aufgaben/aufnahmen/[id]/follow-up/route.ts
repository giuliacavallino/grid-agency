import { withUser } from "@/lib/server/auth";
import { rewriteRecap } from "@/lib/server/meet-recording";

// Recap (Themen, Zusammenfassung) und Follow-up-Mail zu einem Call aus dem
// gespeicherten Transkript neu schreiben; Aufgaben bleiben

type Context = { params: Promise<{ id: string }> };

export const maxDuration = 300;

export const POST = withUser(async (_user, _request, { params }: Context) => {
  const { id } = await params;
  try {
    return Response.json(await rewriteRecap(id));
  } catch (error) {
    console.error(error);
    return Response.json({ error: (error as Error).message.slice(0, 300) }, { status: 400 });
  }
}, ["aufgaben"]);

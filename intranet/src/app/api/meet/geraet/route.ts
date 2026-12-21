import { withUser } from "@/lib/server/auth";
import { issueTeamDevice } from "@/lib/server/meet";

/** Dieses Gerät für GRID Meet als Team verbinden: Token fürs Gerät */
export const POST = withUser(async (user) => Response.json({ token: await issueTeamDevice(user.email, user.name) }, { headers: { "Cache-Control": "no-store" } }));

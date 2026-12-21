import "server-only";
import { requireUser } from "./auth";
import { teamDevice, TEAM_HEADER } from "./meet";
import { getMember } from "./members";

/** Gehört die Anfrage zum GRID-Team? Über das Intranet (Microsoft-Konto)
 * oder ein verbundenes Gerät (Header x-grid-team, z. B. über Outlook-Links). */
export async function meetTeamUser(request: Request): Promise<{ email: string; name: string } | null> {
  const viaLogin = await requireUser(request)
    .then((token) => getMember(token.email))
    .catch(() => null);
  if (viaLogin) return { email: viaLogin.email, name: viaLogin.name || viaLogin.email };
  const device = await teamDevice(request.headers.get(TEAM_HEADER) ?? "").catch(() => null);
  if (!device) return null;
  // Nur solange das Konto im Intranet aktiv ist
  const member = await getMember(device.email);
  return member ? { email: member.email, name: member.name || device.name } : null;
}

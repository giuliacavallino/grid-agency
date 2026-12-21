import type { Metadata } from "next";
import { RequireAuth } from "@/components/login";
import { ConnectMeetDevice } from "@/components/meet/connect-device";

export const metadata: Metadata = { title: "GRID Meet verbinden", robots: { index: false, follow: false } };

/** Einmal pro Gerät: GRID Meet erkennt das Team danach auch über Outlook-Links */
export default function MeetVerbindenPage() {
  return (
    <RequireAuth>
      <ConnectMeetDevice />
    </RequireAuth>
  );
}

"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { api } from "@/lib/api";

// Holt fürs angemeldete Team-Konto ein Geräte-Token und gibt es an
// meet.grid-agency.de weiter (im #-Teil der Adresse, geht nicht an Server).

export function ConnectMeetDevice() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code") ?? "";
    const safeCode = /^[a-z2-9]{3}-[a-z2-9]{4}-[a-z2-9]{3}$/.test(code) ? code : "";
    api<{ token: string }>("/api/meet/geraet", { method: "POST" })
      .then(({ token }) => {
        const meet = window.location.hostname.startsWith("intranet.") ? window.location.origin.replace("//intranet.", "//meet.") : `${window.location.origin}/m`;
        window.location.replace(`${meet}/${safeCode}#team=${encodeURIComponent(token)}`);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-6 text-center">
      {error ? (
        <p className="text-sm text-error">{error}</p>
      ) : (
        <p className="inline-flex items-center gap-2 text-sm text-snow/70">
          <LoaderCircle className="h-4 w-4 animate-spin" /> Gerät wird mit GRID Meet verbunden …
        </p>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RemoteParticipant } from "@azure/communication-calling";
import { MicOff } from "lucide-react";
import { cn as clsx } from "@/lib/cn";
import { Avatar } from "@/components/ui";

// Mini-Fenster wie bei Google Meet und Teams: schwebt über allen Programmen
// (Document Picture-in-Picture, Chrome und Edge), damit man beim Präsentieren
// die anderen im Call weiter sieht. Inhalt ist ein React-Portal in das
// Fenster; die Styles der Seite werden hineinkopiert.

type PipApi = { requestWindow: (options?: { width?: number; height?: number }) => Promise<Window> };
const pipApi = () => (typeof window !== "undefined" ? (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture : undefined);
export const pipSupported = () => !!pipApi();

function copyStyles(target: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = target.createElement("style");
      style.textContent = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join("\n");
      target.head.appendChild(style);
    } catch {
      if (!sheet.href) continue;
      const link = target.createElement("link");
      link.rel = "stylesheet";
      link.href = sheet.href;
      target.head.appendChild(link);
    }
  }
  // Hell/Dunkel und Schrift wie auf der Seite
  target.documentElement.className = document.documentElement.className;
  for (const { name, value } of Array.from(document.documentElement.attributes)) if (name.startsWith("data-")) target.documentElement.setAttribute(name, value);
  target.body.className = document.body.className;
}

/** Fenster öffnen/schließen; open() braucht einen Klick (Nutzeraktion) */
export function usePip() {
  const [win, setWin] = useState<Window | null>(null);
  const open = useCallback(async () => {
    const api = pipApi();
    if (!api) return false;
    try {
      const next = await api.requestWindow({ width: 300, height: 420 });
      copyStyles(next.document);
      next.document.title = "GRID Meet";
      next.addEventListener("pagehide", () => setWin(null), { once: true });
      setWin(next);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }, []);
  const close = useCallback(() => {
    setWin((current) => {
      current?.close();
      return null;
    });
  }, []);
  // Beim Verlassen des Calls mit schließen
  useEffect(() => () => win?.close(), [win]);
  return { win, open, close };
}

function PipTile({ participant }: { participant: RemoteParticipant }) {
  const ref = useRef<HTMLVideoElement>(null);
  const name = participant.displayName || "Gast";
  const video = participant.videoStreams.find((s) => s.mediaStreamType === "Video" && s.isAvailable);

  useEffect(() => {
    let stop = false;
    const element = ref.current;
    if (!video || !element) return;
    video
      .getMediaStream()
      .then((stream) => {
        if (stop) return;
        element.srcObject = stream;
        void element.play().catch(() => {});
      })
      .catch((error) => console.error(error));
    return () => {
      stop = true;
      element.srcObject = null;
    };
  }, [video]);

  return (
    <div className={clsx("relative min-h-0 flex-1 overflow-hidden rounded-xl bg-surface ring-2 ring-transparent", participant.isSpeaking && "ring-success")}>
      {video ? (
        <video ref={ref} muted playsInline autoPlay className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0 grid place-items-center">
          <Avatar name={name} className="h-12 w-12 text-base" />
        </div>
      )}
      <span className="absolute bottom-1.5 left-1.5 inline-flex max-w-[calc(100%-0.75rem)] items-center gap-1 truncate rounded-full bg-sky/75 px-2 py-0.5 text-[11px] font-medium text-snow backdrop-blur">
        {participant.isMuted && <MicOff className="h-3 w-3 shrink-0" aria-label="stumm" />}
        {name}
      </span>
    </div>
  );
}

/** Inhalt des Mini-Fensters: alle anderen im Call untereinander */
export function PipView({ win, people, onBack }: { win: Window; people: RemoteParticipant[]; onBack: () => void }) {
  return createPortal(
    <div className="flex h-screen flex-col gap-2 bg-sky p-2 text-snow">
      {people.length ? (
        people.slice(0, 6).map((p, i) => <PipTile key={`${p.displayName}-${i}`} participant={p} />)
      ) : (
        <p className="grid flex-1 place-items-center text-center text-xs text-snow/60">Noch niemand im Call</p>
      )}
      <button type="button" onClick={onBack} className="h-8 shrink-0 rounded-full bg-snow/10 text-xs font-medium hover:bg-snow/15">
        Zurück zum Call
      </button>
    </div>,
    win.document.body
  );
}

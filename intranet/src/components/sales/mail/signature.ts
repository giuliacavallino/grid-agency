// Vorbelegter Klartext und Standard-Signatur für Mails aus dem Intranet
// (Verfassen-Fenster, Follow-up-Entwürfe nach Calls)

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const BULLET = /^\s*[*•–-]\s+/;

/** Ein Absatz: Zeilen mit „* “ (oder •, –, -) werden eine Aufzählung */
function paragraph(block: string) {
  const lines = block.split("\n");
  const out: string[] = [];
  let list: string[] = [];
  let text: string[] = [];
  const flushText = () => {
    if (text.length) out.push(`<p>${text.map(escape).join("<br>")}</p>`);
    text = [];
  };
  const flushList = () => {
    if (list.length) out.push(`<ul>${list.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const line of lines) {
    if (BULLET.test(line)) {
      flushText();
      list.push(line.replace(BULLET, ""));
    } else {
      flushList();
      if (line.trim()) text.push(line);
    }
  }
  flushText();
  flushList();
  return out.join("");
}

/** Klartext (z. B. Absage aus der Pipeline, Follow-up) als Absätze, Listen mit „* “ */
export const textToHtml = (text?: string) =>
  (text ?? "")
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `${paragraph(p)}<p><br></p>`)
    .join("");

export function signatureHtml(name: string, mailbox: string) {
  return `<p style="margin:16px 0 0">Beste Grüße<br><strong>${escape(name)}</strong><br>GRID AGENCY · <a href="https://grid-agency.de">grid-agency.de</a><br><span style="color:#6b665f">${escape(mailbox)}</span></p>`;
}

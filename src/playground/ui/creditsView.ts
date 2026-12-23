import { CREDITS, creditsHtml, type CreditPart } from "./credits";

export { CREDITS };

/** Every part of the credits under its heading (credits.html). */
export function showCredits(at: HTMLElement): void {
  for (const part of CREDITS) showCredit(part, at);
}

/** One part of them under its heading (the menu shows them one at a time), its CREDITS.md fetched from beside the files it's about. */
export function showCredit(part: CreditPart, at: HTMLElement): void {
  const s = document.createElement("section"), h = document.createElement("h2"), body = document.createElement("div");
  h.textContent = part.title;
  s.append(h, body);
  at.append(s);
  if (part.text) body.innerHTML = creditsHtml(part.text);
  if (!part.folder) return;
  const url = `${import.meta.env.BASE_URL}assets/${part.folder}/CREDITS.md`;
  fetch(url).then(r => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then(t => { body.innerHTML = creditsHtml(t); }).catch(() => {
    const a = document.createElement("a");
    a.href = url;
    a.textContent = "These credits didn't load: open them here";
    body.append(a);
  });
}

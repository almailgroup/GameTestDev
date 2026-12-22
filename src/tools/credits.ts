import { CREDITS, creditsHtml } from "../playground/ui/credits";

/** credits.html: every part under its heading, its CREDITS.md fetched from beside the files it's about */
const at = document.getElementById("credits")!;
for (const part of CREDITS) {
  const s = document.createElement("section"), h = document.createElement("h2"), body = document.createElement("div");
  h.textContent = part.title;
  s.append(h, body);
  at.append(s);
  if (part.text) body.innerHTML = creditsHtml(part.text);
  if (part.folder) {
    const url = `${import.meta.env.BASE_URL}assets/${part.folder}/CREDITS.md`;
    fetch(url).then(r => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then(t => { body.innerHTML = creditsHtml(t); }).catch(() => {
      const a = document.createElement("a");
      a.href = url;
      a.textContent = "These credits didn't load: open them here";
      body.append(a);
    });
  }
}

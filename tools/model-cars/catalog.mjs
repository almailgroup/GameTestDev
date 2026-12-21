// The catalog (src/world/traffic/catalog.json) and the credits written from it (public/assets/vehicles/CREDITS.md).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Sketchfab's licences: which allow a changed copy to be shared (and on what terms) */
const LICENCES = {
  cc0: { name: "CC0 1.0 (public domain)", url: "https://creativecommons.org/publicdomain/zero/1.0/", ok: true },
  by: { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/", ok: true },
  "by-sa": { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/", ok: true, sa: true },
  "by-nc": { name: "CC BY-NC 4.0", url: "https://creativecommons.org/licenses/by-nc/4.0/", ok: true, nc: true },
  "by-nc-sa": { name: "CC BY-NC-SA 4.0", url: "https://creativecommons.org/licenses/by-nc-sa/4.0/", ok: true, nc: true, sa: true },
  // (no changed copies may be shared: this tool changes every model)
  "by-nd": { name: "CC BY-ND 4.0", ok: false },
  "by-nc-nd": { name: "CC BY-NC-ND 4.0", ok: false },
  // (Sketchfab's own: for the buyer's use only, not to be shared; editorial: news only)
  st: { name: "Sketchfab Standard", ok: false },
  ed: { name: "Sketchfab Editorial", ok: false },
};

/** a model's licence, by its page's: { slug, name, url, ok (may be shared changed), nc, sa } */
export function licenceOf(meta) {
  const l = meta.license ?? {};
  const slug = String(l.slug ?? "").toLowerCase() || guessSlug(l.label ?? l.fullName ?? "");
  const known = LICENCES[slug];
  if (!known) return { slug: slug || "unknown", name: l.label ?? "unknown", url: l.url ?? null, ok: false, nc: false, sa: false };
  return { slug, name: known.name, url: known.url ?? l.url ?? null, ok: known.ok, nc: !!known.nc, sa: !!known.sa };
}

function guessSlug(label) {
  const t = label.toLowerCase();
  if (/standard/.test(t)) return "st";
  if (/editorial/.test(t)) return "ed";
  if (/cc0|public domain/.test(t)) return "cc0";
  if (!/attribution/.test(t)) return "";
  return ["by", /noncommercial/.test(t) && "nc", /noderiv/.test(t) && "nd", /sharealike/.test(t) && "sa"].filter(Boolean).join("-");
}

export function readCatalog(file) {
  const f = file;
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : { about: ABOUT, models: [] };
}

const ABOUT = "The game's vehicles (each from a model on Sketchfab: see CREDITS.md). Written by tools/build-model-cars.mjs; read by src/world/traffic/catalog.ts. category: suv | luxury_suv | pickup | sedan | hatchback | coupe | van | taxi | bus | truck | motorbike; weight: its share of its kind's traffic; recolour: whether the traffic may paint it other colours; specs: the real vehicle's (kW, Nm, kg, m, km/h, s).";

export function writeCatalog(file, cat) {
  cat.about = ABOUT;
  const order = ["suv", "luxury_suv", "pickup", "sedan", "hatchback", "coupe", "van", "taxi", "bus", "truck", "motorbike"];
  cat.models.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.id.localeCompare(b.id));
  // (one model a line's too long to read; one field a line, the arrays of numbers kept on one)
  const json = JSON.stringify(cat, null, 2).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (_, a) => `[${a.split(/,\s*/).join(", ")}]`);
  writeFileSync(file, json + "\n");
}

/** CREDITS.md, from the catalog */
export function writeCredits(dir, cat) {
  const L = [];
  L.push("# Vehicle models: credits", "");
  L.push("Every vehicle in this folder is made from a model published on Sketchfab, listed in the catalog", "(`src/world/traffic/catalog.json`) and built by `tools/build-model-cars.mjs` (the Cybertruck by `tools/build-vehicles.mjs`). Each is", "changed: rescaled to its real size and moved into the game's frame; simplified; faces never seen", "(the engine, the suspension, hidden inside faces) left out; the makers' badges, logos and lettering", "taken out or painted over; its pictures made smaller (WebP); the driver's door, the steering wheel", "and a wheel made separate pieces, and cheaper versions of its outside added for the traffic far off.", "");
  const nc = cat.models.filter(m => m.licence?.nonCommercial);
  if (nc.length) {
    L.push(`**Non-commercial models.** ${nc.length} of these models are under a NonCommercial licence (CC BY-NC or`, "CC BY-NC-SA): they, and the files made from them, may be used for non-commercial purposes only. If", "this game is ever sold, carries ads or earns money in any other way, those models have to come out", "of it (`catalog.json`'s `licence.nonCommercial`). The ShareAlike ones' files here are shared under", "the same licence as their model. The game's text calls each vehicle by its kind (\"full-size", "pickup\"), not by its maker's name.", "");
  }
  L.push("| File | Kind | Credit |", "|---|---|---|");
  for (const m of [...cat.models].sort((a, b) => a.id.localeCompare(b.id))) {
    const l = m.licence ?? {};
    const lic = l.url ? `[${l.name}](${l.url})` : l.name;
    const flags = [l.nonCommercial && "**Non-commercial use only.**", l.shareAlike && `This changed copy is shared under the same licence, ${l.name}.`].filter(Boolean).join(" ");
    const tris = m.sourceTriangles ? ` Simplified from about ${Math.round(m.sourceTriangles / 1000)},000 triangles to ${Math.round((m.triangles?.["near.body"] ?? 0) / 1000)},000 near (${Math.round((m.triangles?.["lod.body"] ?? 0) / 1000)},000, ${Math.round((m.triangles?.["mid.body"] ?? 0) / 1000)},000 and ${Math.round((m.triangles?.["far.body"] ?? 0) / 100) / 10},000 further off).` : "";
    L.push(`| \`${m.file}\`${m.phone ? `, \`${m.phone}\`` : ""} | ${m.category} | "${m.title}" (<${m.source}>) by [${m.author}](${m.authorUrl}), licensed under ${lic}. ${flags}${tris}${m.note ? ` ${m.note}` : ""} |`);
  }
  L.push("");
  writeFileSync(join(dir, "CREDITS.md"), L.join("\n"));
}

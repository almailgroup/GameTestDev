// The catalog and the credits written from it (public/assets/vehicles/CREDITS.md). It's kept in two:
// what the game needs (src/world/traffic/catalog.json: it goes out with the game's code), and the rest,
// which only these tools and the credits need (tools/model-cars/models.json: each model's page, author
// and licence, what it was built from, its files' sizes). Here they're read as one and written apart.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { forGame } from "./handling.mjs";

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

/** the tools' side of the catalog */
const SIDE = join(dirname(fileURLToPath(import.meta.url)), "models.json");
/** what the game reads of a model (src/world/traffic/catalog.ts says what each is) */
const GAME = ["id", "file", "phone", "lods", "v", "format", "category", "weight", "recolour", "label", "specs", "size", "wheelbase", "wheel", "wheels", "steer", "door"];

/** The catalog, each model with both sides of what's known of it. */
export function readCatalog(file) {
  if (!existsSync(file)) return { about: ABOUT, models: [] };
  const cat = JSON.parse(readFileSync(file, "utf8")), side = existsSync(SIDE) ? JSON.parse(readFileSync(SIDE, "utf8")).models : {};
  return { ...cat, models: cat.models.map(m => ({ ...m, ...side[m.id] })) };
}

/**
 * Whom the model's page thanks, as its maker wrote it: the lines "Credits: …" and "Based on …" (or
 * "Model from …") of its description, as plain text.
 */
export function thanksIn(description) {
  return String(description ?? "").split(/\r?\n/).map(l => l.replace(/[*`<>|[\]\\]/g, "").trim())
    .filter(l => l.length < 200 && /^(credits?\s*:|based on\b|model from\b)/i.test(l));
}

const ABOUT = "The game's vehicles (catalog.ts), by tools/build-model-cars.mjs; the rest of each: tools/model-cars/models.json.";

/** where the models' files are */
const FILES = join(dirname(fileURLToPath(import.meta.url)), "../../public/assets/vehicles");
/** a short mark of a file's bytes, for its address (`?v=`): changed with it, so no browser puts an old one it kept with new code */
export const versionOf = path => createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 6);

export function writeCatalog(file, cat, files = FILES) {
  cat.about = ABOUT;
  // (each model's files' marks, in one word: its near file's, its phone's, its traffic's)
  for (const m of cat.models) m.v = ["file", "phone", "lods"].map(k => (m[k] && existsSync(join(files, m[k])) ? versionOf(join(files, m[k])) : "")).join(" ").trim();
  const order = ["suv", "luxury_suv", "pickup", "sedan", "hatchback", "coupe", "van", "taxi", "bus", "truck", "motorbike"];
  cat.models.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.id.localeCompare(b.id));
  // (one model a line's too long to read; one field a line, the arrays of numbers kept on one)
  const text = v => JSON.stringify(v, null, 2).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (_, a) => `[${a.split(/,\s*/).join(", ")}]`) + "\n";
  // (how it handles: only the numbers it's driven by, on one line; what it's like in words and its road
  // tests are in handling.mjs, for the tests and docs/car-physics.md)
  const lines = [];
  const handled = m => m.specs?.handling ? { ...m, specs: { ...m.specs, handling: `@${lines.push(JSON.stringify(forGame(m.specs.handling))) - 1}@` } } : m;
  const unfold = t => t.replace(/"@(\d+)@"/g, (_, i) => lines[+i]);
  const pick = (m, ours) => Object.fromEntries(Object.entries(m).filter(([k]) => GAME.includes(k) === ours));
  writeFileSync(file, unfold(text({ ...cat, models: cat.models.map(m => pick(handled(m), true)) })));
  writeFileSync(SIDE, text({ about: "What the tools and the credits need of each vehicle and the game doesn't (the game's: src/world/traffic/catalog.json). Written by tools/build-model-cars.mjs.", models: Object.fromEntries(cat.models.map(m => [m.id, pick(m, false)])) }));
}

/** CREDITS.md, from the catalog */
export function writeCredits(dir, cat) {
  const L = [];
  L.push("# Vehicle models: credits", "");
  L.push("Every vehicle in this folder is made from a model published on Sketchfab, listed in the catalog", "(`src/world/traffic/catalog.json`, `tools/model-cars/models.json`) and built by `tools/build-model-cars.mjs` (the Cybertruck by `tools/build-vehicles.mjs`). Each is", "changed: rescaled to its real size and moved into the game's frame; simplified; faces never seen", "(the engine, the suspension, hidden inside faces) left out; the makers' badges, logos and lettering", "taken out or painted over; its pictures made smaller (WebP); the driver's door, the steering wheel", "and a wheel made separate pieces, and cheaper versions of its outside added for the traffic far off.", "");
  const nc = cat.models.filter(m => m.licence?.nonCommercial);
  if (nc.length) {
    L.push(`**Non-commercial models.** ${nc.length} of these models are under a NonCommercial licence (CC BY-NC or`, "CC BY-NC-SA): they, and the files made from them, may be used for non-commercial purposes only. If", "this game is ever sold, carries ads or earns money in any other way, those models have to come out", "of it (`models.json`'s `licence.nonCommercial`). The ShareAlike ones' files here are shared under", "the same licence as their model. The game's text calls each vehicle by its kind (\"full-size", "pickup\"), not by its maker's name.", "");
  }
  L.push("Where a model's page itself credits others, its lines are given as they stand there.", "", "| Files | Kind | Credit |", "|---|---|---|");
  for (const m of [...cat.models].sort((a, b) => a.id.localeCompare(b.id))) {
    const l = m.licence ?? {};
    const lic = l.url ? `[${l.name}](${l.url})` : l.name;
    const flags = [l.nonCommercial && "**Non-commercial use only.**", l.shareAlike && `This changed copy is shared under the same licence, ${l.name}.`].filter(Boolean).join(" ");
    const k = n => (Math.round((n ?? 0) / 100) * 100).toLocaleString("en-US");
    const tris = m.sourceTriangles ? ` Simplified from about ${k(m.sourceTriangles)} triangles to ${k(m.triangles?.["near.body"])} near (${k(m.triangles?.["lod.body"])}, ${k(m.triangles?.["mid.body"])} and ${k(m.triangles?.["far.body"])} further off).` : "";
    const thanks = m.credits?.length ? ` Its page says: ${m.credits.map(t => `“${t.replace(/https?:\/\/\S+/g, u => `<${u}>`)}”`).join("; ")}.` : "";
    L.push(`| ${[m.file, m.phone, m.lods].filter(Boolean).map(f => `\`${f}\``).join(", ")} | ${m.category} | "${m.title}" (<${m.source}>) by [${m.author}](${m.authorUrl}), licensed under ${lic}.${flags && ` ${flags}`}${thanks}${tris}${m.note ? ` ${m.note}` : ""} |`);
  }
  L.push("");
  writeFileSync(join(dir, "CREDITS.md"), L.join("\n"));
}

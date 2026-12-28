// The game's vehicles: each made from a model on Sketchfab, listed in
// src/world/traffic/catalog.json (what it is, its kind, its real numbers; what only the tools need, its
// page, author and licence among it, in tools/model-cars/models.json), credited
// in public/assets/vehicles/CREDITS.md (written from the catalog).
//
//   node tools/build-model-cars.mjs add <sketchfab url or uid> [--category X] [--id name] [--length m] [--weight w]
//   node tools/build-model-cars.mjs add --file <model.glb> --meta <the model's page, as the API gives it (.json)> [same options]
//   node tools/build-model-cars.mjs rebuild [id …] [--raw <folder>]
//   node tools/build-model-cars.mjs classify --meta <json> [--file <glb>]     (what kind it would be; nothing written)
//   node tools/build-model-cars.mjs specs [id …]                              (the real numbers and handling written again from the tables, no model rebuilt)
//   node tools/build-model-cars.mjs credits                                   (CREDITS.md written again from the catalog)
//
// `add` with a link or a uid fetches the model's page (https://api.sketchfab.com/v3/models/<uid>: its
// name, tags, categories, description, licence and author) and its GLB (the /download endpoint), with
// the token in the SKETCHFAB_TOKEN environment variable (only there: never written anywhere). The
// download is kept in ~/.cache/model-cars/<uid>.glb for `rebuild`.
//
// For each model, this (tools/model-cars/build.mjs):
//   - refuses it if its licence doesn't let it be shared changed (Sketchfab's Standard and Editorial
//     licences, CC's NoDerivatives); a non-commercial one (CC BY-NC*) is marked so in the catalog and
//     in CREDITS.md, and a ShareAlike one's file is shared under the same licence;
//   - finds its parts from their names and shapes: the four (or two, or more) wheels (round pieces
//     touching the ground), which end is the front, the steering wheel (a ring in front of a seat;
//     the driver's side: a right-hand-drive model is mirrored), the driver's door (the body's panel
//     behind the front left wheel; if there isn't one cut out, none: getting in without a door
//     opening), the glass, the lamps (by their colours where each face is), the paint;
//   - puts it in the game's vehicle frame (metres, front +z, +x the vehicle's left, y up, tyres on
//     y = 0) at its real length, and takes out the maker's badges and logos (their own meshes, the
//     loose pieces in tools/model-cars/cars.mjs's boxes, and the badges printed in the pictures);
//   - keeps what's seen (from outside, through the glass, and from the seats), with the model's own
//     materials and pictures (WebP, at most 2048 px; a phone's file 512 px), simplified to a budget:
//     the near pieces (body with its cabin, door, steering wheel, a wheel), and three cheaper bodies
//     of the outside only, coloured by corner, and three wheels, for the traffic further off (where
//     the nearest of them is seen through beside the near pieces, behind a grille's bars, a dark
//     sheet is put there: tools/model-cars/traffic.mjs; the gaps between its panels: gaps.mjs);
//   - makes the near pieces' many materials a few, their pictures side by side in one, so a car's a
//     dozen draw calls (tools/model-cars/pack.mjs; a phone's file goes without the cut-outs smaller
//     than a hand's breadth, and is never the bigger of the two);
//   - works out its kind from its page's words and its measured shape (tools/model-cars/classify.mjs;
//     --category says it instead), and its real numbers from its make and model
//     (tools/model-cars/specs.mjs; the kind's typical ones if it isn't known);
//   - writes public/assets/vehicles/<id>.glb and <id>.phone.glb, the catalog's entry and CREDITS.md.

import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { MeshoptSimplifier } from "meshoptimizer";
import { HAND } from "./model-cars/cars.mjs";
import { buildCar, writeCar, BUDGET } from "./model-cars/build.mjs";
import { closeGaps } from "./model-cars/gaps.mjs";
import { trafficFile } from "./model-cars/traffic.mjs";
import { classify, CATEGORIES } from "./model-cars/classify.mjs";
import { lookUp } from "./model-cars/specs.mjs";
import { licenceOf, writeCredits, readCatalog, thanksIn, writeCatalog } from "./model-cars/catalog.mjs";
import { readModel } from "./model-cars/lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "../public/assets/vehicles");
const CACHE = join(homedir(), ".cache/model-cars");
const CATALOG = join(here, "../src/world/traffic/catalog.json");

const argv = process.argv.slice(2);
const cmd = argv.shift();
const opts = {}, rest = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) opts[argv[i].slice(2)] = argv[i + 1]?.startsWith("--") || argv[i + 1] === undefined ? true : argv[++i];
  else rest.push(argv[i]);
}

const usage = () => {
  console.error(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter(l => l.startsWith("//   node")).map(l => l.slice(3)).join("\n"));
  process.exit(1);
};

/** the uid in a Sketchfab link (its last 32 hex digits), or the uid itself */
export function uidOf(s) {
  const m = String(s).match(/([0-9a-f]{32})(?:[/?#].*)?$/i);
  if (!m) throw new Error(`not a Sketchfab model's link or uid: ${s}`);
  return m[1].toLowerCase();
}

/** the token, from the environment only */
function token() {
  const t = process.env.SKETCHFAB_TOKEN;
  if (!t) throw new Error("SKETCHFAB_TOKEN isn't set: a Sketchfab API token (sketchfab.com/settings/password) is needed to download a model");
  return t.trim();
}

async function fetchMeta(uid) {
  const r = await fetch(`https://api.sketchfab.com/v3/models/${uid}`);
  if (!r.ok) throw new Error(`the model's page: HTTP ${r.status}`);
  return r.json();
}

async function download(uid) {
  const file = join(CACHE, `${uid}.glb`);
  if (existsSync(file)) return file;
  const r = await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`, { headers: { Authorization: `Token ${token()}` } });
  if (!r.ok) throw new Error(`the download's link: HTTP ${r.status}${r.status === 401 ? " (the token's wrong)" : ""}`);
  const { glb } = await r.json();
  if (!glb?.url) throw new Error("the model has no GLB to download");
  console.log(`  downloading ${(glb.size / 1048576).toFixed(1)} MB…`);
  const g = await fetch(glb.url);
  if (!g.ok) throw new Error(`the GLB: HTTP ${g.status}`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, Buffer.from(await g.arrayBuffer()));
  return file;
}

/** the raw download of a model, by its uid, in a folder (<uid>.glb, or any .glb in a folder named after it) */
function rawIn(dir, uid) {
  if (!dir || !existsSync(dir)) return null;
  const direct = [join(dir, `${uid}.glb`), join(dir, `dl-${uid}`, `${uid}.glb`), join(dir, `dl-${uid}`, "model.glb")];
  for (const f of direct) if (existsSync(f)) return f;
  for (const d of readdirSync(dir)) {
    const p = join(dir, d);
    if (d.includes(uid) && statSync(p).isDirectory()) { const g = readdirSync(p).find(f => f.endsWith(".glb")); if (g) return join(p, g); }
  }
  return null;
}

const words = meta => ({
  name: meta.name, description: meta.description,
  tags: (meta.tags ?? []).map(t => (typeof t === "string" ? t : t.name)),
  categories: (meta.categories ?? []).map(c => (typeof c === "string" ? c : c.name)),
});

/** an id from the model's name: its model's words, lower case ("2021 Ram 1500 TRX" → "ram-1500-trx") */
function idFrom(meta, taken) {
  const base = String(meta.name).toLowerCase().replace(/\b(19|20)\d\d\b/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").split("-").slice(0, 4).join("-") || "car";
  let id = base, n = 2;
  while (taken.has(id)) id = `${base}-${n++}`;
  return id;
}

/** The model's length in its own units → the real one: the known model's, the option's, or its own if it's plausibly metres (else cm/mm). */
async function lengthOf(file, real, category) {
  if (opts.length) return Number(opts.length);
  if (real.length) return real.length;
  const prims = await readModel(file, 1);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) for (let i = 0; i < p.P.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.P[i + a]); hi[a] = Math.max(hi[a], p.P[i + a]); }
  let L = Math.max(hi[0] - lo[0], hi[2] - lo[2]);
  while (L > 30) L /= 10;
  const typical = { motorbike: 2.1, bus: 11, truck: 9, van: 5.3, pickup: 5.6, hatchback: 4.1, coupe: 4.5 }[category] ?? 4.9;
  return L > 1.2 && L < 25 ? L : typical;
}

/** build one model: the files written, the catalog's entry returned */
async function build({ uid, file, meta, id, category: forced, weight, entry }) {
  const licence = licenceOf(meta);
  if (!licence.ok) throw new Error(`"${meta.name}": its licence (${licence.name}) doesn't allow a changed copy to be shared — not added`);
  const w = words(meta);
  const first = classify(w);
  const hand = HAND[uid] ?? {};
  const realFirst = lookUp(w, forced ?? first.category);
  const length = hand.length ?? (await lengthOf(file, realFirst, forced ?? first.category));
  console.log(`${id}: "${meta.name}" by ${meta.user?.displayName ?? meta.user?.username}, ${licence.name}; ${length} m long`);
  const cfg = { ...hand, name: id, length };
  const t0 = Date.now();
  const built = await buildCar(cfg, file);
  const x = built.extras;
  const shape = { length: x.size.length, width: x.size.width, height: x.size.height, wheels: x.wheels.length, profile: x.profile };
  const c = classify(w, shape);
  const category = forced ?? hand.category ?? c.category;
  if (!CATEGORIES.includes(category)) throw new Error(`no such kind: ${category} (${CATEGORIES.join(", ")})`);
  console.log(`  kind: ${c.category} (by ${c.sure.toFixed(1)}: ${c.why.slice(0, 6).join("; ")})${category !== c.category ? `; ${category} as told` : ""}`);
  const real = lookUp(w, category);
  const near = await writeCar(built, { budget: hand.budget ?? BUDGET.near, tex: 2048, part: "near", pack: {} });
  const least = { ...BUDGET.phone, ...hand.phone };
  const forPhone = k => writeCar(built, { budget: { ...least, body: least.body * k, door: least.door * k }, tex: 512, part: "near", pack: { side: 2048, room: hand.phone?.room ?? 2.2e6, dots: 3.6e6, lacquer: false, tiles: hand.phone?.tiles ?? 3, fine: false, ...(hand.phone?.little ? { little: hand.phone.little } : {}) } });
  let phone = await forPhone(1);
  // (a model about a phone's size already: simplified that little it packs worse than whole, so further, and the phone's file is never the bigger)
  if (phone.bin.length > near.bin.length) phone = await forPhone(0.8);
  writeFileSync(join(OUT, `${id}.glb`), near.bin);
  writeFileSync(join(OUT, `${id}.phone.glb`), phone.bin);
  // (the gaps between its panels closed with lips; and the traffic's shapes made from the near model as it's drawn)
  for (const [f, was] of [[`${id}.glb`, near], [`${id}.phone.glb`, phone]]) { const r = await closeGaps(join(OUT, f)); if (r) writeFileSync(join(OUT, f), was.bin = r.bin); }
  const lods = await trafficFile(join(OUT, `${id}.glb`));
  writeFileSync(join(OUT, `${id}.lods.glb`), lods.bin);
  const tris = { ...near.tris, ...lods.triangles };
  console.log(`  ${(near.bin.length / 1048576).toFixed(2)} MB near (phone ${(phone.bin.length / 1048576).toFixed(2)} MB: ${JSON.stringify(phone.tris)}), traffic ${(lods.bin.length / 1048576).toFixed(2)} MB; ${built.stats.source} triangles in → ${JSON.stringify(tris)}; ${built.stats.badges} badge triangles out; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  const r3 = v => Math.round(v * 1000) / 1000;
  const axle = x.wheels.map(p => p.z), wheelbase = r3(Math.max(...axle) - Math.min(...axle));
  const { known, make, model, label, kw, nm, kg, gears, reverse, final, to100, top, drive, engine, redline, springs, game, handling } = real;
  return {
    id, file: `${id}.glb`, phone: `${id}.phone.glb`, lods: `${id}.lods.glb`, format: "model",
    title: meta.name, author: meta.user?.displayName ?? meta.user?.username, authorUrl: meta.user?.profileUrl ?? `https://sketchfab.com/${meta.user?.username}`,
    source: `https://sketchfab.com/3d-models/${uid}`, uid,
    licence: { slug: licence.slug, name: licence.name, url: licence.url, nonCommercial: licence.nc, shareAlike: licence.sa },
    category, classified: { category: c.category, sure: Math.round(c.sure * 10) / 10, shape },
    weight: weight ?? entry?.weight ?? 1, recolour: hand.recolour ?? entry?.recolour ?? true,
    label: entry?.label ?? label, make: make ?? null, model: model ?? null, known,
    specs: { kw, nm, kg, wheelbase: real.wheelbase ?? wheelbase, gears, reverse, final, to100, top, drive, engine, redline, springs, ...(game ? { game } : {}), ...(handling ? { handling } : {}) },
    size: x.size, wheelbase, wheel: { radius: x.wheel.radius, width: x.wheel.width }, wheels: x.wheels.map(p => [p.x, p.z]),
    steer: { at: x.steer.at, own: x.steer.own }, door: !!x.door,
    triangles: tris, phoneTriangles: phone.tris, bytes: { near: near.bin.length, phone: phone.bin.length, lods: lods.bin.length }, sourceTriangles: built.stats.source,
  };
}

await MeshoptSimplifier.ready;
mkdirSync(OUT, { recursive: true });
const catalog = readCatalog(CATALOG);
const save = entry => {
  // (read again: another build may have put its own in since)
  catalog.models = readCatalog(CATALOG).models;
  const i = catalog.models.findIndex(m => m.id === entry.id);
  if (i >= 0) catalog.models[i] = entry; else catalog.models.push(entry);
  writeCatalog(CATALOG, catalog);
  writeCredits(OUT, catalog);
};

if (cmd === "add") {
  let uid, file, meta;
  if (opts.file) {
    file = opts.file;
    if (!opts.meta) throw new Error("--file wants --meta (the model's page, as the API gives it)");
    meta = JSON.parse(readFileSync(opts.meta, "utf8"));
    uid = meta.uid ?? uidOf(rest[0] ?? "");
  } else {
    if (!rest[0]) usage();
    uid = uidOf(rest[0]);
    meta = await fetchMeta(uid);
    const licence = licenceOf(meta);
    if (!licence.ok) throw new Error(`"${meta.name}": its licence (${licence.name}) doesn't allow a changed copy to be shared — not added`);
    if (meta.isDownloadable === false) throw new Error(`"${meta.name}" can't be downloaded`);
    file = await download(uid);
  }
  const was = catalog.models.find(m => m.uid === uid);
  const id = opts.id ?? was?.id ?? idFrom(meta, new Set(catalog.models.map(m => m.id)));
  const entry = await build({ uid, file, meta, id, category: opts.category, weight: opts.weight ? Number(opts.weight) : undefined, entry: was });
  save({ ...entry, meta: slimMeta(meta), credits: thanksIn(meta.description), ...(opts.category ? { categoryForced: true } : {}) });
  console.log(`added ${id} as ${entry.category}`);
} else if (cmd === "rebuild") {
  const raw = opts.raw ?? CACHE;
  for (const m of catalog.models) {
    if (rest.length && !rest.includes(m.id)) continue;
    if (m.format !== "model") { console.log(`${m.id}: ${m.format}, built by tools/build-vehicles.mjs`); continue; }
    const file = rawIn(raw, m.uid) ?? rawIn(CACHE, m.uid);
    if (!file) { console.warn(`${m.id}: no download of ${m.uid} in ${raw}: not rebuilt`); continue; }
    const entry = await build({ uid: m.uid, file, meta: m.meta, id: m.id, category: m.categoryForced ? m.category : undefined, entry: m });
    save({ ...entry, meta: m.meta, ...(m.credits ? { credits: m.credits } : {}), ...(m.categoryForced ? { categoryForced: true } : {}) });
  }
} else if (cmd === "classify") {
  const meta = JSON.parse(readFileSync(opts.meta, "utf8"));
  const c = classify(words(meta));
  console.log(`${meta.name}: ${c.category} (by ${c.sure.toFixed(1)}) — ${c.why.join("; ")}`);
} else if (cmd === "specs") {
  for (const m of catalog.models) {
    if (rest.length && !rest.includes(m.id)) continue;
    const { kw, nm, kg, wheelbase, gears, reverse, final, to100, top, drive, engine, redline, springs, game, handling } = lookUp(words(m.meta ?? { name: m.title }), m.category);
    // (the Cybertruck's own file, and what was set by hand in the catalog, keep their numbers: only its handling is written)
    const from = m.format === "model" ? { kw, nm, kg, wheelbase: wheelbase ?? m.specs.wheelbase, gears, reverse, final, to100, top, drive, engine, redline, springs, ...(game ? { game } : {}) } : m.specs;
    m.specs = { ...from, ...(handling ? { handling } : {}) };
    console.log(`${m.id}: ${handling?.says ?? "its kind's typical handling"}`);
  }
  writeCatalog(CATALOG, catalog);
} else if (cmd === "credits") {
  // (and each file's mark in the catalog, for one another tool has made again: the Cybertruck's)
  writeCatalog(CATALOG, catalog);
  writeCredits(OUT, catalog);
} else usage();

/** what's kept of the model's page (to classify and credit it again) */
function slimMeta(m) {
  return {
    uid: m.uid, name: m.name, description: String(m.description ?? "").slice(0, 300),
    tags: words(m).tags, categories: words(m).categories,
    license: m.license ? { slug: m.license.slug, label: m.license.label, url: m.license.url } : null,
    user: m.user ? { username: m.user.username, displayName: m.user.displayName, profileUrl: m.user.profileUrl } : null,
  };
}

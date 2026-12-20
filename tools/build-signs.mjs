// Bakes Kuwait's road signs (SVGs from Wikimedia Commons, Category:SVG road signs in Kuwait; public
// domain, CC0 or CC BY-SA 4.0: see SIGNS below) into the strip of pictures the game draws them from.
//
//   node tools/build-signs.mjs <folder with the SVG downloads, named as on Commons with _ for spaces>
//
// (Where a file's SVG can't be had, Commons' own drawing of it will do: a PNG of the same name,
// from https://commons.wikimedia.org/w/thumb.php?f=<file>&w=480.)
//
// For each sign this tool draws the SVG (in Chromium, through Playwright) into a cell of the strip,
// 120 px on its longer side, over the grey of a sign's back plate, and packs the cells in rows across
// a strip 2048 px wide and a power of two high. The game lays the strip along the bottom of its own
// sign picture (src/world/kit/Kit.ts), so the road signs draw with every other board.
//
// Writes public/assets/signs/road-signs.webp, public/assets/signs/CREDITS.md and
// src/world/kit/roadSignAtlas.ts (where each sign is in the strip, its shape and its real size).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// (Playwright isn't one of the game's packages: it's found wherever it's installed, globally too)
const { chromium } = createRequire(import.meta.url)("playwright");

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../public/assets/signs");
const index = join(here, "../src/world/kit/roadSignAtlas.ts");
const src = process.argv[2];
if (!src) {
  console.error("usage: node tools/build-signs.mjs <folder with the Commons SVG downloads>");
  process.exit(1);
}

const STRIP_W = 2048, CELL = 120, PAD = 3, PLATE = "#9ea5a9";
const PD = { licence: "Public domain", url: null };
const CC0 = { licence: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" };
const KUWAIT = "State of Kuwait (1988 Traffic Signs Manual)", MONGOL = "มองโกเลีย๔๔";

/**
 * The signs the game uses: its id, the Commons file, what it is, its shape and its real width
 * (m: the height follows from the picture), and the file's licence and author as Commons gives them.
 * Sizes are the smaller (urban) ones of the Gulf's manuals; the game scales them up on highways.
 */
export const SIGNS = [
  { id: "stop", file: "KW road sign 400.svg", what: "Stop", shape: "octagon", w: 0.75, ...PD, author: KUWAIT },
  { id: "give-way", file: "Kuwait - Give Way.svg", what: "Give way", shape: "give-way", w: 0.9, ...PD, author: "Fry1989" },
  { id: "speed-45", file: "KW road sign 441-45.svg", what: "Speed limit 45", shape: "round", w: 0.75, ...CC0, author: MONGOL },
  { id: "speed-60", file: "KW road sign 441-60.svg", what: "Speed limit 60", shape: "round", w: 0.75, ...CC0, author: MONGOL },
  { id: "speed-80", file: "KW road sign 441-80.svg", what: "Speed limit 80", shape: "round", w: 0.75, ...CC0, author: MONGOL },
  { id: "speed-100", file: "KW road sign 441-100.svg", what: "Speed limit 100", shape: "round", w: 0.75, ...CC0, author: MONGOL },
  { id: "speed-120", file: "KW road sign 441-120.svg", what: "Speed limit 120", shape: "round", w: 0.75, ...CC0, author: MONGOL },
  { id: "turn-right", file: "KW road sign 405R.svg", what: "Turn right", shape: "round", w: 0.75, ...PD, author: KUWAIT },
  { id: "no-u-turn", file: "KW road sign 418.svg", what: "No U-turn", shape: "round", w: 0.75, ...PD, author: KUWAIT },
  { id: "keep-right", file: "KW road sign 412R.svg", what: "Keep right", shape: "round", w: 0.6, ...PD, author: MONGOL },
  { id: "roundabout", file: "KW road sign 414.svg", what: "Roundabout (compact)", shape: "round", w: 0.75, ...PD, author: MONGOL },
  { id: "u-turn", file: "KW road sign 327.svg", what: "U-turn facility", shape: "rect", w: 0.75, ...CC0, author: MONGOL },
  { id: "crossing", file: "KW road sign 305.svg", what: "Pedestrian crossing", shape: "rect", w: 0.6, ...PD, author: KUWAIT },
  { id: "no-through-road", file: "KW road sign 329.svg", what: "No through road", shape: "rect", w: 0.6, ...PD, author: KUWAIT },
  { id: "fuel", file: "KW road sign 318.svg", what: "Filling station", shape: "rect", w: 0.75, licence: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/", author: MONGOL },
  { id: "motorway", file: "KW road sign 444.svg", what: "Motorway", shape: "rect", w: 0.9, ...PD, author: MONGOL },
  { id: "warn-crossroads", file: "KW road sign 500.svg", what: "Crossroads ahead", shape: "triangle", w: 0.9, ...CC0, author: MONGOL },
  { id: "warn-side-left", file: "KW road sign 501L.svg", what: "Side road on the left", shape: "triangle", w: 0.9, ...CC0, author: MONGOL },
  { id: "warn-side-right", file: "KW road sign 501R.svg", what: "Side road on the right", shape: "triangle", w: 0.9, ...CC0, author: MONGOL },
  { id: "warn-roundabout", file: "KW road sign 507.svg", what: "Roundabout ahead", shape: "triangle", w: 0.9, ...PD, author: KUWAIT },
  { id: "warn-signals", file: "KW road sign 529.svg", what: "Traffic signals ahead", shape: "triangle", w: 0.9, ...PD, author: KUWAIT },
  { id: "warn-crossing", file: "KW road sign 531.svg", what: "Pedestrian crossing ahead", shape: "triangle", w: 0.9, ...PD, author: MONGOL },
  { id: "warn-animals", file: "KW road sign 532.svg", what: "Animals (camels)", shape: "triangle", w: 0.9, ...CC0, author: MONGOL },
];

const commons = f => `https://commons.wikimedia.org/wiki/File:${f.replace(/ /g, "_")}`;

const pictures = SIGNS.map(s => {
  const svg = join(src, s.file.replace(/ /g, "_")), png = svg.replace(/\.svg$/, ".png");
  if (existsSync(svg)) return "data:image/svg+xml;base64," + readFileSync(svg).toString("base64");
  if (existsSync(png)) return "data:image/png;base64," + readFileSync(png).toString("base64");
  console.error(`missing ${svg}`);
  process.exit(1);
});

const browser = await chromium.launch();
const page = await browser.newPage();
const res = await page.evaluate(async ({ pictures, STRIP_W, CELL, PAD, PLATE }) => {
  const imgs = await Promise.all(pictures.map(url => new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error("a picture would not load"));
    i.src = url;
  })));
  // (each cell: 120 px on its longer side, the picture's own proportions)
  const cells = imgs.map(i => {
    const a = i.naturalWidth / i.naturalHeight;
    return a >= 1 ? { pw: CELL, ph: Math.round(CELL / a) } : { pw: Math.round(CELL * a), ph: CELL };
  });
  let x = 0, y = 0, row = 0;
  for (const c of cells) {
    if (x + c.pw + PAD > STRIP_W) { x = 0; y += row + PAD; row = 0; }
    c.x = x + PAD; c.y = y + PAD;
    x += c.pw + PAD; row = Math.max(row, c.ph);
  }
  let h = 1;
  while (h < y + row + PAD * 2) h *= 2;
  const cv = document.createElement("canvas");
  cv.width = STRIP_W; cv.height = h;
  const g = cv.getContext("2d");
  g.fillStyle = PLATE;
  g.fillRect(0, 0, STRIP_W, h);
  imgs.forEach((i, n) => { const c = cells[n]; g.drawImage(i, c.x, c.y, c.pw, c.ph); });
  return { cells, h, webp: cv.toDataURL("image/webp", 0.92) };
}, { pictures, STRIP_W, CELL, PAD, PLATE });
await browser.close();

mkdirSync(out, { recursive: true });
const file = "road-signs.webp";
writeFileSync(join(out, file), Buffer.from(res.webp.split(",")[1], "base64"));

const r3 = v => Math.round(v * 1000) / 1000;
const entries = SIGNS.map((s, n) => {
  const c = res.cells[n];
  return `  "${s.id}": { x: ${c.x}, y: ${c.y}, pw: ${c.pw}, ph: ${c.ph}, shape: "${s.shape}", w: ${s.w}, h: ${r3(s.w * c.ph / c.pw)} },`;
});
writeFileSync(index, `// Written by tools/build-signs.mjs from the Commons SVGs (see public/assets/signs/CREDITS.md): don't edit.

import type { RoadSignShape } from "./roadSigns";

/** the strip of road-sign pictures: its file in public/assets/signs, and its size, px */
export const ROAD_SIGN_STRIP = { file: "${file}", w: ${STRIP_W}, h: ${res.h} } as const;

/**
 * Each sign: where its picture is in the strip (x, y from its top left, pw by ph, px), its shape,
 * and its real width and height (m).
 */
export const ROAD_SIGNS = {
${entries.join("\n")}
} as const satisfies Record<string, { x: number; y: number; pw: number; ph: number; shape: RoadSignShape; w: number; h: number }>;

export type RoadSignId = keyof typeof ROAD_SIGNS;
`);

const rows = SIGNS.map(s => `| \`${s.id}\` (${s.what}) | "${s.file}" (<${commons(s.file)}>) by ${s.author}, ${s.url ? `licensed under [${s.licence}](${s.url})` : "in the public domain"}. Modified: drawn into a strip of pictures (120 px, WebP). |`);
writeFileSync(join(out, "CREDITS.md"), `# Road signs: credits

Kuwait's road signs, from the SVGs in Wikimedia Commons'
[Category:SVG road signs in Kuwait](https://commons.wikimedia.org/wiki/Category:SVG_road_signs_in_Kuwait):
public domain (Kuwait's own signs, from its 1988 Traffic Signs Manual), CC0, or CC BY-SA 4.0, file by
file as below. Baked into \`road-signs.webp\` by \`tools/build-signs.mjs\` (see ASSETS.md).

| Sign | Credit |
|---|---|
${rows.join("\n")}
`);
console.log(`wrote ${file} (${STRIP_W}×${res.h}, ${SIGNS.length} signs), CREDITS.md and roadSignAtlas.ts`);

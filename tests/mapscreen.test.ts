import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MapScreen } from "../src/world/kuwait/MapScreen";
import type { KuwaitMap, MapInfo } from "../src/world/kuwait/KuwaitMap";
import { isSea } from "../src/world/kuwait/mapDraw";
import { art, ART_NAMES, artFor } from "../src/world/kuwait/mapIconArt";
import { drawPlaceIcon, iconKinds } from "../src/world/kuwait/mapIcons";
import { GROUPS, groupOf, layout, MAP_ONLY, markShows, placeMark, siteMarks, type MarkIn, type NameIn } from "../src/world/kuwait/mapMarks";
import { mapShows, type LabelBox } from "../src/world/real/places";
import { abroadFrom, realMarks } from "../src/world/real/realMap";
import { footCentre } from "../src/world/real/sites";
import { El, installDom } from "./helpers/fakeDom";
import { realMapKit, type MapKit } from "./helpers/mapKit";
import { SvgCanvas, type Op } from "./helpers/svgCanvas";

/**
 * The map screen's looks: every place has an icon, each icon is drawn once inside its box and
 * stamped from then on, the icons and the names never lie over one another, the sea is the Persian
 * Gulf everywhere it's named, the ground is kept as a picture between redraws, and the data files
 * are what their tools write.
 */

const over = (a: LabelBox, b: LabelBox) => a.x0 < b.x1 - 0.01 && a.x1 > b.x0 + 0.01 && a.y0 < b.y1 - 0.01 && a.y1 > b.y0 + 0.01;
const SITE_KINDS = ["tower", "landmark", "heritage", "park", "sport", "coast", "island", "desert", "oil", "border", "roadside"];

let kit: MapKit;
beforeAll(() => { kit = realMapKit(); });
afterAll(() => kit.restore());

describe("the map's icons", () => {
  it("has a drawing for every site, by its own name or its kind", () => {
    expect(kit.sites.length).toBeGreaterThan(100);
    for (const s of kit.sites) {
      const name = artFor(s.id, s.kind);
      expect(name, `${s.id} (${s.kind})`).toBeTruthy();
      expect(art(name!), `${s.id}: ${name}`).not.toBeNull();
    }
    // and for every kind a site can be, whatever it's called
    for (const k of SITE_KINDS) expect(art(artFor("some-new-place", k)!), k).not.toBeNull();
    expect(new Set(kit.sites.map(s => s.kind)).size).toBeGreaterThan(8);
    for (const k of new Set(kit.sites.map(s => s.kind))) expect(SITE_KINDS, k).toContain(k);
  });

  it("gives the famous places their own drawings", () => {
    const own: Record<string, string> = {
      towers: "towers", liberation: "liberation", hamra: "hamra", mosque: "mosque", seif: "seif", assembly: "assembly", jacc: "jacc", souq: "souq", sharq: "dhow", science: "science",
      shaheed: "shaheed", green: "green", avenues: "avenues", watertowers: "watertowers", redfort: "redfort", "failaka-village": "failaka", kubbar: "kubbar", causeway: "causeway",
      mutla: "ridge", kout: "kout", khiran: "canals", "field-burgan": "oil", camp1: "camp", "border-abdali": "border", airport: "airport", "port-shuwaikh": "port", "farm-wafra": "farm",
    };
    for (const [id, drawing] of Object.entries(own)) {
      const kind = kit.sites.find(s => s.id === id)?.kind ?? MAP_ONLY.find(m => m[0] === id)?.[1];
      expect(kind, id).toBeTruthy();
      expect(artFor(id, kind!), id).toBe(drawing);
    }
    // (the drawings are all different pictures)
    const seen = new Set(ART_NAMES.map(n => JSON.stringify(art(n)!.parts)));
    expect(seen.size).toBe(ART_NAMES.length);
    expect(ART_NAMES.length).toBeGreaterThanOrEqual(50);
  });

  it("marks every listed site, the causeway and the map's own places, each once", () => {
    const marks = realMarks(kit.sites), ids = marks.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of kit.sites) if (s.listed !== false) expect(ids, s.id).toContain(s.id);
    for (const id of ["causeway", "airport", "port-shuwaikh", "farm-wafra"]) expect(ids).toContain(id);
    // each where its site is, each with a group in the side list
    for (const m of marks) {
      const s = kit.sites.find(x => x.id === m.id);
      if (s) expect([m.x, m.z]).toEqual(footCentre(s));
      expect(GROUPS.map(g => g.id)).toContain(groupOf(m.id, m.kind));
      expect(m.label.length).toBeGreaterThan(2);
    }
    // the dozen or so best known show from the farthest zoom, the rest closer in
    const far = marks.filter(m => markShows(m.rank, 220));
    expect(far.length).toBeGreaterThanOrEqual(10);
    expect(far.length).toBeLessThanOrEqual(18);
    for (const id of ["towers", "failaka-village", "kubbar", "mutla", "airport"]) expect(far.map(m => m.id)).toContain(id);
    expect(marks.filter(m => markShows(m.rank, 40)).length).toBeGreaterThan(far.length + 15);
    expect(marks.filter(m => markShows(m.rank, 3)).length).toBe(marks.length);
  });

  it("marks the bus station with a bus and the fuel stations, close in, with a pump and no name", () => {
    const marks = siteMarks([{ id: "bus-hub", name: "Kuwait City Bus Station", kind: "roadside" }, { id: "fuel-12", name: "Fuel station", kind: "roadside", listed: false }, { id: "yard", name: "A yard", kind: "landmark", listed: false }], () => [1, 2]);
    expect(marks.map(m => m.id)).toEqual(["bus-hub", "fuel-12"]);
    expect(artFor("bus-hub", "roadside")).toBe("bus");
    expect(artFor("fuel-12", "roadside")).toBe("fuel");
    expect(marks[1]!.label).toBe("");
    expect(markShows(marks[1]!.rank, 12)).toBe(false);
    expect(markShows(marks[1]!.rank, 8)).toBe(true);
  });

  it("draws an icon inside its box, once, and stamps it from then on", () => {
    const made: El[] = [], doc = (globalThis as unknown as { document: { createElement(t: string): El } }).document, create = doc.createElement;
    doc.createElement = (t: string) => { const e = create(t); made.push(e); return e; };
    try {
      for (const size of [28, 40, 64]) for (const name of ART_NAMES) {
        const cv = new SvgCanvas(400, 300), g = cv.getContext() as unknown as CanvasRenderingContext2D;
        const before = made.length;
        expect(drawPlaceIcon(g, "", name, 200, 150, size, { picked: false, dest: false }), name).toBe(true);
        expect(made.length - before, `${name} at ${size}: drawn once`).toBeLessThanOrEqual(1);
        const ops = cv.ops as Op[];
        expect(ops.length).toBe(1);
        const o = ops[0]!, room = size * 0.1 + 3;
        expect(o.kind).toBe("image");
        // centred, and no wider or taller than its size and the halo round it
        expect((o.x0 + o.x1) / 2).toBeCloseTo(200, 5);
        expect((o.y0 + o.y1) / 2).toBeCloseTo(150, 5);
        expect(o.x1 - o.x0).toBeLessThanOrEqual(size + 2 * room);
        expect(o.y1 - o.y0).toBeLessThanOrEqual(size + 2 * room);
        // the drawing itself: every stroke and fill inside the bitmap, the picture filling most of its height
        const stamp = o.source as SvgCanvas, parts = stamp.ops.filter(p => p.kind === "fill" || p.kind === "stroke");
        expect(parts.length).toBeGreaterThan(3);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of parts) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); y0 = Math.min(y0, p.y0); y1 = Math.max(y1, p.y1); }
        expect(x0, `${name} at ${size}: left`).toBeGreaterThanOrEqual(-0.01);
        expect(y0, `${name} at ${size}: top`).toBeGreaterThanOrEqual(-0.01);
        expect(x1, `${name} at ${size}: right`).toBeLessThanOrEqual(stamp.width + 0.01);
        expect(y1, `${name} at ${size}: bottom`).toBeLessThanOrEqual(stamp.height + 0.01);
        expect(y1 - y0, `${name} at ${size}: height`).toBeGreaterThan(size * 0.55);
        // again: the same bitmap, nothing new made
        const n = made.length;
        drawPlaceIcon(g, "", name, 60, 60, size, { picked: false, dest: false });
        expect(made.length).toBe(n);
        expect((cv.ops as Op[])[1]!.source).toBe(stamp);
      }
    } finally { doc.createElement = create; }
  });

  it("rings the place picked and the one you're going to, a little bigger", () => {
    const cv = new SvgCanvas(400, 300), g = cv.getContext() as unknown as CanvasRenderingContext2D;
    drawPlaceIcon(g, "towers", "landmark", 100, 100, 40, { picked: false, dest: false });
    drawPlaceIcon(g, "towers", "landmark", 100, 100, 40, { picked: true, dest: false });
    drawPlaceIcon(g, "towers", "landmark", 100, 100, 40, { picked: false, dest: true });
    const [plain, picked, dest] = cv.ops as Op[];
    expect(picked!.x1 - picked!.x0).toBeGreaterThan(plain!.x1 - plain!.x0 + 8);
    expect(picked!.x1 - picked!.x0).toBeLessThanOrEqual(40 * 1.25 * 1.48 + 6);
    expect(dest!.source).not.toBe(picked!.source);
    expect(picked!.source).not.toBe(plain!.source);
  });

  it("draws nothing for a place it has no picture of, and says so", () => {
    const cv = new SvgCanvas(100, 100), g = cv.getContext() as unknown as CanvasRenderingContext2D;
    expect(drawPlaceIcon(g, "", "no-such-kind", 50, 50, 40, { picked: false, dest: false })).toBe(false);
    expect(cv.ops.length).toBe(0);
  });

  it("lists its kinds for the legend, each with a picture", () => {
    const kinds = iconKinds();
    expect(kinds.length).toBeGreaterThanOrEqual(18);
    expect(new Set(kinds.map(k => k.kind)).size).toBe(kinds.length);
    for (const k of kinds) { expect(art(artFor("", k.kind)!), k.kind).not.toBeNull(); expect(k.label.length).toBeGreaterThan(2); }
    for (const k of SITE_KINDS) expect(kinds.map(x => x.kind), k).toContain(k);
  });
});

/** the views the pictures are taken at: [name, x, z, metres a pixel] */
const VIEWS: [string, number, number, number][] = [
  ["the country", 0, 20000, 220], ["the city from afar", 0, -200, 150], ["the city", 0, -200, 40], ["the old town", 0, -200, 12], ["its streets", 0, -200, 3],
  ["the bay", -12000, -8500, 40], ["Jahra", -30800, 3900, 12], ["the south", 15000, 32000, 40], ["Ahmadi and Fahaheel", 15000, 32000, 12], ["Salmiya", 9700, 4000, 6],
];

describe("the map's icons and names", () => {
  it("never lie over one another, in any view", () => {
    const inner = kit.screen as unknown as { nameIns: NameIn[]; marks: MarkIn[] };
    expect(inner.nameIns.length).toBeGreaterThan(150);
    expect(inner.marks.length).toBeGreaterThan(100);
    let icons = 0, labels = 0, names = 0;
    for (const [what, cx, cz, scale] of VIEWS) {
      const taken: LabelBox[] = [{ x0: 8, y0: 8, x1: 66, y1: 66 }, { x0: 8, y0: 620, x1: 250, y1: 720 }];
      const lay = layout({ cx, cz, scale, W: 1280, H: 720 }, inner.nameIns, inner.marks, { size: 30, taken, shows: mapShows });
      const boxes: [string, LabelBox][] = taken.map((b, k): [string, LabelBox] => [`corner ${k}`, b]);
      for (const ic of lay.icons) {
        const m = inner.marks[ic.i]!.mark;
        boxes.push([`${m.id}'s icon`, ic.box]);
        if (ic.label) boxes.push([`${m.id}'s name`, ic.label.box]);
        // (the name beside its icon, not on it)
        if (ic.label) expect(over(ic.box, ic.label.box), `${what}: ${m.id}`).toBe(false);
      }
      for (const n of lay.names) boxes.push([`name ${n.i}`, n.box]);
      for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) expect(over(boxes[a]![1], boxes[b]![1]), `${what}: ${boxes[a]![0]} over ${boxes[b]![0]}`).toBe(false);
      icons += lay.icons.length; labels += lay.icons.filter(i => i.label).length; names += lay.names.length;
      // (something to see in every view)
      expect(lay.icons.length + lay.names.length, what).toBeGreaterThan(5);
    }
    expect(icons).toBeGreaterThan(80);
    // most icons carry their name
    expect(labels).toBeGreaterThan(icons * 0.8);
    expect(names).toBeGreaterThan(40);
  });

  it("are drawn that way on the screen: icons clear of each other, names beside them", () => {
    for (const [what, cx, cz, scale] of VIEWS.slice(0, 5)) {
      const cv = kit.view(cx, cz, scale), ops = cv.ops as Op[];
      // (the icons: small bitmaps; the ground is one big one)
      const icons = ops.filter(o => o.kind === "image" && o.x1 - o.x0 < 80);
      expect(icons.length, what).toBeGreaterThan(5);
      for (let a = 0; a < icons.length; a++) for (let b = a + 1; b < icons.length; b++) {
        // (the one picked is ringed and may stand over a neighbour: every other pair is clear, halo and all but a pixel)
        if (icons[a]!.x1 - icons[a]!.x0 > 44 || icons[b]!.x1 - icons[b]!.x0 > 44) continue;
        const grow = -3, A = icons[a]!, B = icons[b]!;
        expect(over({ x0: A.x0 - grow, y0: A.y0 - grow, x1: A.x1 + grow, y1: A.y1 + grow }, { x0: B.x0 - grow, y0: B.y0 - grow, x1: B.x1 + grow, y1: B.y1 + grow }), `${what}: icons ${a} and ${b}`).toBe(false);
      }
      const hits = (kit.screen as unknown as { hits: { box: LabelBox }[] }).hits;
      expect(hits.length).toBeGreaterThanOrEqual(icons.length);
    }
  });

  it("keep out from under the side list", () => {
    const side = kit.el.querySelector(".mapside")!;
    side.rect = { left: 1020, top: 12, width: 248, height: 696 };
    try {
      for (const [what, cx, cz, scale] of VIEWS.slice(1, 5)) {
        kit.view(cx, cz, scale);
        // (the icons with their names, and the place names, that are on the screen)
        const hits = (kit.screen as unknown as { hits: { box: LabelBox; p: { en: string } }[] }).hits.filter(h => h.box.y0 < 720 && h.box.y1 > 0 && h.box.x0 < 1280);
        expect(hits.length, what).toBeGreaterThan(8);
        for (const h of hits) expect(h.box.x1, `${what}: ${h.p.en}`).toBeLessThanOrEqual(1020);
      }
      // the sea's name slides west out from under it, where there's water for it
      const letters = (cv: SvgCanvas) => (cv.ops as Op[]).filter(o => o.kind === "text" && o.text!.length === 1 && o.x0 > 100);
      const under = letters(kit.view(0, -200, 150));
      expect(under.length).toBe(22);
      for (const o of under) expect(o.x1, `the sea's ${o.text}`).toBeLessThanOrEqual(1020);
      // (no water to slide to, with the shore that near the list: it stays where it belongs)
      expect(letters(kit.view(-14000, 20000, 220)).some(o => o.x1 > 1020)).toBe(true);
      // folded away: the map's free again under where it was
      side.classList.add("folded");
      side.rect = { left: 1020, top: 12, width: 248, height: 56 };
      kit.view(-9000, 4000, 12);
      const boxes = (kit.screen as unknown as { hits: { box: LabelBox; p: { en: string } }[] }).hits.filter(h => h.box.y0 < 720 && h.box.y1 > 0 && h.box.x0 < 1280);
      expect(boxes.some(h => h.box.x0 > 1020)).toBe(true);
      for (const h of boxes) expect(h.box.x1 > 1020 && h.box.x0 < 1268 && h.box.y1 > 12 && h.box.y0 < 68, `${h.p.en} under the folded title`).toBe(false);
    } finally { side.classList.remove("folded"); side.rect = { left: 0, top: 0, width: 0, height: 0 }; }
  });

  it("show the best known places with the whole country in view, the city's as you come in", () => {
    const shown = (cx: number, cz: number, scale: number) => {
      kit.view(cx, cz, scale);
      return (kit.screen as unknown as { hits: { p: { en: string } }[] }).hits.map(h => h.p.en);
    };
    const far = shown(0, 20000, 220);
    for (const n of ["Kuwait Towers", "Kubbar Island", "Kuwait International Airport"]) expect(far, n).toContain(n);
    expect(far).not.toContain("Liberation Tower");
    const town = shown(0, -200, 12);
    for (const n of ["Kuwait Towers", "Liberation Tower", "Souq Sharq", "Kuwait City"]) expect(town, n).toContain(n);
  });
});

describe("the sea's name", () => {
  const texts = (cv: SvgCanvas) => (cv.ops as Op[]).filter(o => o.kind === "text").map(o => o.text!);

  it("is the Persian Gulf on real-size Kuwait's map, written along the water", () => {
    const info = (kit.screen as unknown as { map: KuwaitMap }).map.info;
    const seas = info.labels.filter(l => isSea(l.name));
    expect(seas.map(l => l.name)).toEqual(["Persian Gulf"]);
    for (const l of info.labels) expect(l.name).not.toMatch(/arabian/i);
    // its letters, one at a time, each turned to the curve (drawn twice: the halo and the letter; the last N is the compass')
    const drawn = texts(kit.view(40000, 15000, 220)).filter(t => t.length === 1).join("");
    expect(drawn).toBe("PPEERRSSIIAANNGGUULLFFN");
    expect(texts(kit.canvas).join(" ")).not.toMatch(/arabian/i);
    // nor is any place name on the map the old one (two districts over the Saudi border carry it in the data: they aren't shown)
    const names = (kit.screen as unknown as { names: { p: { en: string; ar: string } }[] }).names;
    expect(names.length).toBeGreaterThan(150);
    for (const n of names) { expect(n.p.en).not.toMatch(/arabian gulf/i); expect(n.p.ar).not.toMatch(/الخليج العربي/); }
  });

  it("is the Persian Gulf in the small map's data, and in what its tools write", () => {
    const small = JSON.parse(readFileSync("public/assets/maps/kuwait.json", "utf8")) as MapInfo;
    const base = JSON.parse(readFileSync("assets-src/maps/kuwait-base.json", "utf8")) as MapInfo;
    expect(small.labels.filter(l => isSea(l.name)).map(l => l.name)).toEqual(["Persian Gulf"]);
    expect(small.labels).toEqual(base.labels);
    for (const l of small.labels) expect(l.name).not.toMatch(/arabian/i);
    const tool = readFileSync("tools/kuwait/build_kuwait.py", "utf8");
    expect(tool).toContain(`("Persian Gulf", 29.05, 48.75)`);
    expect(tool).not.toMatch(/Arabian Gulf/);
  });

  it("is nowhere called the Arabian Gulf in the game's own words (streets keep their real names)", () => {
    const files: string[] = [];
    const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|css|html)$/.test(f)) files.push(p); } };
    walk("src");
    const left: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      // (the street by the sea is really called Arabian Gulf Street: that, and a search for streets of that name, stay)
      for (const m of text.matchAll(/Arabian Gulf(?! St\b| Street| Road)|الخليج العربي/g)) {
        const line = text.slice(text.lastIndexOf("\n", m.index) + 1, text.indexOf("\n", m.index));
        if (/شارع|GULF_AR|street/i.test(line)) continue;
        left.push(`${f}: ${line.trim().slice(0, 90)}`);
      }
    }
    expect(left).toEqual([]);
  });
});

describe("the map's ground", () => {
  it("is kept as a picture: drawn once, slid and stretched, drawn again only when the view leaves it", async () => {
    const paint = vi.spyOn(MapScreen.prototype as unknown as { paintGround(): void }, "paintGround");
    const s = kit.screen as unknown as { ground: unknown; settle: number; open: boolean; toggle(): void; draw(): void; cx: number; scale: number };
    s.ground = null;
    kit.view(0, -200, 12);
    expect(paint).toHaveBeenCalledTimes(1);
    // the same view again, and a slide of a few pixels: the picture's stamped
    kit.view(0, -200, 12);
    kit.view(600, -500, 12);
    expect(paint).toHaveBeenCalledTimes(1);
    // past its margin: drawn anew
    kit.view(4000, -200, 12);
    expect(paint).toHaveBeenCalledTimes(2);
    // a zoom stretches it for now, and draws it sharp once it rests
    kit.view(4000, -200, 11.6);
    expect(paint).toHaveBeenCalledTimes(2);
    await new Promise(r => setTimeout(r, 200));
    expect(paint).toHaveBeenCalledTimes(3);
    kit.view(4000, -200, 11.6);
    expect(paint).toHaveBeenCalledTimes(3);
    // a big jump in zoom: drawn at once
    kit.view(4000, -200, 40);
    expect(paint).toHaveBeenCalledTimes(4);
    // closed: nothing kept
    expect(s.ground).not.toBeNull();
    s.toggle();
    expect(s.open).toBe(false);
    expect(s.ground).toBeNull();
    paint.mockRestore();
  });

  it("is Kuwait's inside the border's line and on the islands, the neighbours' outside it", () => {
    const index = JSON.parse(readFileSync("public/assets/real/index.json", "utf8")) as { borders: [number, number][][] };
    const abroad = abroadFrom(index.borders, kit.data.land)!;
    // the city, the open desert in the west, Wafra, Bubiyan, Failaka: Kuwait
    for (const [x, z] of [[0, 0], [-90000, 10000], [9000, 84000], [25000, -45000], [34000, -7000]] as const) expect(abroad(x, z), `${x}, ${z}`).toBe(false);
    // Iraq to the north and on the Faw shore, Saudi Arabia to the south and west
    for (const [x, z] of [[-40000, -85000], [45000, -66000], [-60000, 95000], [-138000, 60000], [45000, 97000]] as const) expect(abroad(x, z), `${x}, ${z}`).toBe(true);
  });
});

describe("the small map", () => {
  it("draws with the same screen: an icon for each of its places, by what it's called, and the sea renamed", () => {
    const info = JSON.parse(readFileSync("public/assets/maps/kuwait.json", "utf8")) as MapInfo;
    const size = info.n * info.cell, mid = info.x0 + size / 2;
    // (a made-up land: a rise in the middle of the sea)
    const h = (x: number, z: number) => 30 - Math.hypot(x - mid + 800, z - (info.z0 + size / 2)) / 60;
    const map = { info, size, heightAt: h, coastAt: (x: number, z: number) => h(x, z) * 60, abroadAt: () => false, solidAbove: new Uint8Array(info.n * info.n), coast: new Float32Array(info.n * info.n) } as unknown as KuwaitMap;
    const { stage, restore } = installDom(2);
    try {
      const screen = new MapScreen(stage as unknown as HTMLElement, map, () => {}, null, { resolution: 64 });
      const el = stage.children[0]!, cv = el.querySelector("canvas")!;
      cv.clientWidth = 1280; cv.clientHeight = 720;
      Object.assign(screen as unknown as Record<string, unknown>, { cx: mid, cz: info.z0 + size / 2, scale: size / 700, open: true });
      screen.draw();
      const ops = cv.ops as Op[], icons = ops.filter(o => o.kind === "image" && o.x1 - o.x0 < 160);
      const marks = info.places.map(placeMark);
      for (const m of marks) expect(art(artFor(m.id, m.kind)!), m.name).not.toBeNull();
      expect(placeMark(info.places.find(p => /ridge/i.test(p.name))!).id).toBe("mutla");
      expect(placeMark(info.places.find(p => /Failaka/.test(p.name))!).kind).toBe("island");
      expect(placeMark({ name: "Kuwait Towers", x: 0, z: 0 }).id).toBe("towers");
      expect(placeMark({ name: "Grand Mosque", x: 0, z: 0 }).id).toBe("mosque");
      expect(icons.length).toBeGreaterThanOrEqual(Math.min(8, marks.length - 2));
      const text = ops.filter(o => o.kind === "text").map(o => o.text!);
      expect(text.filter(t => t.length === 1).join("")).toBe("PPEERRSSIIAANNGGUULLFFN");
      expect(text.join(" ")).not.toMatch(/arabian/i);
      // its panels: a chip for all and for each group it has, an icon on every line of the list, a folded legend
      const chips = el.querySelectorAll(".mapchip").map(c => c.textContent);
      expect(chips[0]).toBe("All");
      expect(chips).toContain("Towns");
      const lines = el.querySelectorAll(".maplist")[0]!.querySelectorAll("button");
      expect(lines.length).toBe(info.places.length);
      for (const b of lines) expect(b.querySelector("canvas.mapicon")).not.toBeNull();
      const legend = el.querySelector(".maplegend")!;
      expect(legend.classList.contains("open")).toBe(false);
      screen.toggleLegend();
      expect(legend.classList.contains("open")).toBe(true);
      expect(legend.querySelector(".maplegend-body")!.childElementCount).toBeGreaterThan(2);
      // the filter: only that group's lines, only that group's icons
      el.querySelectorAll(".mapchip").find(c => c.textContent === "Towns")!.onclick!();
      expect(lines.filter(b => !b.hidden).length).toBe(marks.filter(m => groupOf(m.id, m.kind) === "town").length);
      expect(lines.some(b => b.hidden)).toBe(true);
    } finally { restore(); }
  });
});

describe("the map's data", () => {
  it("is what tools/kuwait/build_map.py writes", () => {
    const out = mkdtempSync(join(tmpdir(), "map-"));
    execFileSync("python3", ["tools/kuwait/build_map.py"], { env: { ...process.env, MAP_OUT: out }, stdio: "pipe" });
    const built = readFileSync(join(out, "map.json"), "utf8"), kept = readFileSync("public/assets/real/map.json", "utf8");
    expect(built === kept).toBe(true);
    const data = JSON.parse(kept) as { parks: number[][]; farms: number[][] };
    expect(data.parks.length).toBeGreaterThan(100);
    expect(data.farms.length).toBeGreaterThan(100);
    for (const r of [...data.parks, ...data.farms]) { expect(r.length).toBeGreaterThanOrEqual(6); expect(r.length % 2).toBe(0); }
  });
});

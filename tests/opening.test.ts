import { readdirSync, readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Input } from "../src/engine/core/Input";
import { Arrival } from "../src/intro/arrival";
import { BASE, CLEAR, cloudAt, CUT, EARTH, FALL, FOV, HANDOVER, heightAt, landing, lookAt, TOP, veilAt, waitHeight, WAY } from "../src/intro/flight";
import type { Opening } from "../src/intro/opening";
import PICTURES from "../src/intro/pictures.json";
import { CREDITS } from "../src/playground/ui/credits";

const { lat, lon } = PICTURES;

describe("the way down from space", () => {
  it("waits where the whole Earth is in the picture, on a wide screen and on a phone's", () => {
    for (const aspect of [21 / 9, 16 / 9, 1, 9 / 19.5]) {
      const half = Math.tan(FOV * Math.PI / 360), r = Math.tan(Math.asin(EARTH / (EARTH + waitHeight(aspect)))) / half, l = lookAt(3, 0, aspect, lon, lat);
      expect(r + Math.abs(l.y) * 2).toBeLessThanOrEqual(1);
      expect(r + Math.abs(l.x) * 2).toBeLessThanOrEqual(aspect * 1.001);
      expect(r).toBeGreaterThan(0.35);
    }
  });
  it("never goes up again, and passes from the Earth's picture to the game's at one height and one speed", () => {
    for (const aspect of [16 / 9, 9 / 19.5]) {
      const from = waitHeight(aspect);
      let last = Infinity;
      for (let t = 0; t <= WAY + 0.5; t += 0.01) { const h = heightAt(t, from); expect(h).toBeLessThanOrEqual(last); last = h; }
      expect(last).toBe(0);
      expect(heightAt(FALL - 1e-6, from)).toBeCloseTo(HANDOVER, 3);
      const rate = (a: number, b: number) => Math.log(heightAt(a, from) / heightAt(b, from)) / (b - a);
      expect(rate(FALL - 0.02, FALL)).toBeCloseTo(rate(FALL, FALL + 0.02), 1);
    }
  });
  it("comes down onto the place the game begins, while the Middle East is what's seen before", () => {
    const l = lookAt(40, FALL * 0.5, 16 / 9, lon, lat);
    expect(l.lon).toBeCloseTo(lon, 6); expect(l.lat).toBeCloseTo(lat, 6); expect(l.x).toBe(0); expect(l.y).toBe(0);
    for (let w = 0; w < 200; w += 5) { const s = lookAt(w, 0, 16 / 9, lon, lat); expect(Math.abs(s.lon - 45)).toBeLessThan(20); expect(Math.abs(s.lat - 25)).toBeLessThan(12); }
  });
  it("falls into the cloud over Kuwait and out of its feet, all white as one picture changes for the other", () => {
    const from = waitHeight(1.78), h = (t: number) => heightAt(t, from);
    for (let t = CUT - 0.14; t <= CUT + 0.14; t += 0.02) expect(veilAt(t), `${t}`).toBeGreaterThan(0.99);
    // (it's in the layer then, went in through the top a moment before, and is under it before the camera turns up)
    expect(h(CUT)).toBeLessThan(TOP - 1); expect(h(CUT)).toBeGreaterThan(BASE + 0.5);
    expect(h(CUT - 1)).toBeGreaterThan(TOP); expect(h(CLEAR)).toBeLessThan(BASE);
    // (gathering while it's still far under, never all at once)
    expect(cloudAt(0, from)).toBe(0); expect(cloudAt(FALL * 0.4, h(FALL * 0.4))).toBe(0); expect(cloudAt(CUT - 1, h(CUT - 1))).toBe(1); expect(cloudAt(CLEAR, h(CLEAR))).toBe(0);
    let was = 0;
    for (let t = 0; t < CLEAR; t += 1 / 60) { const c = cloudAt(t, h(t)); expect(Math.abs(c - was)).toBeLessThan(0.08); was = c; }
  });
  it("starts the game's part straight above, north up, and ends in the camera's own place", () => {
    expect(landing(FALL, 0.2)).toMatchObject({ off: HANDOVER * 1000, up: Math.PI / 2, turned: 0, there: 0 });
    // (and at every moment the game's camera's asked for, from before the Earth's gone to after it's landed, it's somewhere: lower and lower)
    let was = Infinity;
    for (let t = FALL - 1; t < WAY + 1; t += 0.01) { const n = landing(t, 0.2); for (const x of Object.values(n)) expect(Number.isFinite(x), `${t}`).toBe(true); expect(n.off).toBeLessThanOrEqual(was); was = n.off; }
    const l = landing(WAY, 0.2);
    expect(l).toMatchObject({ off: 0, turned: 1, there: 1 }); expect(l.up).toBeCloseTo(0.2, 9);
  });
});

describe("the landing", () => {
  const camera = () => { const c = new THREE.PerspectiveCamera(); c.position.set(103, 4, 203); c.lookAt(100, 2.5, 200); return c; };
  const at = new THREE.Vector3(100, 1, 200);
  const make = (t: number) => {
    const a = new Arrival({ t, covers: false } as unknown as Opening, {} as never, { classList: { add() {} } } as unknown as HTMLElement, false);
    (a as unknown as { going: boolean }).going = true;
    return a;
  };
  it("looks straight down on the player with north up as it comes out of the cloud", () => {
    const c = camera(); make(FALL).pose(c, at, 1.8);
    expect(c.position.x).toBeCloseTo(100, 3); expect(c.position.z).toBeCloseTo(200, 3); expect(c.position.y).toBeGreaterThan(2500);
    const down = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
    expect(down.y).toBeCloseTo(-1, 6); expect(up.z).toBeCloseTo(-1, 6);
  });
  it("ends exactly where the game has the camera, with no jump on the way", () => {
    const own = camera(), c = camera(); make(WAY).pose(c, at, 1.8);
    expect(c.position.distanceTo(own.position)).toBeLessThan(1e-9); expect(c.quaternion.angleTo(own.quaternion)).toBeLessThan(1e-6);
    let was: THREE.PerspectiveCamera | null = null;
    for (let t = FALL; t <= WAY; t += 1 / 60) {
      const n = camera(); make(t).pose(n, at, 1.8);
      expect(Number.isFinite(n.position.x + n.quaternion.x)).toBe(true);
      if (was) expect(n.quaternion.angleTo(was.quaternion)).toBeLessThan(0.05);
      was = n;
    }
  });
});

describe("the opening's files", () => {
  it("are small enough to be there at once, and all there", () => {
    const kb = Object.fromEntries(readdirSync("public/assets/earth").map(f => [f, statSync(`public/assets/earth/${f}`).size / 1024]));
    for (const f of ["day-first", "day", "clouds", "night", ...PICTURES.near.map(n => n.name)]) expect(kb[`${f}.webp`], f).toBeGreaterThan(5);
    expect(kb["day-first.webp"]).toBeLessThan(60);
    expect(Object.values(kb).reduce((a, b) => a + b, 0)).toBeLessThan(1600);
  });
  it("the nearer pictures lie one in another round the place the game begins", () => {
    for (const n of PICTURES.near) { expect(lon).toBeGreaterThan(n.west); expect(lon).toBeLessThan(n.west + n.size); expect(lat).toBeGreaterThan(n.south); expect(lat).toBeLessThan(n.south + n.size); }
  });
  it("don't wait for the game: nothing the page starts with brings three.js or the game along", () => {
    const seen = new Set<string>(), look = (f: string) => {
      if (seen.has(f)) return; seen.add(f);
      for (const m of readFileSync(f, "utf8").matchAll(/^import\s(?!type)(?:[^;"']*from\s)?["']([^"']+)["']/gm)) {
        // (and the two that say it's a phone, and how its last visit ended: small, and bringing nothing)
        const small = /^\.\.\/engine\/core\/(device|lastStart)$/.exec(m[1]!)?.[1];
        if (small) { for (const n of readFileSync(`src/engine/core/${small}.ts`, "utf8").matchAll(/^import\s(?!type)[^;\n]*from "([^"]+)"/gm)) expect(n[1], small).toMatch(/^\.\/(dev|device)$/); continue; }
        expect(m[1], f).toMatch(/^\.\//);
        if (!/\.(css|json)$/.test(m[1]!)) look(`src/intro/${m[1]!.split("/").pop()}.ts`);
      }
    };
    look("src/intro/opening.ts"); look("src/intro/worker.ts");
    expect(readFileSync("index.html", "utf8")).toContain("/src/boot.ts");
  });
  it("have the game's logo, there from the first moment, and its icons", () => {
    const page = readFileSync("index.html", "utf8");
    for (const f of ["logo.webp", "icon.png", "favicon.png"]) { expect(page).toContain(`./assets/ui/${f}`); expect(statSync(`public/assets/ui/${f}`).size / 1024).toBeLessThan(80); }
    for (const f of ["src/intro/opening.ts", "src/playground/ui/settingsMenu.ts"]) expect(readFileSync(f, "utf8")).toContain("assets/ui/logo.webp");
  });
  it("credit whose they are", () => {
    const text = CREDITS.map(c => c.text ?? "").join("\n");
    expect(text).toContain("AirStudios"); expect(text).toContain("earth-5f9c35be31a047928eace8b415a8ee3a");
  });
});

it("what's pressed during the opening isn't the player's afterwards", () => {
  const quiet = { pressed: new Set(["Space"]), shifted: new Set(["KeyE"]), held: [true, false], was: [false, false], punches: 2 };
  Input.prototype.hush.call(quiet as unknown as Input);
  expect(quiet).toEqual({ pressed: new Set(), shifted: new Set(), held: [true, false], was: [true, false], punches: 0 });
});

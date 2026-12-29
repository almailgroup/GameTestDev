import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Controls } from "../src/engine/core/Input";
import { PLAQUES } from "../src/game/body/plaques";
import { Reading } from "../src/game/body/Reading";
import { allSites, approach, footCentre, onFoot, SITE_DEFS } from "../src/world/real/sites";

interface El { tag: string; textContent: string; className: string; hidden: boolean; children: El[]; dir: string; fire: () => void }
const el = (tag: string): El => {
  let on = () => {};
  const e = { tag, textContent: "", className: "", hidden: false, dir: "", children: [] as El[], setAttribute: () => {}, addEventListener: (_: string, f: () => void) => { on = f; }, append: (...c: El[]) => { e.children.push(...c); }, replaceChildren: () => { e.children.length = 0; }, fire: () => on() };
  return e;
};
beforeAll(() => { vi.stubGlobal("document", { createElement: el }); });
afterAll(() => { vi.unstubAllGlobals(); });

function at(o: { clear?: (x: number, z: number) => boolean; ar?: boolean; ready?: () => boolean } = {}) {
  const stage = el("div"), scene = new THREE.Scene(), taps = new Set<string>(), prompts = new Map<string, () => void>(), solid = new Set<number>();
  const pos = new THREE.Vector3(), move = { heading: 0 }; let n = 0;
  const r = new Reading({
    stage: stage as never, scene, input: { padTapped: (k: string) => taps.has(k), tapped: () => false, lastDevice: "controller" } as never, player: { character: { root: { position: pos } }, move } as never,
    prompt: (k, p) => { if (p) prompts.set(k, p.act); else prompts.delete(k); }, say: t => (o.ar ? t.ar : t.en), places: [{ id: "towers", x: 0, z: 0 }, { id: "nothing-written", x: 5, z: 0 }], arrive: () => ({ x: 0, z: 0, heading: 0 }),
    ready: () => o.ready?.() ?? true, ground: () => 2, clear: (x, _y, z) => o.clear?.(x, z) ?? true, solid: () => { const i = ++n; solid.add(i); return () => solid.delete(i); },
  });
  const step = (secs: number, c: Partial<Controls> = {}) => { const ctl = { moveX: 0, moveY: 0, ...c } as Controls; for (let t = 0; t < secs; t += 0.1) r.update(0.1, true, ctl); taps.clear(); return ctl; };
  return { r, stage, scene, taps, prompts, solid, pos, move, step, card: stage.children[0]! };
}

describe("the plaques", () => {
  it("each is by a landmark there is, in both languages", () => {
    for (const [id, p] of Object.entries(PLAQUES)) {
      expect(SITE_DEFS.some(s => s.id === id), id).toBe(true);
      for (const t of [p.name, ...p.lines]) { expect(t.en.length, id).toBeGreaterThan(3); expect(t.ar, id).toMatch(/[\u0600-\u06ff0-9]/); }
    }
  });
  it("one's put up by the landmark as you come, off to a side of where you arrive, solid; and away again behind you", () => {
    const s = at(); s.pos.set(300, 2, 0); s.step(1); expect(s.scene.children.length).toBe(0);
    s.pos.set(60, 2, 0); s.step(1); expect(s.scene.children.length).toBe(1); expect(s.solid.size).toBe(1);
    const [q] = s.r.stones; expect(Math.abs(q!.x)).toBeGreaterThan(1); expect(q!.y).toBe(2);
    s.pos.set(300, 2, 0); s.step(1); expect(s.scene.children.length).toBe(0); expect(s.solid.size).toBe(0);
  });
  it("a big landmark's is by its own edge, not by its middle nor far off on the road", () => {
    const jacc = allSites().find(q => q.id === "jacc")!, from: [number, number] = [-1760, 1489], [x, z] = approach(jacc, from), [cx, cz] = footCentre(jacc);
    expect(Math.hypot(cx - from[0], cz - from[1])).toBeGreaterThan(150);
    expect(onFoot(jacc, x, z, 12)).toBe(false); expect(onFoot(jacc, x, z, 16)).toBe(true);
    // (come to it close by: there)
    const near: [number, number] = [x + (x - cx) * 0.05, z + (z - cz) * 0.05]; expect(approach(jacc, near)).toEqual(near);
  });
  it("not before the ground it's to stand on is there; then it comes", () => {
    let here = false; const s = at({ ready: () => here }); s.step(2); expect(s.r.stones.length).toBe(0);
    here = true; s.step(1); expect(s.r.stones.length).toBe(1);
  });
  it("where there's no room it's further round; nowhere, there's none", () => {
    const s = at({ clear: x => x < 0 }); s.step(1); expect(s.r.stones[0]!.x).toBeLessThan(0);
    const t = at({ clear: () => false }); t.step(1); expect(t.r.stones.length).toBe(0);
  });
  it("up to it and facing it, it's there to read; he stands still meanwhile; walking off or B shuts it", () => {
    for (const ar of [false, true]) {
      const s = at({ ar }); s.step(1);
      const q = s.r.stones[0]!;
      s.pos.set(q.x, 2, q.z - 1); s.move.heading = Math.PI; s.step(1); expect(s.prompts.has("read")).toBe(false);
      s.move.heading = 0; s.step(1); s.prompts.get("read")!();
      expect(s.card.hidden).toBe(false); expect(s.card.children[0]!.textContent).toBe(ar ? PLAQUES.towers!.name.ar : "Kuwait Towers");
      expect(s.step(0.5, { moveX: 0.4 }).moveX).toBe(0); expect(s.r.reading).toBe(true);
      expect(s.prompts.has("read")).toBe(true);
      if (ar) s.step(0.2, { moveY: 1 }); else { s.taps.add("B"); s.step(0.1); }
      expect(s.r.reading).toBe(false); expect(s.card.hidden).toBe(true); expect(s.prompts.has("read")).toBe(false);
      // (and by the button that opened it)
      s.step(1); s.prompts.get("read")!(); s.prompts.get("read")!(); expect(s.r.reading).toBe(false);
    }
  });
});

import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { buildTabs, MenuPlace, type MenuHooks } from "../src/playground/ui/menuModel";
import type { ChoiceRow, Row } from "../src/playground/ui/settingsModel";
import { Dressing } from "../src/playground/wardrobe/Dressing";
import { another, GROUPS, lookFor, Mirror } from "../src/playground/wardrobe/mirror";
import { ROBED, surprise, WOOL } from "../src/playground/wardrobe/surprise";
import { Options } from "../src/engine/core/options";
import { AGALS, CLOTHS, CUTS, DRAPES, HEADS, OUTFITS, ROBES } from "../src/engine/character/people/player";

/** The wardrobe's tab in the menu, and what it tells the dressing room. */

const choice = (id: string, of: string[], hidden?: () => boolean): ChoiceRow & { now: string } => {
  const r = { kind: "choice" as const, id, label: id, about: "", now: of[0]!, choices: () => of.map(value => ({ value, label: value })), get: () => r.now, set: (v: string) => { r.now = v; }, ...(hidden ? { hidden } : {}) };
  return r as never;
};
function tabs(rows: Row[], reset = vi.fn()) {
  const settings = { pages: [{ id: "display", title: "Display", rows: [choice("d", ["a", "b"])] }, { id: "wardrobe", title: "Wardrobe", rows }], reset, waiting: () => false, restart: () => {}, about: () => ["", ""] as const, onChange: () => {} };
  const hooks: MenuHooks = { viewpoints: [], visit: () => {}, photo: () => {}, resume: () => {}, settings };
  return { all: buildTabs(hooks, { leave: f => f(), device: () => "keyboard" as never, credits: [] }), reset };
}

describe("the wardrobe in the menu", () => {
  it("has a tab of its own, its rows by what they're about, and isn't among the settings", () => {
    const { all } = tabs([choice("you.wears", ["dishdasha", "polo"]), choice("you.head", ["ghutra", "cap"]), choice("you.beard", ["full", "none"]), choice("you.brandNew", ["1", "2"])]);
    const w = all.find(t => t.id === "wardrobe")!;
    expect(w.entries.map(e => e.title)).toEqual(["Clothes", "Headdress", "Face", "Surprise me", "As you came"]);
    expect(w.entries[0]!.rows!.map(r => (r as ChoiceRow).id)).toEqual(["you.wears", "you.brandNew"]);
    expect(all.find(t => t.id === "settings")!.entries.map(e => e.title)).toEqual(["Display"]);
  });

  it("every row of the game's own wardrobe has a place, and none is under two headings", () => {
    const rows = GROUPS.flatMap(g => g.rows);
    expect(new Set(rows).size).toBe(rows.length);
    for (const r of ["you.wears", "you.head", "you.cloth", "you.drape", "you.agal", "you.colour", "you.cut", "you.set", "you.shoes", "you.watch", "you.beard", "you.eyewear"]) expect(rows).toContain(r);
  });

  it("a heading whose rows are all away is away, and the pick steps over it", () => {
    let robe = true;
    const { all } = tabs([choice("you.wears", ["dishdasha", "polo"]), choice("you.head", ["ghutra", "cap"], () => !robe), choice("you.beard", ["full", "none"])]);
    const p = new MenuPlace(all);
    p.goTo("wardrobe");
    p.move(1);
    expect(p.entry!.title).toBe("Headdress");
    robe = false;
    p.settle();
    expect(p.entry!.title).toBe("Face");
    p.move(-1);
    expect(p.entry!.title).toBe("Clothes");
  });

  it("surprises you with another outfit, and leaves your face alone; and puts it all back", () => {
    const wears = choice("you.wears", ["dishdasha", "polo", "suit"]), beard = choice("you.beard", ["full", "none"]), shoes = choice("you.shoes", ["own", "sandals"]);
    const drape = choice("you.drape", ["classic", "back", "over", "side"], () => wears.now !== "dishdasha"), outfit = () => `${wears.now} ${wears.now === "dishdasha" ? drape.now : ""}`;
    shoes.now = "sandals";
    const { all, reset } = tabs([wears, drape, beard, shoes]), w = all.find(t => t.id === "wardrobe")!;
    for (let i = 0; i < 12; i++) { const was = outfit(); w.entries.find(e => e.id === "wardrobe.surprise")!.act!(); expect(outfit()).not.toBe(was); expect(beard.now).toBe("full"); expect(shoes.now).toBe("own"); }
    w.entries.find(e => e.id === "wardrobe.reset")!.act!();
    expect(reset).toHaveBeenCalledWith("wardrobe");
  });
});

describe("a surprise", () => {
  const dice = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const many = Array.from({ length: 3000 }, (_, i) => surprise(OUTFITS.filter(o => o !== "dishdasha"), dice(i * 7919 + 1)));

  it("is a whole outfit: the long cords with a starched ghutra only, wool with a robe of the season, a check with a shemagh", () => {
    for (const s of many) {
      if (s["you.wears"] !== "dishdasha") { expect(s["you.set"]).toBeDefined(); expect(s["you.head"]).toBeUndefined(); continue; }
      const { "you.head": head, "you.cloth": cloth, "you.drape": drape, "you.agal": agal, "you.colour": robe } = s;
      if (head === "cap" || head === "bare") { expect(cloth).toBeUndefined(); expect(s["you.cut"]).toBe("kuwait"); continue; }
      // (an Omani's cap and turban go with his robe, and with nobody else's)
      expect(s["you.cut"] === "oman").toBe(head === "kumma" || head === "massar");
      if (s["you.cut"] === "oman") continue;
      expect(CLOTHS[head as "ghutra" | "shemagh"] as readonly string[]).toContain(cloth);
      expect(Object.keys(ROBES)).toContain(robe);
      if (agal === "cords") expect([head, drape, robe]).toEqual(["ghutra", "cobra", "white"]);
      if (/^wool_/.test(cloth!)) { expect(robe).not.toBe("white"); expect(WOOL[robe!]).toContain(cloth); }
      if (head === "ghutra" && /^(own|self)/.test(cloth!)) expect(["white", "cream"]).toContain(robe);
      if (drape === "wrap") expect(cloth).toMatch(/^wool_/);
    }
  });

  it("comes with every sort in time, and nothing the wardrobe hasn't got", () => {
    expect(new Set(many.map(s => s["you.wears"])).size).toBe(OUTFITS.length);
    for (const [, o] of Object.values(ROBED)) { for (const d of o.drapes) expect(DRAPES).toContain(d); for (const a of o.agals) expect(AGALS).toContain(a); }
    expect(new Set(many.map(s => s["you.drape"])).size).toBeGreaterThan(10);
    expect(new Set(many.map(s => s["you.cut"] ?? "none"))).toEqual(new Set(["none", ...CUTS]));
    expect(new Set(many.map(s => s["you.head"] ?? "none"))).toEqual(new Set(["none", ...HEADS]));
    // (the settings take every one of them)
    const o = new Options(null as never);
    for (const s of many.slice(0, 300)) for (const [k, v] of Object.entries(s)) { o.set(k as "you.wears", v as never); expect(o.get(k as "you.wears")).toBe(v); }
  });
});

describe("the mirror", () => {
  it("looks at what's being chosen, turned back towards you for each; from the front whenever it opens", () => {
    const m = new Mirror();
    m.show(true);
    m.turn(3);
    m.zoom(9);
    expect(m.near).toBe(1);
    m.see("all");
    expect(m.turned).toBe(3);
    m.see(lookFor("you.shoes"));
    expect([m.look, m.near]).toEqual(["feet", 0]);
    expect(m.turned).toBeLessThan(1.3);
    m.show(false);
    m.show(true);
    expect([m.look, m.turned]).toEqual(["all", 0]);
    expect(lookFor("something.else")).toBe("all");
  });

  it("another of a row's choices is never the one it has, unless there's only that", () => {
    for (const d of [0, 0.5, 0.999, 1]) expect(another(["a", "b", "c"], "b", () => d)).not.toBe("b");
    expect(another(["a"], "a")).toBe("a");
  });
});

describe("the dressing room", () => {
  it("nothing's between the camera and you, and there's floor under you as far as is seen, whatever's looked at, on any screen", () => {
    for (const [w, h] of [[1280, 720], [844, 390], [390, 844], [2560, 1080]] as const) for (const look of ["all", "head", "face", "chest", "feet"] as const) for (const near of [0, 1]) {
      const m = new Mirror(); m.show(true); m.see(look); m.zoom(near);
      // (the room beside the lists, or under them on a phone held upright)
      m.box = w > h ? { x: w * 0.58, y: h * 0.16, w: w * 0.4, h: h * 0.72 } : { x: 0, y: h * 0.12, w, h: h * 0.4 };
      const d = new Dressing({ domElement: { clientWidth: w, clientHeight: h } } as never, null as never, m, false); d.update(1 / 60);
      const scene = (d as unknown as { scene: THREE.Scene }).scene, ray = new THREE.Raycaster();
      d.camera.updateMatrixWorld(true); d.camera.updateProjectionMatrix(); scene.updateMatrixWorld(true);
      for (const y of [0.1, 0.9, 1.7]) {
        const to = new THREE.Vector3(0, y, 0), far = to.distanceTo(d.camera.position);
        ray.set(d.camera.position, to.sub(d.camera.position).normalize()); ray.far = far - 0.05;
        expect(ray.intersectObjects(scene.children).length, `${w}×${h} ${look} ${y}`).toBe(0);
      }
      ray.far = Infinity;
      for (const [x, y] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) { ray.setFromCamera(new THREE.Vector2(x * 0.99, y * 0.99), d.camera); expect(ray.intersectObjects(scene.children).length, `${w}×${h} ${look} corner ${x},${y}`).toBeGreaterThan(0); }
      d.dispose();
    }
  });
});

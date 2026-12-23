/**
 * What's built stands on its ground: the plots graded level for the big sites are where the sites are,
 * their paving's neither under the ground nor hanging over it, what's planted and set out stands on
 * something, and the farms' and oil fields' models stand on slopes without a gap under them.
 */
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PROP_SPOTS } from "../src/world/env/propSpots";
import { TREE_SPOTS } from "../src/world/env/treeSpots";
import { Kit } from "../src/world/kit/Kit";
import { craft, dayBoat } from "../src/world/kit/lib/boats";
import { mallBlock } from "../src/world/kit/lib/malls";
import { newLife } from "../src/world/kit/lib/places";
import { PropKind } from "../src/world/real/infra/data";
import { propModel, propScale } from "../src/world/real/infra/parts";
import { standing } from "../src/world/real/infra/RealInfra";
import { RealSites } from "../src/world/real/RealSites";
import { levelled, PAD_EASE, PADS, padsOver } from "../src/world/real/sitePads";
import { siteCtx, siteSteps } from "../src/world/real/sitesBuilder";
import { allSites, footCentre, type Site } from "../src/world/real/sites";
import { decodeOverview } from "../src/world/real/tiles";
import { LandAt } from "./helpers/landAt";

const DIR = "public/assets/real/", index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as { borders: never };
const SITES = allSites(decodeOverview(readFileSync(DIR + "overview.bin")).roads, index.borders), land = new LandAt(SITES);

beforeAll(() => {
  // (the signs are drawn on a canvas: any will do here)
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});
afterAll(() => vi.unstubAllGlobals());

const baseOf = (s: Site) => new RealSites({ scene: new THREE.Scene(), world: land as never, physics: null, lamps: null }, [s]).baseOf(s);

describe("the plots graded for the sites", () => {
  it("are each where their site is, turned as it is", () => {
    for (const [id, x, z, turn, hw, hd] of PADS) {
      const s = SITES.find(q => q.id === id.split(":")[0]);
      expect(s, id).toBeTruthy();
      const [cx, cz] = footCentre(s!), off = Math.hypot(cx - x, cz - z);
      // (a part of a park's grounds is somewhere within them)
      if (id.includes(":")) { expect(off, id).toBeLessThan(Math.max(s!.foot[0], s!.foot[1]) * 0.75); continue; }
      expect(off, `${id} is ${off.toFixed(1)} m from its plot`).toBeLessThan(Math.min(hw, hd) * 0.8);
      const d = ((turn - s!.yaw * 180 / Math.PI) % 90 + 90) % 90;
      expect(Math.min(d, 90 - d), `${id}'s turn`).toBeLessThan(1);
    }
  });

  it("lie flat at their height, ease back to the ground round them, and leave the shore alone", () => {
    for (const p of PADS) {
      const [id, x, z, turn, hw, hd, round, y] = p, only = [p], rough = (a: number, b: number) => y + Math.sin(a * 0.1) + Math.cos(b * 0.07), a = turn * Math.PI / 180;
      expect(levelled(only, x, z, rough(x, z), 100), id).toBeCloseTo(y, 3);
      const far = Math.max(hw, hd) * 1.5 + round + PAD_EASE + 5, fx = x + Math.sin(a) * far, fz = z + Math.cos(a) * far;
      expect(levelled(only, fx, fz, rough(fx, fz), 100), id).toBeCloseTo(rough(fx, fz), 5);
      expect(levelled(only, x, z, rough(x, z), 0), `${id} at the water`).toBeCloseTo(rough(x, z), 5);
      expect(padsOver(x - 1, z - 1, x + 1, z + 1)).toContain(p);
    }
  });

  it("meet the streets beside them with a slope, never a step", () => {
    // (the plots streets run along or across, whose ground is kept down for them: ground.ts `clear`)
    for (const id of ["fanar", "museum", "cbk", "alshaya", "sadaqa"]) {
      const [, x, z, turn, hw, hd] = PADS.find(p => p[0] === id)!, a = turn * Math.PI / 180, C = Math.cos(a), N = Math.sin(a);
      for (let i = 0; i < 24; i++) {
        // (out along each side from inside the plot to past where it's eased back)
        const s = i % 4, t = (Math.floor(i / 4) + 0.5) / 6 * 1.8 - 0.9, at = (o: number): number => {
          const u = s < 2 ? (s ? 1 : -1) * (hw + o) : t * hw, v = s < 2 ? t * hd : (s === 2 ? 1 : -1) * (hd + o);
          return land.heightAt(x + u * C + v * N, z - u * N + v * C);
        };
        for (let o = -4, h = at(-6); o <= PAD_EASE + 4; o += 2) { const n = at(o); expect(Math.abs(n - h), `${id}, side ${s}, ${t.toFixed(2)} along, ${o} m out`).toBeLessThan(0.7); h = n; }
      }
    }
  });

  it("are at the height their site's built at", () => {
    for (const id of ["mosque", "museum", "jaber", "camp1", "pens3", "field-burgan", "fountain", "dickson"]) {
      const s = SITES.find(q => q.id === id)!, pad = PADS.find(p => p[0] === id)!;
      expect(Math.abs(baseOf(s) - pad[7]), `${id}: built at ${baseOf(s).toFixed(2)}, graded to ${pad[7]}`).toBeLessThan(0.05);
    }
  });
});

describe("the sites on their ground", () => {
  // [site, paving under the ground (m²), of it as much as may be]
  const LOOK: [string, number][] = [["mosque", 30], ["museum", 60], ["souq", 60], ["camp1", 10], ["dickson", 10], ["fountain", 20], ["shaheed1", 120]];
  for (const [id, most] of LOOK) it(`${id}: its paving's on top of the ground, its trees and furniture stand on something`, () => {
    const s = SITES.find(q => q.id === id)!, y = baseOf(s);
    TREE_SPOTS.list.length = 0; PROP_SPOTS.list.length = 0;
    const kit = new Kit(id, undefined, 96, [s.x, s.z]), c = siteCtx(s, y, newLife(), { heightAt: land.heightAt, coastAt: (x, z) => land.coastAt(x, z), onRoad: land.onRoad });
    for (const st = siteSteps(kit, c, y); !st.next().done;);
    // (a camp's water tank is up on a steel stand)
    const spots = [...TREE_SPOTS.list, ...PROP_SPOTS.list].filter(t => t.kind !== "tank") as { x: number; y: number; z: number }[], over = spots.map(t => land.heightAt(t.x, t.z));
    kit.group.updateMatrixWorld(true);
    let under = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    kit.group.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const p = m.geometry.getAttribute("position"), ix = m.geometry.index, N = ix ? ix.count : p.count, at = (v: THREE.Vector3, k: number) => v.fromBufferAttribute(p, ix ? ix.getX(k) : k).applyMatrix4(m.matrixWorld);
      for (let k = 0; k + 2 < N; k += 3) {
        at(A, k); at(B, k + 1); at(C, k + 2);
        n.subVectors(B, A).cross(e.subVectors(C, A));
        // (floors: facing up)
        const L = n.length(); if (n.y < L * 0.9) continue;
        const x = (A.x + B.x + C.x) / 3, yy = (A.y + B.y + C.y) / 3, z = (A.z + B.z + C.z) / 3, area = n.y / 2;
        if (area > 0.5) { const d = land.heightAt(x, z) - yy; if (d > 0.03 && d < 1.5) under += area; }
        // (what stands on it)
        for (let q = 0; q < spots.length; q++) {
          const t = spots[q]!; if (yy < over[q]! || yy > t.y + 0.35) continue;
          const f = (a: THREE.Vector3, b: THREE.Vector3) => (b.x - a.x) * (t.z - a.z) - (b.z - a.z) * (t.x - a.x), u = f(A, B), v = f(B, C), w = f(C, A);
          if ((u <= 0 && v <= 0 && w <= 0) || (u >= 0 && v >= 0 && w >= 0)) over[q] = Math.max(over[q]!, yy);
        }
      }
    });
    expect(under, "m² of paving under the ground").toBeLessThan(most);
    const loose = spots.filter((t, q) => t.y - over[q]! > 0.12);
    expect(loose.slice(0, 5).map(t => [(t as { kind?: string }).kind, t.x.toFixed(1), t.z.toFixed(1), (t.y - over[spots.indexOf(t)]!).toFixed(2)].join(" ")), `${loose.length} of ${spots.length} hang over it`).toEqual([]);
  }, 60000);
});

describe("the farms' and the oil fields' models", () => {
  it("stand on a slope with nothing under them but ground", () => {
    // (one metre in twelve, and rolling: steeper than nearly anywhere they are)
    const h = (x: number, z: number) => 20 + x * 0.05 - z * 0.06 + Math.sin(x * 0.05) * 0.3;
    const sizes: [PropKind, number, number, number][] = [[PropKind.Well, 0, 0, 0], [PropKind.Pump, 0, 0, 0], [PropKind.Tank, 9, 0, 10], [PropKind.Transformer, 6, 4, 4], [PropKind.Control, 12, 8, 5], [PropKind.Shed, 12, 9, 4.5], [PropKind.Farmhouse, 0, 0, 0], [PropKind.Gate, 6, 0, 0], [PropKind.Vessel, 0, 0, 0], [PropKind.GantryRow, 0, 0, 0], [PropKind.Greenhouse, 40, 9, 3.6], [PropKind.Solar, 40, 0, 0]];
    for (const [kind, a, b, c] of sizes) for (const yaw of [0, 0.7, 2.2]) {
      const g = propModel(kind, 0)!, [sx, sy, sz] = propScale(kind, a, b, c), { y, lean } = standing(kind, 30, -40, yaw, sx, sz, c, h);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!, slope = Math.tan(lean), co = Math.cos(yaw), si = Math.sin(yaw), green = kind === PropKind.Greenhouse;
      for (const u of [min.x * sx, max.x * sx]) for (const v of [min.z * sz, max.z * sz]) {
        const foot = y + min.y * sy + (green ? -slope * v : slope * u), gap = foot - h(30 + u * co + v * si, -40 - u * si + v * co);
        expect(gap, `kind ${kind} turned ${yaw}: ${gap.toFixed(2)} m of air under a corner`).toBeLessThan(0.05);
      }
    }
  });
});

describe("the buildings' parts and the boats", () => {
  const points = (draw: (k: Kit) => void): THREE.Vector3[] => {
    const k = new Kit("parts"), out: THREE.Vector3[] = []; draw(k);
    k.build().traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.getAttribute("position"); for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i)); });
    return out;
  };

  it("a mall's windows are on its walls, whichever way round its outline runs (they hung out past its corners)", () => {
    const ring: [number, number][] = [[-60, -40], [60, -40], [60, 40], [-60, 40]];
    for (const r of [ring, [...ring].reverse()]) {
      const ps = points(k => mallBlock(k, r, () => 0, newLife(), { h: 20, name: { ar: "سوق", en: "Mall" }, seed: 3, doors: 1 } as Parameters<typeof mallBlock>[4]));
      // (its one way in stands out on a short side; the long sides have only their piers, sills and coping)
      const out = ps.filter(p => Math.abs(p.z) > 41), all = ps.filter(p => Math.abs(p.z) > 39.9);
      expect(all.length).toBeGreaterThan(300);
      expect(out.length).toBe(0);
    }
  });

  it("the marinas' boats sit in the water: the keel under it, the rail over it, narrowing to the bow", () => {
    for (const draw of [(k: Kit) => craft(k, 4, 14), (k: Kit) => craft(k, 9, 18), (k: Kit) => dayBoat(k, 8, "#1f5f9a")]) {
      const ps = points(draw), z1 = Math.max(...ps.map(p => p.z)), wide = (a: number, b: number) => Math.max(...ps.filter(p => p.y < 1.6 && p.z >= a && p.z <= b).map(p => Math.abs(p.x)));
      expect(Math.min(...ps.map(p => p.y))).toBeLessThan(-0.4);
      expect(Math.max(...ps.map(p => p.y))).toBeGreaterThan(1);
      expect(wide(z1 - 0.6, z1)).toBeLessThan(wide(-1, 2) * 0.35);
    }
  });
});

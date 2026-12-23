import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join, Kind, type Part } from "../src/world/real/roadside/signMesh";
import { cameraPart, cantileverPart, CAMERA, gantryPart, namePart, PANEL, postPart } from "../src/world/real/roadside/signParts";
import { SIGN_ART, SIGN_FIELDS, type SignId } from "../src/world/real/roadside/signArt";

/** The roadside's signs and cameras as shapes: whole, the right way out, their real sizes, the plain ones the same size as the close ones. */
const IDS = Object.keys(SIGN_ART) as SignId[];
const parts: [string, (near: boolean) => Part][] = [
  ...IDS.map(id => [id, (near: boolean) => postPart([id], 1, 2.1, near)] as [string, (n: boolean) => Part]),
  ["limit and note", n => postPart(["speed-100"], 1.5, 2.1, n, true)],
  ["two", n => postPart(["roundabout", "give-way"], 1, 2.1, n)],
  ["name", namePart],
  ["gantry", n => gantryPart(12, [{ x: -3.2, w: 6.2, green: true }, { x: 3.4, w: 6.2, green: false }], n)],
  ["cantilever", n => cantileverPart(9, 3, 5, true, n)],
  ["column camera", n => cameraPart("column", n)],
  ["pole camera", n => cameraPart("pole", n)],
];
const box = (p: Part, kinds?: number[]) => {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.n; i++) if (!kinds || kinds.includes(p.sg[i * 4]! / 16)) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k]!, p.pos[i * 3 + k]!); b[k + 3] = Math.max(b[k + 3]!, p.pos[i * 3 + k]!); }
  return b as [number, number, number, number, number, number];
};

describe("the signs' and cameras' shapes", () => {
  it("turns every face the way its corners' normals point, none without area to speak of", () => {
    for (const [name, make] of parts) for (const near of [true, false]) {
      const p = make(near);
      let bad = 0;
      for (let i = 0; i < p.idx.length; i += 3) {
        const [a, b, c] = [p.idx[i]! * 3, p.idx[i + 1]! * 3, p.idx[i + 2]! * 3], P = p.pos;
        const u = [P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!], v = [P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!];
        const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        const l = Math.hypot(...n);
        if (l < 1e-9) continue;
        for (const q of [a, b, c]) if ((n[0]! * p.nor[q]! + n[1]! * p.nor[q + 1]! + n[2]! * p.nor[q + 2]!) / l < 20) bad++;
      }
      expect(bad, `${name} ${near ? "near" : "plain"}`).toBe(0);
    }
  });

  it("keeps the same size close to and from afar", () => {
    for (const [name, make] of parts) {
      const a = box(make(true), [Kind.Field, Kind.FieldGreen, Kind.Letter, Kind.Glass]), b = box(make(false), [Kind.Field, Kind.FieldGreen, Kind.Letter, Kind.Glass]);
      for (let k = 0; k < 6; k++) expect(Math.abs(a[k]! - b[k]!), `${name} ${k}`).toBeLessThan(0.04);
    }
  });

  it("is plain enough from afar, and not dear close to", () => {
    const tris = (n: string, near: boolean) => parts.find(p => p[0] === n)![1](near).idx.length / 3;
    for (const id of IDS) { expect(tris(id, false), id).toBeLessThan(150); expect(tris(id, true), id).toBeLessThan(1100); }
    expect(tris("gantry", false)).toBeLessThan(1600);
    expect(tris("gantry", true)).toBeLessThan(3500);
    expect(tris("column camera", true)).toBeLessThan(2200);
    expect(tris("column camera", false)).toBeLessThan(260);
  });

  it("hangs them at the real heights", () => {
    // (a plate's foot over a head, a panel's over a lorry)
    for (const id of IDS) { const b = box(postPart([id], 1, 2.1, true), [Kind.Field, Kind.FieldGreen]); expect(b[1], id).toBeGreaterThan(2.09); expect(b[3] - b[0], id).toBeCloseTo(SIGN_ART[id].w, 1); }
    const g = box(parts.find(p => p[0] === "gantry")![1](true), [Kind.Letter]);
    expect(g[1]).toBeGreaterThanOrEqual(PANEL.y);
    for (const k of ["column", "pole"] as const) { const b = box(cameraPart(k, true)); expect(b[4]).toBeGreaterThan(CAMERA[k].high - 0.15); expect(b[4]).toBeLessThan(CAMERA[k].high + 0.1); expect(CAMERA[k].lens[1]).toBeLessThan(b[4]); }
  });

  it("joins what's stamped, turned and moved, its lettering in its own place", () => {
    const p = namePart(false), a = join([{ part: p, x: 1005, y: 3, z: 2010, yaw: Math.PI / 2, seed: 7, rects: [[0.25, 0.5, 0.5, 0.75]] }, { part: p, x: 1010, y: 0, z: 2000, yaw: 0, seed: 9 }], [1000, 2000])!;
    expect(a.pos.length).toBe(p.n * 6);
    // (its +x turned to −z)
    const far = box(p)[3];
    let z = Infinity;
    for (let i = 0; i < p.n; i++) z = Math.min(z, a.pos[i * 3 + 2]!);
    expect(z).toBeCloseTo(10 - far, 3);
    const u: number[] = [], v: number[] = [];
    for (let i = 0; i < p.n; i++) if (p.slot[i] === 0) { u.push(a.uv[i * 2]! / 65535); v.push(a.uv[i * 2 + 1]! / 65535); }
    expect(Math.min(...u)).toBeCloseTo(0.25, 3); expect(Math.max(...u)).toBeCloseTo(0.5, 3); expect(Math.min(...v)).toBeCloseTo(0.5, 3); expect(Math.max(...v)).toBeCloseTo(0.75, 3);
    expect(a.col[3]).toBe(7);
    expect(Math.max(...a.idx)).toBe(p.n * 2 - 1);
  });
});

describe("the signs' picture", () => {
  it("has every sign in it, none over another, and is there", () => {
    expect(existsSync(`public/assets/signs/${SIGN_FIELDS.file}`)).toBe(true);
    const g = SIGN_FIELDS.reach;
    for (const id of IDS) { const s = SIGN_ART[id]; expect(s.x).toBeGreaterThanOrEqual(g); expect(s.x + s.pw + g).toBeLessThanOrEqual(SIGN_FIELDS.w); expect(s.y + s.ph + g).toBeLessThanOrEqual(SIGN_FIELDS.h); expect(s.h / s.w).toBeCloseTo(s.ph / s.pw, 2); }
    for (const a of IDS) for (const b of IDS) if (a < b) { const p = SIGN_ART[a], q = SIGN_ART[b]; expect(p.x + p.pw + g <= q.x - g || q.x + q.pw + g <= p.x - g || p.y + p.ph + g <= q.y - g || q.y + q.ph + g <= p.y - g, `${a} ${b}`).toBe(true); }
  });
  it("credits every sign", () => {
    const credits = readFileSync("public/assets/signs/CREDITS.md", "utf8");
    for (const id of IDS) expect(credits, id).toContain(`\`${id}\``);
  });
});

/**
 * The terminal's people, drawn: everybody in two draws (those with hair in strands, and the rest), each one
 * their own mesh, clothes, face and height. The people's own material does the colouring (people/material.ts);
 * what it asks of each person comes from a picture here instead of from uniforms, and so does how they stand
 * (pose.ts). Near you the finer meshes are put in, as they're sewn, off the page's thread.
 *
 * Indoors the sky and the sun don't reach them: the hall's own light does (`HALL`).
 */
import * as THREE from "three";
import type { CharacterAssets } from "../../../engine/character/assets";
import { figureOf, paintOf, wearOf } from "../../../engine/character/people/look";
import { PersonMaterial } from "../../../engine/character/people/material";
import { sew, unpack } from "../../../engine/character/people/tailor";
import type { BodyParams } from "../../../engine/character/params";
import type { Figure } from "../../../engine/character/people/build";
import { ACROSS, Poses, WALKS, type Body, type Clip } from "./pose";

/** the light in the halls: from above and from below, by the hour (People.ts sets it) */
export const HALL = { over: { value: new THREE.Color(1.6, 1.55, 1.45) }, under: { value: new THREE.Color(0.7, 0.66, 0.6) }, key: { value: new THREE.Color(0.9, 0.88, 0.84) }, from: { value: new THREE.Vector3(0.3, 0.5, 0.8).normalize() } };
/** the light by itself, for whatever else is in there and isn't the halls' own (cases, trolleys) */
export const LIGHT_HEAD = /* glsl */ `uniform vec3 hOver; uniform vec3 hUnder; uniform vec3 hKey; uniform vec3 hFrom;
vec3 hallLight(vec3 n) { return mix(hUnder, hOver, n.y * 0.5 + 0.5) + hKey * pow(max(0.0, dot(n, hFrom) * 0.6 + 0.4), 1.5); }`;
export const lightOf = (u: Record<string, THREE.IUniform>): void => { u.hOver = HALL.over; u.hUnder = HALL.under; u.hKey = HALL.key; u.hFrom = HALL.from; };

/** what's in the material that isn't anybody's own */
const SHARED = new Set(["uLegs", "uHips", "uSkinIs", "uEye", "uRobeIs", "uHung", "uSea", "uEyes", "uNeck"]);
type Uniforms = Record<string, THREE.IUniform>;
/** what the people's shader asks of each person: their uniforms by name, and where in their row each is kept */
interface Row { name: string; at: number; many: number; size: number }
export function rowOf(u: Uniforms): { rows: Row[]; wide: number } {
  const rows: Row[] = []; let at = 0;
  for (const [name, { value }] of Object.entries(u)) {
    if (SHARED.has(name) || value === null || (value as THREE.Texture)?.isTexture) continue;
    const many = Array.isArray(value) ? value.length : 1, v = Array.isArray(value) ? value[0] : value, size = typeof v === "number" ? 1 : (v as THREE.Vector4).isVector4 ? 4 : (v as THREE.Vector2).isVector2 ? 2 : 3;
    rows.push({ name, at, many, size }); at += many;
  }
  return { rows, wide: at };
}
const SWIZZLE = ["", "x", "xy", "xyz", "xyzw"];
/** the shader's text with everybody's own numbers read from the picture `uWho`, a row each */
export function shared(text: string, rows: readonly Row[], who: string): string {
  let head = "";
  for (const r of rows) {
    const had = text; text = text.replace(new RegExp(`uniform\\s+\\w+\\s+${r.name}\\s*(\\[[^\\]]*\\])?\\s*;`, "g"), "");
    if (had === text) continue;
    if (r.many > 1) text = text.replace(new RegExp(`\\b${r.name}\\s*\\[\\s*(\\w+)\\s*\\]`, "g"), `texelFetch(uWho, ivec2(${r.at} + int($1), ${who}), 0).${SWIZZLE[r.size]}`);
    else head += `#define ${r.name} (texelFetch(uWho, ivec2(${r.at}, ${who}), 0).${SWIZZLE[r.size]})\n`;
  }
  return text.replace("#include <common>", `#include <common>\nuniform highp sampler2D uWho;\n${head}`);
}
const BONES = /* glsl */ `
uniform highp sampler2D uPose;
uniform highp sampler2D uNow;
flat varying int vWho;
varying vec2 vAir;
const mat4 bindMatrix = mat4(1.0);
const mat4 bindMatrixInverse = mat4(1.0);
// where in the poses' picture they are (two moments and how much of each), how much sun gets to them, how much of them shows
vec4 pNow; 
float pHigh;
vec4 poseAt(float x, float row) { return textureLod(uPose, vec2((x + 0.5) / ${ACROSS}.0, (row + 0.5) / pHigh), 0.0); }
mat4 getBoneMatrix(const in float i) {
  float x = floor(i + 0.01) * 3.0;
  vec4 a = poseAt(x, pNow.x), b = poseAt(x + 1.0, pNow.x), c = poseAt(x + 2.0, pNow.x);
  if (pNow.z > 0.001) { a = mix(a, poseAt(x, pNow.y), pNow.z); b = mix(b, poseAt(x + 1.0, pNow.y), pNow.z); c = mix(c, poseAt(x + 2.0, pNow.y), pNow.z); }
  return transpose(mat4(a, b, c, vec4(0.0, 0.0, 0.0, 1.0)));
}`;

function material(kit: ConstructorParameters<typeof PersonMaterial>[0], some: BodyParams, cards: boolean, tex: { pose: THREE.Texture; who: THREE.Texture; now: THREE.Texture }, rows: readonly Row[]): PersonMaterial {
  const m = new PersonMaterial(kit), was = m.onBeforeCompile;
  m.dress(paintOf(some.look, wearOf(some)), "m", 0, cards);
  m.defines!.USE_SKINNING = "";
  m.customProgramCacheKey = () => `terminal people ${cards}`;
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r);
    sh.uniforms.uPose = { value: tex.pose }; sh.uniforms.uWho = { value: tex.who }; sh.uniforms.uNow = { value: tex.now }; lightOf(sh.uniforms as Uniforms);
    sh.vertexShader = shared(sh.vertexShader, rows, "vWho")
      .replace("#include <skinning_pars_vertex>", "")
      .replace("#include <common>", `#include <common>\n${BONES}`)
      .replace("#include <batching_vertex>", `#include <batching_vertex>
vWho = int(getIndirectIndex(gl_DrawID)); pNow = texelFetch(uNow, ivec2(0, vWho), 0); vAir = vec2(pNow.w, texelFetch(uNow, ivec2(1, vWho), 0).x); pHigh = float(textureSize(uPose, 0).y);`);
    // (what's shared between everybody is worked out after they're known who they are)
    sh.fragmentShader = shared(sh.fragmentShader, rows, "vWho")
      .replace("#include <common>", `#include <common>\nflat varying int vWho;\nvarying vec2 vAir;\n${LIGHT_HEAD}`)
      .replace("void main() {", `void main() {
  if (vAir.y < 0.99) { vec2 d = mod(floor(gl_FragCoord.xy), 4.0); float o = mod(d.x * 5.0 + d.y * 7.0 + d.x * d.y * 3.0, 16.0) / 16.0; if (o >= vAir.y) discard; }`)
      .replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= vAir.x;")
      .replace("#include <opaque_fragment>", `if (vAir.x < 0.99) {
  vec3 indoors = hallLight(transformDirectionByInverseViewMatrix(normal, viewMatrix)) * clothHollow * material.diffuseContribution;
  outgoingLight = mix(indoors * (1.0 + clothRim) + reflectedLight.directDiffuse * 0.5 + (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * 0.35 + totalEmissiveRadiance, outgoingLight, vAir.x);
}
#include <opaque_fragment>`);
  };
  return m;
}

/** what's known of how somebody stands just now */
interface Now { clip: string; from: number; was: number; fade: number; high: number; x: number; z: number }
interface Drawn { id: number; batch: Batch | null; at: number; cards: boolean; body: Body; figure: Figure; height: number; scale: number; look: BodyParams; far: THREE.BufferGeometry | null; farId: number; slot: Slot | null; asked: number; now: Now; row: number }
interface Slot { id: number; level: number; of: Drawn | null }
interface Batch { mesh: THREE.BatchedMesh; who: THREE.DataTexture; now: THREE.DataTexture; mat: PersonMaterial; slots: Slot[]; people: Drawn[] }

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** how long one way of standing takes to become another, s */
const FADE = 0.38;

export class Bodies {
  readonly group = new THREE.Group();
  readonly poses = new Poses();
  readonly people: Drawn[] = [];
  readonly batches: Batch[] = [];
  ready = false;
  /** drawn just now, and how many triangles of them */
  readonly stats = { drawn: 0, triangles: 0, sewn: 0 };
  private gone = false;
  constructor(private readonly assets: CharacterAssets, private readonly o: { mobile: boolean }) { this.group.name = "terminal people"; }

  /** everything it takes: the poses, everybody's mesh, the two batches (a piece at each `next()`) */
  *make(lookOf: (k: number) => BodyParams, children: readonly boolean[]): Generator<void, void, void> {
    const kit = this.assets.people!.kit, tailor = this.assets.people!.tailor, far = kit.levels - 1;
    let more = false; void this.assets.more.then(() => { more = true; }, () => { more = true; }); while (!more) { yield; if (this.gone) return; }
    yield* this.poses.bake(this.assets); if (this.gone) { this.poses.dispose(); return; }
    let left = children.length;
    for (const [id, kid] of children.entries()) {
      const look = lookOf(id); yield; if (this.gone) return;
      const figure = figureOf(look, wearOf(look)), body: Body = look.sex === "male" ? (kid ? "boy" : "m") : kid ? "girl" : "f";
      const d: Drawn = { id, batch: null, at: -1, cards: figure.parts.some(n => n.startsWith("hair_")), body, figure, height: look.height / 100, scale: look.height / 100 / this.poses.of[body].tall, look, far: null, farId: -1, slot: null, asked: 0, now: { clip: "", from: 0, was: 0, fade: 0, high: 1, x: 0, z: 0 }, row: 0 };
      this.people.push(d);
      const take = (g: THREE.BufferGeometry): void => { d.far = g; left--; this.stats.sewn++; };
      if (tailor && !tailor.lost) {
        while (!tailor.free && !tailor.lost) { yield; if (this.gone) return; }
        tailor.make({ figure, level: far, net: null, drape: null }, s => { if (this.gone) return; take(unpack(s ?? sew(kit, { figure, level: far, net: null, drape: null })).shape); });
      } else { take(unpack(sew(kit, { figure, level: far, net: null, drape: null })).shape); yield; }
      if (this.gone) return;
    }
    while (left > 0) { yield; if (this.gone) return; }
    // the pictures' rows and the meshes, in two lots
    const probe = new PersonMaterial(kit), u: Uniforms = {}; probe.onBeforeCompile({ uniforms: u, vertexShader: "", fragmentShader: "" } as never, null as never);
    const { rows, wide } = rowOf(u);
    for (const cards of [false, true]) {
      const lot = this.people.filter(d => d.cards === cards); if (!lot.length) continue;
      const phone = this.o.mobile, n2 = phone ? 0 : 3, n1 = phone ? 4 : 12, fine: [number, number, number][] = [];
      if (far >= 1) for (let k = 0; k < n1; k++) fine.push([far - 1, 5200, 5900 * 3]);
      if (far >= 2) for (let k = 0; k < n2; k++) fine.push([far - 2, 12200, 18200 * 3]);
      let v = 0, i = 0; for (const d of lot) { v += d.far!.attributes.position!.count; i += d.far!.index!.count; } for (const f of fine) { v += f[1]; i += f[2]; }
      const n = lot.length, who = new THREE.DataTexture(new Float32Array(wide * n * 4), wide, n, THREE.RGBAFormat, THREE.FloatType), now = new THREE.DataTexture(new Float32Array(2 * n * 4), 2, n, THREE.RGBAFormat, THREE.FloatType);
      const mat = material(kit, lot[0]!.look, cards, { pose: this.poses.picture!, who, now }, rows), mesh = new THREE.BatchedMesh(n, v, i, mat);
      mesh.perObjectFrustumCulled = false; mesh.sortObjects = false; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.visible = false; mesh.name = `terminal people ${cards ? "2" : "1"}`;
      const b: Batch = { mesh, who, now, mat, slots: [], people: lot };
      yield;
      for (const [k, d] of lot.entries()) {
        d.batch = b; d.row = k; d.farId = mesh.addGeometry(d.far!); d.at = mesh.addInstance(d.farId); mesh.setVisibleAt(d.at, false); d.far!.dispose(); d.far = null;
        const w = wearOf(d.look); probe.dress(paintOf(d.look.look, w), d.figure.sex, d.figure.face, cards);
        for (const r of rows) { const val = u[r.name]!.value, l = Array.isArray(val) ? val : [val]; l.forEach((x: unknown, q: number) => { const a = who.image.data as Float32Array, o = (d.at * wide + r.at + q) * 4; if (typeof x === "number") a[o] = x; else (x as { toArray(a: Float32Array, o: number): void }).toArray(a, o); }); }
        if (k % 4 === 3) { yield; if (this.gone) return; }
      }
      // (a place each for the finer meshes: anything stands in it till it's wanted)
      const some = unpack(sew(kit, { figure: lot[0]!.figure, level: far, net: null, drape: null })).shape;
      for (const [level, fv, fi] of fine) { b.slots.push({ id: mesh.addGeometry(some, fv, fi), level, of: null }); }
      some.dispose(); who.needsUpdate = true; now.needsUpdate = true;
      this.batches.push(b); this.group.add(mesh); yield;
    }
    probe.dispose(); this.ready = true;
  }

  private clip(d: Drawn, name: string): Clip { const l = this.poses.of[d.body].clips; return l.get(name) ?? l.get(name.replace(/\d$/, "0")) ?? l.get(WALKS.has(name) ? "walk0" : "easy0")!; }
  /** where in the picture this way of standing is now: `t` s on, or `gone` m walked */
  private rowAt(d: Drawn, c: Clip, t: number, gone: number): number {
    const x = c.stride > 0 ? gone / (c.stride * d.scale) : t / c.time + d.id * 0.618; return c.row + (x - Math.floor(x)) * c.n;
  }

  /** everybody not said to be anywhere (place) isn't drawn */
  begin(): void { this.stats.drawn = 0; this.stats.triangles = 0; for (const b of this.batches) b.mesh.visible = false; }
  hide(id: number): void { const d = this.people[id]!; if (d.batch) d.batch.mesh.setVisibleAt(d.at, false); d.now.clip = ""; d.now.fade = 0; }
  /**
   * Somebody, there (from the group's own middle), facing `yaw`, this way: `name` a way of pose.ts; `sat` 0 … 1 on
   * the way down to a seat; how much of the sun and of themselves shows.
   */
  place(id: number, x: number, y: number, z: number, yaw: number, name: string, sat: number, t: number, dt: number, gone: number, sun: number, show: number): void {
    const d = this.people[id]!, b = d.batch; if (!b) return;
    const n = d.now, a = b.now.image.data as Float32Array, o = d.at * 8;
    // (come into sight, or been put somewhere else: as they are, not on their way there from how they last stood)
    if (Math.abs(n.x - x) + Math.abs(n.z - z) > 1.5) { n.clip = ""; n.fade = 0; } n.x = x; n.z = z;
    let row: number, was = 0, k = 0;
    if (sat > 0 && sat < 1) { const c = this.clip(d, "down"); row = c.row + sat * c.n; n.clip = "down"; n.from = row; n.fade = 0; }
    else {
      if (name !== n.clip) { if (n.clip) { n.was = n.from; n.fade = 1; } n.clip = name; }
      row = this.rowAt(d, this.clip(d, name), t, gone); n.from = row;
      if (n.fade > 0) { n.fade = Math.max(0, n.fade - dt / FADE); k = n.fade * n.fade * (3 - 2 * n.fade); was = n.was; }
    }
    a[o] = row; a[o + 1] = was; a[o + 2] = k; a[o + 3] = sun; a[o + 4] = show; b.now.needsUpdate = true;
    M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, yaw), S.setScalar(d.scale)); b.mesh.setMatrixAt(d.at, M); b.mesh.setVisibleAt(d.at, true); b.mesh.visible = true;
    this.stats.drawn++;
  }
  /** where somebody's hand is, from the group's middle (0 the left, 1 the right), as they were last placed */
  hand(id: number, side: 0 | 1, x: number, y: number, z: number, yaw: number, out: THREE.Vector3): THREE.Vector3 {
    const d = this.people[id]!, r = Math.min(this.poses.rows - 1, Math.round(d.now.from)) * 6 + side * 3, h = this.poses.hands, c = Math.cos(yaw), s = Math.sin(yaw), a = h[r]! * d.scale, b = h[r + 2]! * d.scale;
    return out.set(x + a * c + b * s, y + h[r + 1]! * d.scale, z - a * s + b * c);
  }

  /** the nearest get finer meshes: `near`: ids, the nearest first, and how far each is, m */
  refine(near: readonly (readonly [number, number])[]): void {
    const kit = this.assets.people!.kit, tailor = this.assets.people!.tailor, far = kit.levels - 1; if (!tailor || tailor.lost) return;
    for (const b of this.batches) for (let level = far - 1; level >= Math.max(0, far - 2); level--) {
      const slots = b.slots.filter(s => s.level === level); if (!slots.length) continue;
      const reach = level === far - 2 ? 3.4 : this.o.mobile ? 6 : 13, want = near.filter(([id, m]) => m < reach && this.people[id]!.batch === b).slice(0, slots.length).map(([id]) => this.people[id]!);
      for (const s of slots) if (s.of && !want.includes(s.of) && (near.find(q => q[0] === s.of!.id)?.[1] ?? 99) > reach * 1.25) this.release(s);
      for (const d of want) {
        if (d.slot && d.slot.level <= level || d.asked || !tailor.free) continue;
        const s = slots.find(q => !q.of) ?? slots.find(q => !want.includes(q.of!)); if (!s) continue;
        d.asked = 1;
        if (s.of) this.release(s); s.of = d;
        tailor.make({ figure: d.figure, level, net: null, drape: null }, sewn => {
          d.asked = 0; if (this.gone || !sewn || s.of !== d) { if (s.of === d) s.of = null; return; }
          const g = unpack(sewn).shape;
          if (g.attributes.position!.count > (level === far - 2 ? 12200 : 5200) || g.index!.count > (level === far - 2 ? 18200 : 5900) * 3) { s.of = null; g.dispose(); return; }
          b.mesh.setGeometryAt(s.id, g); g.dispose(); if (d.slot && d.slot !== s) d.slot.of = null; d.slot = s; b.mesh.setGeometryIdAt(d.at, s.id); this.stats.sewn++;
        });
      }
    }
  }
  private release(s: Slot): void { const d = s.of; s.of = null; if (d && d.slot === s) { d.slot = null; d.batch!.mesh.setGeometryIdAt(d.at, d.farId); } }

  dispose(): void { this.gone = true; for (const b of this.batches) { b.mesh.dispose(); b.mat.dispose(); b.who.dispose(); b.now.dispose(); } this.batches.length = 0; for (const d of this.people) d.far?.dispose(); this.people.length = 0; this.poses.dispose(); this.group.removeFromParent(); this.ready = false; }
}

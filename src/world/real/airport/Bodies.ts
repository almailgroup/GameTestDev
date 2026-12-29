/**
 * The terminal's people, drawn: everybody in two draws, each one their own mesh, clothes, face and height. One has
 * everyone's plainest mesh; the other the finer meshes of whoever's near you (sewn off the page's thread), on a
 * computer with the shader people in the streets have close by: threads, pores, single hairs. The people's own
 * material does the colouring (people/material.ts); what it asks of each person comes from a picture here instead
 * of from uniforms, a row each, and so does how they stand (pose.ts).
 *
 * Indoors the sky and the sun don't reach them: the hall's own light does (`HALL`).
 */
import * as THREE from "three";
import type { CharacterAssets } from "../../../engine/character/assets";
import { figureOf, paintOf, wearOf } from "../../../engine/character/people/look";
import { mimeOf } from "../../../engine/character/people/build";
import type { PeopleKit } from "../../../engine/character/people/kit";
import { brimOf, drapedAt, PersonMaterial } from "../../../engine/character/people/material";
import { sew, unpack } from "../../../engine/character/people/tailor";
import type { BodyParams } from "../../../engine/character/params";
import type { Figure } from "../../../engine/character/people/build";
import { ACROSS, HELD, Poses, WALKS, type Body, type Clip } from "./pose";

/** the light in the halls: from above and from below, by the hour (People.ts sets it) */
export const HALL = { over: { value: new THREE.Color(1.6, 1.55, 1.45) }, under: { value: new THREE.Color(0.7, 0.66, 0.6) }, key: { value: new THREE.Color(0.9, 0.88, 0.84) }, from: { value: new THREE.Vector3(0.3, 0.5, 0.8).normalize() } };
/** the light by itself, for whatever else is in there and isn't the halls' own (cases, trolleys) */
export const LIGHT_HEAD = /* glsl */ `uniform vec3 hOver; uniform vec3 hUnder; uniform vec3 hKey; uniform vec3 hFrom;
vec3 hallLight(vec3 n) { return mix(hUnder, hOver, n.y * 0.5 + 0.5) + hKey * pow(max(0.0, dot(n, hFrom) * 0.6 + 0.4), 1.5); }`;
export const lightOf = (u: Record<string, THREE.IUniform>): void => { u.hOver = HALL.over; u.hUnder = HALL.under; u.hKey = HALL.key; u.hFrom = HALL.from; };

/**
 * What's in the material that isn't anybody's own: how the kit is laid out (the pictures' places, which bones are
 * whose), the sun, the sea, and what nobody here has (a robe on a net, a head left out). Whatever else the material
 * comes to ask is taken to be a person's, and gets a place in their row by itself.
 */
export const SHARED: ReadonlySet<string> = new Set(["uLegs", "uHips", "uArms", "uChest", "uArmAt", "uSkinIs", "uEye", "uRobeIs", "uClothIs", "uHung", "uSea", "uEyes", "uNeck", "uSun", "uGround", "uDim", "uSunWay"]);
export type Uniforms = Record<string, THREE.IUniform>;
/** what the people's shader asks of each person: their uniforms by name, and where in their row each is kept */
export interface Row { name: string; at: number; many: number; size: number }
export function rowOf(u: Uniforms): { rows: Row[]; wide: number } {
  const rows: Row[] = []; let at = 0;
  for (const [name, { value }] of Object.entries(u)) {
    if (SHARED.has(name) || value === null || (value as THREE.Texture)?.isTexture) continue;
    const many = Array.isArray(value) ? value.length : 1, v = Array.isArray(value) ? value[0] : value, size = typeof v === "number" ? 1 : (v as THREE.Vector4).isVector4 ? 4 : (v as THREE.Vector2).isVector2 ? 2 : 3;
    rows.push({ name, at, many, size }); at += many;
  }
  return { rows, wide: at };
}
/** the material's own uniforms, by name */
export function uniformsOf(m: PersonMaterial): Uniforms { const u: Uniforms = {}; m.onBeforeCompile({ uniforms: u, vertexShader: "", fragmentShader: "" } as never, null as never); return u; }
/** those numbers as they are now, put in row `at` */
function write(u: Uniforms, rows: readonly Row[], wide: number, to: Float32Array, at: number): void {
  for (const r of rows) { const v = u[r.name]!.value, l = Array.isArray(v) ? v : [v]; l.forEach((x: unknown, q: number) => { const o = (at * wide + r.at + q) * 4; if (typeof x === "number") to[o] = x; else (x as { toArray(a: Float32Array, o: number): void }).toArray(to, o); }); }
}
const SWIZZLE = ["", "x", "xy", "xyz", "xyzw"];
/** `name[…]` wherever it's read, whatever's between the brackets, as `by` has it */
function indexed(text: string, name: string, by: (i: string) => string): string {
  const find = new RegExp(`\\b${name}\\s*\\[`, "g"); let out = "", from = 0;
  for (let m = find.exec(text); m; m = find.exec(text)) {
    let to = find.lastIndex, deep = 1; while (deep) { const c = text[to++]; deep += c === "[" ? 1 : c === "]" ? -1 : 0; }
    out += text.slice(from, m.index) + by(indexed(text.slice(find.lastIndex, to - 1), name, by)); find.lastIndex = from = to;
  }
  return out + text.slice(from);
}
/** the shader's text with everybody's own numbers read from the picture `uWho`, a row each (`vWho`: whose) */
export function shared(text: string, rows: readonly Row[]): string {
  let head = "";
  for (const r of rows) {
    const had = text; text = text.replace(new RegExp(`uniform\\s+(?:\\w+\\s+)+${r.name}\\s*(\\[[^\\]]*\\])?\\s*;`, "g"), "");
    if (had === text) continue;
    if (r.many > 1) text = indexed(text, r.name, i => `texelFetch(uWho, ivec2(${r.at} + int(${i}), vWho), 0).${SWIZZLE[r.size]}`);
    else head += `#define ${r.name} (texelFetch(uWho, ivec2(${r.at}, vWho), 0).${SWIZZLE[r.size]})\n`;
  }
  return `uniform highp sampler2D uWho;\nflat varying int vWho;\nvarying vec2 vAir;\n${head}${text}`;
}
const BONES = /* glsl */ `
uniform highp sampler2D uPose;
uniform highp sampler2D uNow;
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

/** where the sun and the clouds are asked about for the far ones (never near anything), and for the near ones (you) */
const FAR_AT = new THREE.Object3D(), NEAR_AT = new THREE.Object3D(), BARE = new THREE.BufferGeometry();
BARE.setAttribute("aShade", new THREE.BufferAttribute(new Uint8Array(4), 4, true));

/** the people's material, for a whole batch of them: `near`: those close by, whose hair is cut out strand by strand */
function material(kit: PeopleKit, near: boolean, tex: { pose: THREE.Texture; who: THREE.Texture; now: THREE.Texture }, rows: readonly Row[], drawn: (r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void): PersonMaterial {
  const m = new PersonMaterial(kit), was = m.onBeforeCompile, key = m.customProgramCacheKey, close = near && PersonMaterial.closeUps;
  const skinned = (): void => { if (m.defines!.USE_SKINNING === undefined) m.defines!.USE_SKINNING = ""; };
  m.kind(close, near); skinned();
  m.customProgramCacheKey = () => `terminal ${key.call(m)}`;
  // (what it does for one person as they're drawn: here for all of them, by where they are; none of them ever becomes of the other kind)
  m.onBeforeRender = (r, scene, camera) => {
    const at = close ? NEAR_AT : FAR_AT, c = camera.matrixWorld.elements; at.matrixWorld.makeTranslation(c[12]!, c[13]! - 1 + (close ? 0 : 1000), c[14]!);
    PersonMaterial.prototype.onBeforeRender.call(m, r, scene, camera, BARE, at); skinned(); drawn(r, scene, camera);
  };
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r);
    sh.uniforms.uPose = { value: tex.pose }; sh.uniforms.uWho = { value: tex.who }; sh.uniforms.uNow = { value: tex.now }; lightOf(sh.uniforms as Uniforms);
    // (the pieces for things drawn together are left out of what one person is drawn with: put back; and each is turned their own way)
    sh.vertexShader = shared(sh.vertexShader, rows)
      .replace("#include <skinning_pars_vertex>", `#include <batching_pars_vertex>\n${BONES}`)
      .replace("void main() {", `void main() {
#include <batching_vertex>
vWho = int(getIndirectIndex(gl_DrawID)); pNow = texelFetch(uNow, ivec2(0, vWho), 0); vAir = vec2(pNow.w, texelFetch(uNow, ivec2(1, vWho), 0).x); pHigh = float(textureSize(uPose, 0).y);`)
      .replace("normalMatrix * mat3(skinMatrix)", "normalMatrix * mat3(batchingMatrix) * mat3(skinMatrix)").replace("mat3(modelMatrix * skinMatrix)", "mat3(modelMatrix * batchingMatrix * skinMatrix)");
    sh.fragmentShader = `${LIGHT_HEAD}\n${shared(sh.fragmentShader, rows)}`
      .replace("void main() {", `void main() {
  if (vAir.y < 0.99) { vec2 d = mod(floor(gl_FragCoord.xy), 4.0); float o = mod(d.x * 5.0 + d.y * 7.0 + d.x * d.y * 3.0, 16.0) / 16.0; if (o >= vAir.y) discard; }`)
      .replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= vAir.x;")
      .replace("float open = 1.0;", "float open = vAir.x;")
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
interface Drawn { id: number; at: number; body: Body; figure: Figure; scale: number; look: BodyParams; far: THREE.BufferGeometry | null; drape: THREE.Vector4; slot: Slot | null; asked: number; /** too large for a place at the levels below this one: not asked for again */ over: number; now: Now; seen: boolean; /** when they were sewn, by `clock`, s: seen just then, they come in gently */ since: number }
/** a place for somebody's finer mesh: its shape in the batch, whose it is; how many points and triangles it has room for */
interface Slot { at: number; id: number; level: number; of: Drawn | null; room: readonly [number, number] }
interface Batch { mesh: THREE.BatchedMesh; who: THREE.DataTexture; now: THREE.DataTexture; mat: PersonMaterial }
/** room for everybody's plainest mesh, on average: points and triangles */
const PLAIN = [1290, 1210] as const;
/** the finer meshes: how near somebody has them, m, how many at once, and how large they come, here and in a phone's kit, whose near one has other hair (tests hold the people here to it) */
export const FINER = [
  { below: 2, reach: 3.4, phone: 0, many: 0, computer: 2, room: [25500, 30500], onPhone: [0, 0] },
  { below: 1, reach: 9, phone: 6, many: 4, computer: 9, room: [5200, 6400], onPhone: [6500, 7300] },
] as const;

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** a mesh with everything the finest has: further off no face moves, and it says so as a mesh without it would (0, 0, 0, 1) */
function whole(g: THREE.BufferGeometry): THREE.BufferGeometry { if (!g.attributes.aMime) { g.setAttribute("aMime", new THREE.BufferAttribute(new Int8Array(g.attributes.position!.count * 4).map((_, i) => (i % 4 === 3 ? 127 : 0)), 4, true)); g.userData.still = true; } return g; }
/** how long one way of standing takes to become another, s */
const FADE = 0.38;

/** (as the material has it for a bare head) */
const NO_BRIM = new THREE.Vector4(2, 0, 10, 10);

/** what a piece of the making ends with: is it waiting for somebody else (the tailor, a file)? */
export type Wait = boolean;

export class Bodies {
  readonly group = new THREE.Group();
  readonly poses = new Poses();
  readonly people: Drawn[] = [];
  /** everyone's plainest, then the near ones' */
  readonly batches: Batch[] = [];
  readonly slots: Slot[] = [];
  ready = false;
  /** the time, s, as `place` is told it */
  clock = 0;
  /** the near ones' shader is made: till then everyone's drawn with the rest */
  warm = false;
  /** drawn just now; meshes made */
  readonly stats = { drawn: 0, sewn: 0 };
  private gone = false;
  private probe: PersonMaterial | null = null; private u: Uniforms = {}; private rows: Row[] = []; private wide = 0;
  constructor(private readonly assets: CharacterAssets, private readonly o: { mobile: boolean }) { this.group.name = "terminal people"; }

  /** everything it takes: the poses, everybody's mesh, the two batches (a piece at each `next()`: true if there's nothing to do till something comes) */
  *make(lookOf: (k: number) => BodyParams, children: readonly boolean[]): Generator<Wait, void, void> {
    const kit = this.assets.people!.kit, tailor = this.assets.people!.tailor, far = kit.levels - 1;
    let more = false; void this.assets.more.then(() => { more = true; }, () => { more = true; }); while (!more) { yield true; if (this.gone) return; }
    yield* this.poses.bake(this.assets); if (this.gone) { this.poses.dispose(); return; }
    // (the pictures' rows and the meshes first, with room for everybody: each is there as soon as they're sewn, the staff before the rest)
    const probe = this.probe = new PersonMaterial(kit), n = children.length; this.u = uniformsOf(probe); Object.assign(this, rowOf(this.u));
    const all = this.batch(kit, n, n * PLAIN[0], n * PLAIN[1] * 3, false), a = all.who.image.data as Float32Array; yield false;
    const come: Drawn[] = []; let left = n;
    for (const [id, kid] of children.entries()) {
      const look = lookOf(id); yield false; if (this.gone) return;
      const figure = figureOf(look, wearOf(look)), body: Body = look.sex === "male" ? (kid ? "boy" : "m") : kid ? "girl" : "f", scale = look.height / 100 / this.poses.of[body].tall;
      const d: Drawn = { id, at: -1, body, figure, scale, look, far: null, drape: new THREE.Vector4(), slot: null, asked: 0, over: 0, now: { clip: "", from: 0, was: 0, fade: 0, high: 1, x: 0, z: 0 }, seen: false, since: 0 };
      this.people.push(d);
      const take = (g: THREE.BufferGeometry): void => { d.far = g; come.push(d); this.stats.sewn++; };
      if (tailor && !tailor.lost) {
        while (!tailor.free && !tailor.lost) { if (come.length) left -= yield* this.settle(come, all, a); else yield true; if (this.gone) return; }
        tailor.make({ figure, level: far, net: null, drape: null }, s => { if (this.gone) return; take(unpack(s ?? sew(kit, { figure, level: far, net: null, drape: null })).shape); });
      } else { take(unpack(sew(kit, { figure, level: far, net: null, drape: null })).shape); yield false; }
      if (this.gone) return;
      if (come.length) left -= yield* this.settle(come, all, a); if (this.gone) return;
    }
    while (left > 0) { if (come.length) left -= yield* this.settle(come, all, a); else yield true; if (this.gone) return; }
  }
  /** those who've been sewn, put in with the rest (the first of them all: and the finer meshes' places made); how many */
  private *settle(come: Drawn[], all: Batch, a: Float32Array): Generator<Wait, number, void> {
    let n = 0;
    for (let d = come.shift(); d; d = come.shift(), n++) {
      const g = d.far!, v = g.attributes.position!.count, i = g.index!.count; d.drape.copy(drapedAt(g));
      // (nobody's so large; if somebody were, there'd be room made)
      if (v > all.mesh.unusedVertexCount || i > all.mesh.unusedIndexCount) all.mesh.setGeometrySize(all.mesh.geometry.attributes.position!.count + v * 8, all.mesh.geometry.index!.count + i * 8);
      const at = all.mesh.addInstance(all.mesh.addGeometry(g)); all.mesh.setVisibleAt(at, false); this.dress(d, g, a, at); all.who.needsUpdate = true; d.at = at; d.since = this.clock;
      if (!this.ready) { yield* this.finer(d, whole(g)); if (this.gone) return n; for (const b of this.batches) this.group.add(b.mesh); this.ready = true; }
      g.dispose(); d.far = null; yield false; if (this.gone) return n;
    }
    return n;
  }
  /** a place each for the finer meshes: anybody's (`g`) stands in it till it's wanted */
  private *finer(d: Drawn, g: THREE.BufferGeometry): Generator<Wait, void, void> {
    const kit = this.assets.people!.kit, far = kit.levels - 1, fine = FINER.filter(f => far >= f.below).flatMap(f => Array.from({ length: this.o.mobile ? f.many : f.computer }, () => f)); if (!fine.length) return;
    const room = (f: (typeof FINER)[number]): readonly [number, number] => this.o.mobile ? f.onPhone : f.room, near = this.batch(kit, fine.length, fine.reduce((q, f) => q + room(f)[0], 0), fine.reduce((q, f) => q + room(f)[1] * 3, 0), true); yield false; if (this.gone) return;
    for (const f of fine) { const id = near.mesh.addGeometry(g, room(f)[0], room(f)[1] * 3), at = near.mesh.addInstance(id); near.mesh.setVisibleAt(at, false); this.dress(d, g, near.who.image.data as Float32Array, at); this.slots.push({ at, id, level: far - f.below, of: null, room: room(f) }); yield false; if (this.gone) return; }
  }
  private batch(kit: PeopleKit, n: number, v: number, i: number, near: boolean): Batch {
    const picture = (w: number): THREE.DataTexture => { const t = new THREE.DataTexture(new Float32Array(w * n * 4), w, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    const who = picture(this.wide), now = picture(2), mat = material(kit, near, { pose: this.poses.picture!, who, now }, this.rows, (r, scene, camera) => { if (!near) this.ahead(r, scene, camera); }), mesh = new THREE.BatchedMesh(n, v, i, mat);
    mesh.perObjectFrustumCulled = false; mesh.sortObjects = false; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.visible = false; mesh.name = `terminal people ${near ? "near" : "far"}`;
    const b: Batch = { mesh, who, now, mat }; this.batches.push(b); return b;
  }
  private aheadOf = false;
  /** the first of them just drawn: the near ones' shader is made ready for the same picture, behind the frame, so nobody waits for it when they first come up to somebody */
  private ahead(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const near = this.batches[1]; if (this.aheadOf || !near) return;
    this.aheadOf = true; const into = r.getRenderTarget(), done = (): void => { this.warm = true; }; near.mat.onBeforeRender(r, scene, camera, BARE, near.mesh);
    setTimeout(() => { if (this.gone) return; const was = r.getRenderTarget(); r.setRenderTarget(into); const made = r.compileAsync(near.mesh, camera, scene); r.setRenderTarget(was); made.then(done, done); }, 0);
  }
  /** everything the material knows of somebody, as it is for them in this mesh, put in a row of a batch's picture */
  private dress(d: Drawn, g: THREE.BufferGeometry, to: Float32Array, at: number): void {
    const probe = this.probe!, w = wearOf(d.look), u = this.u, about = mimeOf(this.assets.people!.kit, d.figure), brim = brimOf(g);
    probe.dress(paintOf(d.look.look, w, d.look.sex), d.figure.sex, d.figure.face, true); probe.mime(about);
    // (and what it takes from the mesh itself as it's drawn: where the headcloth's picture is, a hat's brim, whether the face can move)
    (u.uDrape!.value as THREE.Vector4).copy(d.drape); (u.uBrim!.value as THREE.Vector4).copy(brim ?? NO_BRIM); u.uBrimBy!.value = brim ? 1 : 0;
    (u.uFace!.value as THREE.Vector4).set(0, 0, 0, about && g.attributes.aMime && !g.userData.still ? 1 : 0); (u.uGaze!.value as THREE.Vector2).set(0, 0);
    write(u, this.rows, this.wide, to, at);
  }

  private clip(d: Drawn, name: string): Clip { const l = this.poses.of[d.body].clips; return l.get(name) ?? l.get(name.replace(/\d$/, "0")) ?? l.get(WALKS.has(name) ? "walk0" : "easy0")!; }
  /** where in the picture this way of standing is now: `t` s on, or `gone` m walked */
  private rowAt(d: Drawn, c: Clip, t: number, gone: number): number {
    const x = c.stride > 0 ? gone / (c.stride * d.scale) : t / c.time + d.id * 0.618; return c.row + (x - Math.floor(x)) * c.n;
  }

  /** everybody not said to be anywhere (place) isn't drawn */
  begin(): void { this.stats.drawn = 0; for (const b of this.batches) b.mesh.visible = false; }
  /** is somebody sewn yet, to be placed? */
  has(id: number): boolean { return (this.people[id]?.at ?? -1) >= 0; }
  hide(id: number): void { const d = this.people[id]; if (!d) return; if (d.at >= 0) this.batches[0]?.mesh.setVisibleAt(d.at, false); if (d.slot) this.batches[1]!.mesh.setVisibleAt(d.slot.at, false); d.seen = false; d.now.clip = ""; d.now.fade = 0; }
  /**
   * Somebody, there (from the group's own middle), facing `yaw`, this way: `name` a way of pose.ts; `sat` 0 … 1 on
   * the way down to a seat; how much of the sun and of themselves shows.
   */
  place(id: number, x: number, y: number, z: number, yaw: number, name: string, sat: number, t: number, dt: number, gone: number, sun: number, show: number): void {
    const d = this.people[id]; if (!this.ready || !d || d.at < 0) return;
    const n = d.now, b = this.batches[d.slot ? 1 : 0]!, at = d.slot ? d.slot.at : d.at, a = b.now.image.data as Float32Array, o = at * 8;
    // (come into sight, or been put somewhere else: as they are, not on their way there from how they last stood)
    if (Math.abs(n.x - x) + Math.abs(n.z - z) > 1.5) { n.clip = ""; n.fade = 0; } n.x = x; n.z = z;
    let row: number, was = 0, k = 0;
    if (sat > 0 && sat < 1) { const c = this.clip(d, "down"); row = c.row + sat * c.n; n.clip = "down"; n.from = row; n.fade = 0; }
    else {
      if (name !== n.clip) { if (n.clip) { n.was = n.from; n.fade = 1; } n.clip = name; }
      row = this.rowAt(d, this.clip(d, name), t, gone); n.from = row;
      if (n.fade > 0) { n.fade = Math.max(0, n.fade - dt / FADE); k = n.fade * n.fade * (3 - 2 * n.fade); was = n.was; }
    }
    a[o] = row; a[o + 1] = was; a[o + 2] = k; a[o + 3] = sun; a[o + 4] = Math.min(show, Math.max(0, t - d.since) / 0.8); b.now.needsUpdate = true;
    M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, yaw), S.setScalar(d.scale)); b.mesh.setMatrixAt(at, M); if (!d.seen) { b.mesh.setVisibleAt(at, true); d.seen = true; } b.mesh.visible = true;
    this.stats.drawn++;
  }
  /** what somebody has in a hand, from the group's middle, as they were last placed: a cup in the right, a phone in the left (`turn`: how it lies) */
  held(id: number, what: "cup" | "phone", x: number, y: number, z: number, yaw: number, out: THREE.Vector3, turn?: THREE.Quaternion): THREE.Vector3 {
    const d = this.people[id]!, r = Math.min(this.poses.rows - 1, Math.round(d.now.from)) * HELD, h = this.poses.hands, k = what === "cup" ? r + 7 : r, c = Math.cos(yaw), s = Math.sin(yaw), a = h[k]! * d.scale, b = h[k + 2]! * d.scale;
    if (turn) turn.set(h[r + 3]!, h[r + 4]!, h[r + 5]!, h[r + 6]!).premultiply(Q.setFromAxisAngle(UP, yaw));
    return out.set(x + a * c + b * s, y + h[k + 1]! * d.scale, z - a * s + b * c);
  }
  /** how large what somebody pushes, pulls or holds up should be for it to come to their hands (pose.ts HANDLES are for a body of 1) */
  reachOf(id: number): number { const d = this.people[id]!; return this.poses.of[d.body].s * d.scale; }

  /** the nearest get finer meshes: `near`: ids, the nearest first, and how far each is, m */
  refine(near: readonly (readonly [number, number])[]): void {
    const { kit, tailor } = this.assets.people!, far = kit.levels - 1, b = this.batches[1]; if (!this.ready || !this.warm || !b || !tailor || tailor.lost) return;
    for (const f of FINER) {
      const level = far - f.below, slots = this.slots.filter(s => s.level === level); if (!slots.length) continue;
      const reach = this.o.mobile ? f.phone : f.reach, want = near.filter(([, m]) => m < reach).slice(0, slots.length).map(([id]) => this.people[id]!);
      for (const s of slots) if (s.of && !want.includes(s.of) && (near.find(q => q[0] === s.of!.id)?.[1] ?? 99) > reach * 1.25) this.release(s);
      for (const d of want) {
        if (d.slot && d.slot.level <= level || d.asked || d.over > level || !tailor.free) continue;
        const s = slots.find(q => !q.of) ?? slots.find(q => !want.includes(q.of!)); if (!s) continue;
        d.asked = 1;
        if (s.of) this.release(s); s.of = d;
        if (kit.textures?.fine) kit.textures.fine.want(kit.tiles(d.figure.parts));
        tailor.make({ figure: d.figure, level, net: null, drape: null }, sewn => {
          d.asked = 0; if (this.gone || !sewn || s.of !== d) { if (s.of === d) s.of = null; return; }
          const g = whole(unpack(sewn).shape);
          if (g.attributes.position!.count > s.room[0] || g.index!.count > s.room[1] * 3) { s.of = null; d.over = level + 1; g.dispose(); return; }
          b.mesh.setGeometryAt(s.id, g); this.dress(d, g, b.who.image.data as Float32Array, s.at); b.who.needsUpdate = true;
          g.dispose(); this.move(d, s); this.stats.sewn++;
        });
      }
    }
  }
  /** drawn there from now on (null: with the rest), as they stand */
  private move(d: Drawn, to: Slot | null): void {
    const [all, near] = this.batches as [Batch, Batch], from = d.slot, fb = from ? near : all, fa = from ? from.at : d.at, tb = to ? near : all, ta = to ? to.at : d.at;
    const x = fb.now.image.data as Float32Array, y = tb.now.image.data as Float32Array; for (let k = 0; k < 8; k++) y[ta * 8 + k] = x[fa * 8 + k]!; tb.now.needsUpdate = true;
    fb.mesh.getMatrixAt(fa, M); tb.mesh.setMatrixAt(ta, M); fb.mesh.setVisibleAt(fa, false); tb.mesh.setVisibleAt(ta, d.seen); if (d.seen) tb.mesh.visible = true;
    d.slot = to; if (from && from !== to) from.of = null;
  }
  private release(s: Slot): void { const d = s.of; s.of = null; if (d && d.slot === s) this.move(d, null); }

  dispose(): void { this.gone = true; for (const b of this.batches) { b.mesh.dispose(); b.mat.dispose(); b.who.dispose(); b.now.dispose(); } this.batches.length = 0; for (const d of this.people) d.far?.dispose(); this.probe?.dispose(); this.probe = null; this.slots.length = 0; this.people.length = 0; this.poses.dispose(); this.group.removeFromParent(); this.ready = false; }
}

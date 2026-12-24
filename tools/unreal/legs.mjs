// Puts the legs back under the body in clips exported from the Game Animation Sample.
//
//   node tools/unreal/legs.mjs [<group> ...]     (mends public/assets/characters/ue/<group>.bin; all of them by default)
//
// The sample's own retargeter (UEFN to UE4 mannequin) scales where each foot should go for the
// smaller body, measured from the middle of the stage, but leaves the root's path as it was. So each
// foot falls behind the body by a twenty-fourth of the way from there: nothing as most clips begin, 32 cm
// at the end of the walk's loop, half a metre at the end of the sprint's. The leg trails, is pulled dead
// straight, the foot leaves the ground, and it all jumps back where the clip comes round. (Most begin in the
// middle; an arc goes round it, and a landing comes down on it. Where it was is worked out from the feet.)
//
// The export has every clip's last frame twice, too: a loop stood still for that thirtieth of a second each
// time round, arms, back and way gone, from a sprint and into it again. The second is left out.
//
// The arms and the trunk aren't touched by it. For the legs: each foot is moved forward again by what
// it had lost, and thigh and shin bent to it, the knee facing as it did and the foot turned as it was.
// Where the leg had been pulled straight, how far off its goal lay is lost: it's worked out again as what
// takes the foot most smoothly from the last frame that's known to the next, with the ball of it still
// and the sole at its usual height while it's on the ground (the clip says when), and a loop closing.
//
// tools/import-ue.mjs does the same as it reads new clips. A mended file says so in its header.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const chars = join(dirname(fileURLToPath(import.meta.url)), "../../public/assets/characters");
/** how much of the way gone each foot lost (measured: where the loops' first and last poses differ) */
const LOST = 0.0409;
/** a leg this near its full length had been pulled straight */
const STRAIGHT = 0.9982;
const UP = new THREE.Vector3(0, 1, 0);
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const pos = b => V().setFromMatrixPosition(b.matrixWorld), rot = b => Q().setFromRotationMatrix(M.extractRotation(b.matrixWorld)), M = new THREE.Matrix4();
const TW = new THREE.Quaternion();

/** The game's skeleton in its T-pose, from animations.glb, and how high its feet stand. */
export async function rig() {
  const b = readFileSync(join(chars, "animations.glb"));
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), "", res, rej));
  const m = new THREE.AnimationMixer(gltf.scene);
  m.clipAction(gltf.animations.find(c => c.name === "A_TPose")).play();
  m.setTime(0);
  gltf.scene.updateMatrixWorld(true);
  const bone = n => gltf.scene.getObjectByName(n);
  return { scene: gltf.scene, bone, ankle: pos(bone("foot_l")).y, ball: pos(bone("ball_l")).y };
}

/**
 * Mend one clip: `turns` is each bone's rotations (x, y, z, w a frame), `hips` the pelvis's positions,
 * `path` the root's (x, y, z a frame, from where it started) and `yaw` its turn; `down` the spans, in
 * seconds, that [left, right] are on the ground; `loops`: it comes round to where it began. Changes the legs' `turns` where they are.
 */
export function mend(r, clip) {
  const { n, turns, path, yaw } = clip, legs = ["thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"].map(b => turns.get(b)).filter(Boolean);
  let gone = 0;
  for (let f = 0; f < n; f++) gone = Math.max(gone, Math.hypot(path[f * 3], path[f * 3 + 1], path[f * 3 + 2]));
  if (gone * LOST < 0.002) return false;
  const was = legs.map(t => t.slice()), at = f => [path[f * 3], path[f * 3 + 1], path[f * 3 + 2]], less = p => p.map(v => -v);
  // where the middle of the stage may have been, from where the clip starts: there; where the first foot comes down, or the
  // last of it, or anywhere along the way; the middle of the circle an arc goes round
  const maybe = [[0, 0, 0]];
  if (gone > 0.6) {
    const first = Math.min(n - 1, Math.round(Math.min(...clip.down.map(d => d?.[0]?.[0] ?? Infinity)) * clip.fps));
    if (first > 3) maybe.push(less(at(first)));
    for (const k of [0.25, 0.5, 0.75, 1]) maybe.push(less(at(Math.round((n - 1) * k))));
    const a = yaw[n - 1], c = Math.cos(a), si = Math.sin(a), [x, y, z] = at(n - 1), px = x * c - z * si, pz = x * si + z * c, det = (1 - c) ** 2 + si * si;
    if (clip.loops && det > 0.02) maybe.push([((1 - c) * px - si * pz) / det, -y, (si * px + (1 - c) * pz) / det]);
  }
  let best = null, least = Infinity;
  for (const from of maybe) {
    was.forEach((t, i) => legs[i].set(t));
    const off = mendFrom(r, clip, from) + (from === maybe[0] ? 0 : 0.05);
    if (off < least) { least = off; best = legs.map(t => t.slice()); }
  }
  best.forEach((t, i) => legs[i].set(t));
  return true;
}

/** Whether a clip's last frame is the one before it again. */
export function doubled(turns, path, n) {
  if (n < 6 || Math.hypot(path[n * 3 - 3] - path[n * 3 - 6], path[n * 3 - 1] - path[n * 3 - 4]) > 2e-4) return false;
  for (const t of turns.values()) for (let j = 0; j < 4; j++) if (Math.abs(t[(n - 1) * 4 + j] - t[(n - 2) * 4 + j]) > 2e-3) return false;
  return true;
}

/** The same, the middle of the stage `from` where the clip starts. Says how far wrong it leaves them: planted feet's slip (m/s), feet not reached and a loop left open (m). */
function mendFrom(r, { n, fps, turns, hips, path, yaw, down, loops }, from) {
  /** the ground's height by the root's path (a slope, stairs), from the root's own, at a place seen from the root at frame f */
  const rises = Math.max(...Array.from({ length: n }, (_, f) => Math.abs(path[f * 3 + 1]))) > 0.02;
  const groundAt = (f, at) => {
    if (!rises) return 0;
    const w = at.clone().applyAxisAngle(UP, yaw[f]);
    const x = path[f * 3] + w.x, z = path[f * 3 + 2] + w.z;
    let best = Infinity, y = 0;
    for (let g = 0; g < n; g++) { const d = (path[g * 3] - x) ** 2 + (path[g * 3 + 2] - z) ** 2; if (d < best) { best = d; y = path[g * 3 + 1]; } }
    return y - path[f * 3 + 1];
  };
  const pelvis = r.bone("pelvis"), bones = ["pelvis", "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r"].map(b => [r.bone(b), turns.get(b)]);
  const seen = [[], []];
  for (let f = 0; f < n; f++) {
    for (const [b, t] of bones) if (t) b.quaternion.fromArray(t, f * 4);
    pelvis.position.fromArray(hips, f * 3);
    pelvis.updateMatrixWorld(true);
    const lost = V().fromArray(path, f * 3).add(V().fromArray(from)).applyAxisAngle(UP, -yaw[f]).multiplyScalar(LOST);
    ["l", "r"].forEach((s, i) => {
      const thigh = r.bone(`thigh_${s}`), calf = r.bone(`calf_${s}`), foot = r.bone(`foot_${s}`), H = pos(thigh), K = pos(calf), A = pos(foot), B = pos(r.bone(`ball_${s}`));
      const la = K.distanceTo(H), lb = A.distanceTo(K), t = f / fps;
      const over = A.clone().add(lost), flat = Math.max(r.ankle, r.ball + A.y - B.y);
      seen[i].push({
        H, K, A, la, lb, lost, T: rot(thigh), C: rot(calf), F: rot(foot), hold: rot(thigh.parent), far: A.distanceTo(H) > STRAIGHT * (la + lb) ? 0 : 1,
        toe: B.clone().sub(A), down: down[i]?.some(([a, b]) => t >= a && t <= b) ?? false, floor: groundAt(f, over) + flat, high: over.y,
      });
    });
  }
  const where = [[], []], straight = seen.map(l => l.map(o => o.far));
  let short = 0;
  ["l", "r"].forEach((s, i) => {
    const legs = seen[i], out3 = [`thigh_${s}`, `calf_${s}`, `foot_${s}`].map(b => turns.get(b));
    if (out3.some(t => !t)) return;
    const before = out3.map(t => t.slice()), rough = jolt(before);
    reach(legs, { n, path, yaw, loops });
    // which way each knee points (round the line from hip to foot, from straight ahead) and how the thigh and shin
    // are turned about their own lengths against that: known where the knee's clearly bent, carried across where it's not
    const knee = legs.map(o => {
      const u = o.A.clone().sub(o.H).normalize(), out = o.K.clone().sub(o.H);
      out.addScaledVector(u, -out.dot(u));
      const side = V().set(1, 0, 0).addScaledVector(u, -u.x).normalize(), ahead = u.clone().cross(side), way = Math.atan2(out.dot(side), out.dot(ahead));
      const hinge = side.multiplyScalar(Math.cos(way)).addScaledVector(ahead, -Math.sin(way));
      const twist = (q, from, to) => { const y = to.clone().sub(from).normalize(), x = V().set(1, 0, 0).applyQuaternion(q); return Math.atan2(x.dot(hinge.clone().cross(y)), x.dot(hinge)); };
      // (nor is one to go by that points backwards: the foot had been drawn up past the hip)
      return { sure: THREE.MathUtils.smoothstep(out.length() / (o.la + o.lb), 0.08, 0.2) * THREE.MathUtils.smoothstep(Math.cos(way), -0.6, -0.1), way, thigh: twist(o.T, o.H, o.K), shin: twist(o.C, o.K, o.A) };
    });
    for (const what of ["way", "thigh", "shin"]) steady(knee, what, loops);
    for (let f = 0; f < n; f++) {
      const o = legs[f], { H, A, la, lb, F } = o, full = la + lb, k = knee[f];
      const G = o.goal ? o.goal.add(H) : A.clone().sub(H).multiplyScalar(o.far).add(H).add(o.lost);
      const u = G.clone().sub(H);
      let d = u.length();
      if (o.most) d = Math.min(d, o.most);
      u.normalize();
      // (easing into its full reach)
      if (d > 0.985 * full) d = Math.min(d, full * (0.985 + 0.0135 * (1 - Math.exp(-(d / full - 0.985) / 0.0135))));
      const side = V().set(1, 0, 0).addScaledVector(u, -u.x).normalize(), ahead = u.clone().cross(side);
      const out = ahead.clone().multiplyScalar(Math.cos(k.way)).addScaledVector(side, Math.sin(k.way)), hinge = side.multiplyScalar(Math.cos(k.way)).addScaledVector(ahead, -Math.sin(k.way));
      const along = (la * la - lb * lb + d * d) / (2 * d), K1 = H.clone().addScaledVector(u, along).addScaledVector(out, Math.sqrt(Math.max(0, la * la - along * along)));
      const A1 = H.clone().addScaledVector(u, d);
      short += A1.distanceTo(G) / n;
      where[i].push(A1.clone().add(o.toe));
      const turned = (from, to, twist) => { const y = to.clone().sub(from).normalize(); return Q().setFromRotationMatrix(M.makeBasis(hinge, y, hinge.clone().cross(y))).multiply(TW.setFromAxisAngle(UP, -twist)); };
      const T1 = turned(H, K1, k.thigh), C1 = turned(K1, A1, k.shin);
      o.hold.clone().invert().multiply(T1).normalize().toArray(out3[0], f * 4);
      T1.clone().invert().multiply(C1).normalize().toArray(out3[1], f * 4);
      C1.clone().invert().multiply(F).normalize().toArray(out3[2], f * 4);
    }
    // (a loop's last frame is its first, to the hair)
    if (loops) for (const t of out3) for (let j = 0; j < 4; j++) t[(n - 1) * 4 + j] = t[j];
    // (each on the same side as the one before)
    for (const t of out3) for (let f = 1; f < n; f++) {
      let dot = 0;
      for (let j = 0; j < 4; j++) dot += t[f * 4 + j] * t[f * 4 - 4 + j];
      if (dot < 0) for (let j = 0; j < 4; j++) t[f * 4 + j] *= -1;
    }
    // (tumbles and vaults, thrown about by more than their own legs: where it'd be rougher than before, it's left)
    const now = jolt(out3);
    if (now > 80 && now > 1.5 * rough) out3.forEach((t, i) => before[i].forEach((v, k) => { t[k] = v; }));
  });
  // how it came out
  let slip = 0, held = 0, mean = V();
  where.forEach((w, i) => {
    if (!w.length) return;
    const inWorld = f => w[f].clone().applyAxisAngle(UP, yaw[f]).add(V().fromArray(path, f * 3));
    for (let f = 1; f < n; f++) {
      const on = inWorld(f), before = inWorld(f - 1), v = V().fromArray(path, f * 3).sub(V().fromArray(path, f * 3 - 3)).setY(0);
      if (seen[i][f].down && seen[i][f - 1].down) { slip += Math.hypot(on.x - before.x, on.z - before.z) * fps; held++; }
      // (and the feet are under the hips, taking one step with another)
      if (v.lengthSq() > 1e-6) mean.addScaledVector(v.normalize(), w[f].clone().sub(seen[i][f].H).applyAxisAngle(UP, yaw[f]).dot(v) / n / 2);
    }
  });
  const known = i => straight[i][0] && straight[i][n - 1], open = loops ? Math.max(...where.map((w, i) => (w.length && known(i) ? w[0].distanceTo(seen[i][n - 1].A.clone().add(seen[i][n - 1].lost).add(seen[i][n - 1].toe)) : 0))) : 0;
  return (held ? slip / held : 0) + 4 * short + 2 * open + 0.5 * mean.length();
}

/** The most a thigh or shin departs from turning as it was, in a frame (degrees). */
function jolt([thigh, shin]) {
  const a = Q(), b = Q(), c = Q();
  let most = 0;
  for (const t of [thigh, shin]) for (let k = 4; k < t.length - 4; k += 4) {
    a.fromArray(t, k - 4).invert(); b.fromArray(t, k); c.fromArray(t, k + 4);
    most = Math.max(most, a.premultiply(b).multiply(b).angleTo(c) * 180 / Math.PI);
  }
  return most;
}

/** An angle over a clip, where it isn't sure (`sure` below 1) as it goes from the last that is to the next. */
function steady(list, what, loops) {
  const near = (a, to) => a - Math.round((a - to) / (2 * Math.PI)) * 2 * Math.PI, n = list.length;
  for (let f = 1; f < n; f++) list[f][what] = near(list[f][what], list[f - 1][what]);
  // (a frame on its own, out of line with the ones either side, is a slip of the solver's)
  const raw = list.map(k => k[what]);
  for (let f = 1; f < n - 1; f++) list[f][what] = Math.max(Math.min(raw[f - 1], raw[f + 1]), Math.min(Math.max(raw[f - 1], raw[f + 1]), raw[f]));
  const was = list.map(k => k[what]);
  if (!list.some(k => k.sure >= 1)) { for (const k of list) if (!k.sure) k[what] = 0; }
  for (let f = 0; f < n; f++) {
    const w = list[f].sure;
    if (w >= 1) continue;
    let a = f, b = f;
    while (a >= 0 && list[a].sure < 1) a--;
    while (b < n && list[b].sure < 1) b++;
    if (a < 0 && b >= n) continue;
    const va = was[a < 0 ? b : a], vb = near(was[b >= n ? a : b], va);
    const mid = a < 0 ? vb : b >= n ? va : va + (vb - va) * ((f - a) / (b - a));
    list[f][what] = mid + (near(was[f], mid) - mid) * w;
  }
  // round a loop's end it runs into its beginning
  if (loops) {
    const off = near(list[0][what], list[n - 1][what]) - list[n - 1][what], over = Math.min(10, n >> 2);
    for (let i = 0; i < over; i++) list[n - 1 - i][what] += off * THREE.MathUtils.smootherstep(1 - i / over, 0, 1);
  }
}

/** Whether a clip comes round to where it began (by the arms and trunk, which nothing was wrong with); one `named` as a loop, nearly. */
export function closes(turns, n, named = false) {
  for (const [bone, t] of turns) {
    if (/thigh|calf|foot|ball|twist/.test(bone)) continue;
    let dot = 0;
    for (let j = 0; j < 4; j++) dot += t[j] * t[(n - 1) * 4 + j];
    if (Math.abs(dot) < (named ? 0.996 : 0.9996)) return false;
  }
  return n > 20;
}

/** How far off each foot was meant to be, in the frames whose leg had been pulled straight (`far` 0): how many times the straight leg. */
function reach(legs, { n, path, yaw, loops }) {
  // how high this foot's ankle really is over the ground when it's down, by the frames that are known
  const off = legs.filter(o => o.far && o.down).map(o => o.high - o.floor).sort((a, b) => a - b), sole = THREE.MathUtils.clamp(off[off.length >> 1] ?? 0, -0.03, 0.04);
  const from = V(), at = f => V().fromArray(path, f * 3), end = at(n - 1);
  // where each foot is in the world: c + far * d; past a loop's end, its beginning again
  const leg = f => legs[loops && f >= n - 1 ? f - (n - 1) : f];
  const c = f => { const g = loops && f >= n - 1 ? f - (n - 1) : f, o = legs[g]; return o.H.clone().add(o.lost).applyAxisAngle(UP, yaw[g]).add(at(g)).add(g === f ? from : end); };
  const d = f => { const g = loops && f >= n - 1 ? f - (n - 1) : f, o = legs[g]; return o.A.clone().sub(o.H).applyAxisAngle(UP, yaw[g]); };
  const toe = f => { const g = loops && f >= n - 1 ? f - (n - 1) : f; return legs[g].toe.clone().applyAxisAngle(UP, yaw[g]); };
  const last = loops ? n - 2 : n - 1, most = loops ? n + 1 : n - 1;
  const found = [];
  for (let a = 0; a <= last; a++) {
    if (legs[a].far) continue;
    let b = a;
    while (b < last && !legs[b + 1].far) b++;
    // least squares over the frames a to b, a row at a time
    const m = b - a + 1, N = Array.from({ length: m }, () => new Float64Array(m + 1));
    const row = (terms, plus, w) => {
      for (const axis of ["x", "y", "z"]) {
        let rest = plus[axis];
        const un = [];
        for (const [f, k] of terms) { const dd = d(f)[axis] * k; rest += c(f)[axis] * k; if (f >= a && f <= b) un.push([f - a, dd]); else rest += (leg(f).far || 1) * dd; }
        for (const [i, x] of un) { for (const [j, y] of un) N[i][j] += w * x * y; N[i][m] -= w * x * rest; }
      }
    };
    for (let f = a - 1; f <= b + 1; f++) if (f >= 1 && f < most) row([[f - 1, 1], [f, -2], [f + 1, 1]], V(), 1);
    for (let f = Math.max(1, a); f <= Math.min(b + 1, most); f++) if (leg(f).down && leg(f - 1).down) row([[f, 1], [f - 1, -1]], toe(f).sub(toe(f - 1)), 4);
    for (let f = a; f <= b; f++) {
      const o = legs[f], dy = o.A.y - o.H.y;
      if (o.down) { N[f - a][f - a] += 2 * dy * dy; N[f - a][m] += 2 * dy * (o.floor + sole - o.H.y - o.lost.y); }
      // (nothing else to say: as it was)
      N[f - a][f - a] += 1e-3; N[f - a][m] += 1e-3;
    }
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { const k = N[j][i] / N[i][i]; if (k) for (let x = i; x <= m; x++) N[j][x] -= k * N[i][x]; }
    const x = new Float64Array(m);
    for (let i = m - 1; i >= 0; i--) { let v = N[i][m]; for (let j = i + 1; j < m; j++) v -= N[i][j] * x[j]; x[i] = v / N[i][i]; }
    for (let f = a; f <= b; f++) { const o = legs[f]; found.push([o, THREE.MathUtils.clamp(x[f - a], 1, 1 + o.lost.length() / (o.la + o.lb))]); }
    a = b;
  }
  for (const [o, far] of found) o.far = far;
  // no leg reaches further than this one is seen to where it's known (a runner's never quite straightens)
  const known = legs.filter(o => !found.some(([x]) => x === o)).map(o => o.A.clone().add(o.lost).sub(o.H).length());
  const longest = Math.max(0.955 * (legs[0].la + legs[0].lb), ...known);
  for (const [o] of found) o.most = longest;
  // a loop's last frame is its first
  if (loops) { const o = legs[n - 1], z = legs[0]; o.goal = z.A.clone().sub(z.H).multiplyScalar(z.far).add(z.lost); }
  for (const o of legs) o.far ||= 1;
  // and a foot in the air there, that had been dragged straight, swings on into it: a smooth curve from where it left the ground
  if (!loops || legs[n - 1].down) return;
  let a = n - 2;
  while (a > n - 9 && !legs[a].down) a--;
  if (a > n - 3 || !found.some(([o]) => legs.indexOf(o) > a)) return;
  const at0 = f => legs[f].goal?.clone() ?? legs[f].A.clone().sub(legs[f].H).multiplyScalar(legs[f].far).add(legs[f].lost), held = f => { const v = at0(f); return legs[f].most ? v.clampLength(0, legs[f].most) : v; };
  const T = n - 1 - a, pa = held(a), pb = at0(0), va = pa.clone().sub(held(a - 1)).multiplyScalar(T), vb = at0(1).sub(pb).multiplyScalar(T);
  for (let f = a + 1; f < n - 1; f++) {
    const t = (f - a) / T, t2 = t * t, t3 = t2 * t;
    legs[f].goal = V().addScaledVector(pa, 2 * t3 - 3 * t2 + 1).addScaledVector(va, t3 - 2 * t2 + t).addScaledVector(pb, 3 * t2 - 2 * t3).addScaledVector(vb, t3 - t2);
  }
}

/** Mend a packed group where it is. */
async function mendFile(r, group) {
  const file = join(chars, "ue", `${group}.bin`), b = readFileSync(file);
  const size = b.readUInt32LE(8), header = JSON.parse(b.toString("utf8", 12, 12 + size)), base = 12 + size + ((4 - ((12 + size) % 4)) % 4);
  if (header.legs) return console.log(`${group}: already mended`);
  const get = ([at, len]) => new Uint8Array(b.buffer, b.byteOffset + base + at, len);
  const chunks = [];
  let offset = 0, mended = 0, touched = 0;
  const put = bytes => {
    const at = offset, pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(Buffer.from(bytes), Buffer.alloc(pad));
    offset += bytes.length + pad;
    return [at, bytes.length];
  };
  for (const c of header.clips) {
    let n = c.n;
    const qn = c.tracks.length * n;
    let q = get(c.q), pq = get(c.p), rq = get(c.r);
    const p = new Uint8Array(n * 12), rr = new Uint8Array(n * 16);
    MeshoptDecoder.decodeVertexBuffer(p, n, 12, get(c.p));
    MeshoptDecoder.decodeVertexBuffer(rr, n, 16, get(c.r));
    if (qn) {
      const raw = new Uint8Array(qn * 8);
      MeshoptDecoder.decodeVertexBuffer(raw, qn, 8, q, "QUATERNION");
      let all = Float32Array.from(new Int16Array(raw.buffer), v => v / 32767);
      const split = () => new Map(c.tracks.map((bi, k) => [header.bones[bi], all.subarray(k * n * 4, (k + 1) * n * 4)]));
      let turns = split();
      const root = new Float32Array(rr.buffer), path = [], yaw = [];
      for (let f = 0; f < n; f++) { path.push(root[f * 4], root[f * 4 + 1], root[f * 4 + 2]); yaw.push(root[f * 4 + 3]); }
      const twice = doubled(turns, path, n);
      if (twice) {
        const kept = new Float32Array(c.tracks.length * (n - 1) * 4);
        [...turns.values()].forEach((t, k) => kept.set(t.subarray(0, (n - 1) * 4), k * (n - 1) * 4));
        c.extras.speed = +(c.extras.speed * (n - 1) / (n - 2)).toFixed(4);
        c.n = --n;
        c.duration = +((n - 1) / c.fps).toFixed(5);
        all = kept;
        turns = split();
        pq = MeshoptEncoder.encodeVertexBuffer(p.slice(0, n * 12), n, 12);
        rq = MeshoptEncoder.encodeVertexBuffer(rr.slice(0, n * 16), n, 16);
      }
      // (an arc that comes round is a loop, whatever the importer made of its legs)
      if (/_Arc_/.test(c.name) && closes(turns, n, true)) c.extras.loops = true;
      const legs = mend(r, { n, fps: c.fps, turns, hips: new Float32Array(p.buffer), path, yaw, down: [c.extras.contact_l, c.extras.contact_r], loops: closes(turns, n, c.extras.loops) });
      if (legs) mended++;
      if (twice || legs) { touched++; q = MeshoptEncoder.encodeVertexBuffer(MeshoptEncoder.encodeFilterQuat(all, c.tracks.length * n, 8, 16), c.tracks.length * n, 8); }
    }
    c.q = put(q);
    c.p = put(pq);
    c.r = put(rq);
  }
  if (!touched) return console.log(`${group}: nothing to mend`);
  const text = Buffer.from(JSON.stringify({ ...header, legs: 2 })), head = Buffer.alloc(12);
  head.write("N965", 0);
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(text.length, 8);
  const made = Buffer.concat([head, text, Buffer.alloc((4 - ((12 + text.length) % 4)) % 4), ...chunks]);
  writeFileSync(file, made);
  console.log(`${group}: ${mended} of ${header.clips.length} clips mended, ${(b.length / 1e6).toFixed(2)} -> ${(made.length / 1e6).toFixed(2)} MB`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const r = await rig(), asked = process.argv.slice(2);
  for (const g of asked.length ? asked : readdirSync(join(chars, "ue")).filter(f => f.endsWith(".bin")).map(f => f.slice(0, -4))) await mendFile(r, g);
}

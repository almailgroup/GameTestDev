import * as THREE from "three";

/**
 * A headcloth over the arms. What lies on a man's shoulder goes with his arm while the arm hangs and swings; held up
 * (a phone, a wheel, a wave) the arm took the cloth beside it along, stiff as a board, and came out through the rest. So
 * the cloth goes with an arm only the first little way, and what it does after that is known: it was hung again with the
 * arms lifted under it, ahead and to the side (tools/people/headcloth.py, raised), and as much of each is laid on as the
 * arm is up that way. The shader's work (`SCARF`); `Scarf` is the same sum for tests and pictures.
 */

/** a headcloth's points, by whose arms go under it, as the flag of a point says (build.ts, FLAG): a man's, a woman's */
export const SCARF_FLAG = { m: 3, f: 4 } as const;
/** and a man's worn the other way round (laid.ts) */
export const FLIPPED = 5;

/** how far the cloth goes with an arm: all the way to here from hanging straight, and never past there, radians (headcloth.py has the same) */
const WITH = 0.22, MOST = 0.42;
/** how the arms were lifted under it (headcloth.py, LIFTS): from hanging, and out from straight ahead, radians; what counts as hanging; and no further on than this */
const AHEAD = [0.9076, 0.0698] as const, ASIDE = [1.501, 1.3614] as const, HANGS = 0.27, FURTHER = 1.25;
/** a sleeve's half thickness: the cloth's no nearer the bone than that, m */
const SLEEVE = 0.064;
/** the longest move, m, and the greatest turn of a normal, the picture of them can say */
export const LIFT_IS = [1, 2] as const;
/** how many texels across that picture is */
export const LIFT_WIDE = 256;

const f = (n: number) => n.toFixed(4);
export const SCARF = /* glsl */ `
uniform vec4 uArms;
uniform float uChest;
uniform vec3 uArmAt[8];
uniform highp sampler2D uLift;
vec3 scarfAt, scarfFace;
bool scarfed = false;
vec3 turnAbout(vec3 v, vec3 x, float a) { return v * cos(a) + cross(x, v) * sin(a) + x * dot(x, v) * (1.0 - cos(a)); }
vec3 liftOf(int i, float is) { vec4 t = texelFetch(uLift, ivec2(i % ${LIFT_WIDE}, i / ${LIFT_WIDE}), 0); return t.xyz * (t.w * is); }
void scarf(vec2 id) {
#ifdef USE_SKINNING
  scarfed = aMeta.y > 2.5 && aMeta.y < 8.5 && aMeta.w < 2.5;
  if (!scarfed) return;
  vec4 v = bindMatrix * vec4(position, 1.0), m = bindMatrix * vec4(normal, 0.0);
  vec3 p = vec3(0.0), n = vec3(0.0);
  for (int i = 0; i < 4; i++) { if (skinWeight[i] <= 0.0) continue; mat4 b = getBoneMatrix(skinIndex[i]); p += (b * v).xyz * skinWeight[i]; n += (b * m).xyz * skinWeight[i]; }
  mat3 chest = mat3(getBoneMatrix(uChest));
  vec3 up = normalize(chest * vec3(0.0, 1.0, 0.0)), front = normalize(chest * vec3(0.0, 0.0, 1.0)), left = cross(up, front);
  float ahead = 0.0, aside = 0.0, mine = smoothstep(-0.06, 0.06, position.x);
  vec3 from[2], to[2];
  for (int s = 0; s < 2; s++) {
    vec2 range = s == 0 ? uArms.xy : uArms.zw;
    mat4 arm = getBoneMatrix(range.x + 0.6);
    int o = (abs(aMeta.y - 4.0) < 0.5 ? 4 : 0) + s * 2;
    vec3 a = (arm * (bindMatrix * vec4(uArmAt[o], 1.0))).xyz, e = (arm * (bindMatrix * vec4(uArmAt[o + 1], 1.0))).xyz, d = normalize(e - a);
    from[s] = a; to[s] = e;
    float high = acos(clamp(-dot(d, up), -1.0, 1.0));
    vec4 on = step(range.xxxx, skinIndex) * step(skinIndex, range.yyyy) * skinWeight;
    float w = dot(on, vec4(1.0));
    if (w > 0.0 && high > ${f(WITH)}) {
      vec3 q = vec3(0.0), x = cross(up, d);
      for (int i = 0; i < 4; i++) if (on[i] > 0.0) q += (getBoneMatrix(skinIndex[i]) * v).xyz * on[i];
      q = q / w - a;
      float less = high - ${f(WITH)} - ${f(MOST - WITH)} * (1.0 - exp((${f(WITH)} - high) / ${f(MOST - WITH)}));
      x /= max(length(x), 1e-4);
      p += (turnAbout(q, x, less) - q) * w;
      n = mix(n, turnAbout(n, x, less), w);
    }
    float way = atan(dot(d, left) * (s == 0 ? 1.0 : -1.0), dot(d, front)), side = clamp((way - ${f(AHEAD[1])}) / ${f(ASIDE[1] - AHEAD[1])}, 0.0, 1.0);
    float k = clamp((high - ${f(HANGS)}) / (mix(${f(AHEAD[0])}, ${f(ASIDE[0])}, side) - ${f(HANGS)}), 0.0, ${f(FURTHER)}) * (1.0 - smoothstep(1.9, 2.6, abs(way))) * (s == 0 ? mine : 1.0 - mine);
    ahead += k * (1.0 - side); aside += k * side;
  }
  if (ahead + aside > 0.0) {
    int i = int(id.x * 255.0 + 0.5) * 1024 + int(id.y * 255.0 + 0.5) * 4;
    vec3 way_ = vec3(aMeta.y > 4.5 ? -1.0 : 1.0, 1.0, 1.0);
    p += chest * (way_ * (liftOf(i, ${f(LIFT_IS[0])}) * ahead + liftOf(i + 2, ${f(LIFT_IS[0])}) * aside));
    n += chest * (way_ * (liftOf(i + 1, ${f(LIFT_IS[1])}) * ahead + liftOf(i + 3, ${f(LIFT_IS[1])}) * aside));
  }
  // (what's between the ways it was hung: out of the sleeve, on whichever side of it)
  for (int s = 0; s < 2; s++) {
    vec3 d = to[s] - from[s], q = p - from[s];
    float t = clamp(dot(q, d) / dot(d, d), 0.0, 1.0);
    q -= d * t;
    // (right on the bone: up, or down if it's already below)
    vec3 off = up * (max(0.0, 0.02 - length(q)) * (dot(q, up) < 0.0 ? -1.0 : 1.0));
    q += off; p += off;
    float r = length(q);
    if (r < ${f(SLEEVE)}) p += q * (0.9 * (${f(SLEEVE)} - r) / max(r, 0.01) * smoothstep(0.0, 0.35, t));
  }
  scarfAt = (bindMatrixInverse * vec4(p, 1.0)).xyz;
  scarfFace = normalize((bindMatrixInverse * vec4(n, 0.0)).xyz);
#endif
}
`;

/** What a strap's points say in aMeta.y: sorted a centimetre nearer than it is for each above 8. A back bends, the cloth and what lies close on it each a little differently, and a few millimetres cut it in two. */
export const STRAP = { near: 9, far: 11 } as const;
/**
 * What of a headcloth, or a woman's scarf, lies on a robe is as good as in it: a sleeve's fold a centimetre too far out came through it as a
 * hole. So from the shoulders down it's sorted this much nearer than it is; it is drawn where it is.
 */
export const OVER_ROBE = /* glsl */ `#include <project_vertex>
float over_ = aMeta.x > 5.5 && aMeta.x < 6.5 ? 0.028 - 0.028 * smoothstep(1.44, 1.52, position.y) : aMeta.y > 8.5 && aMeta.w < 2.5 ? 0.01 * aMeta.y - 0.08 : 0.0;
if (over_ > 0.0) {
  vec4 nearer = projectionMatrix * vec4(mvPosition.xyz * (1.0 - over_ / max(length(mvPosition.xyz), 0.2)), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

/** what of the kit's picture of lifts a point's number is, and where its four places in it start */
export const liftId = (shade: ArrayLike<number>, i: number): number => shade[i * 4 + 1]! * 256 + shade[i * 4 + 3]!;

/** What the shader does to a point, sum for sum: as its bones have it (`p`), the share of an arm's bones in that and where they alone have it, each arm's joints, and how his chest is turned. */
export class Scarf {
  private readonly x = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  constructor(private readonly lifts: Int8Array) {}
  private of(i: number, is: number, k: number, chest: THREE.Matrix3, p: THREE.Vector3, way: number): void {
    const a = this.lifts, s = (a[i * 4 + 3]! / 127) * is * k / 127;
    p.add(this.v.set(a[i * 4]! * s * way, a[i * 4 + 1]! * s, a[i * 4 + 2]! * s).applyMatrix3(chest));
  }
  over(p: THREE.Vector3, restX: number, id: number, arms: readonly { w: number; at: THREE.Vector3; s: THREE.Vector3; e: THREE.Vector3 }[], chest: THREE.Matrix3, flipped = false): THREE.Vector3 {
    const { x, v, d } = this, clamp = THREE.MathUtils.clamp, ss = THREE.MathUtils.smoothstep;
    const up = new THREE.Vector3(0, 1, 0).applyMatrix3(chest).normalize(), front = new THREE.Vector3(0, 0, 1).applyMatrix3(chest).normalize(), left = new THREE.Vector3().crossVectors(up, front);
    const mine = ss(restX, -0.06, 0.06);
    let ahead = 0, aside = 0;
    arms.forEach(({ w, at, s, e }, i) => {
      d.subVectors(e, s).normalize();
      const high = Math.acos(clamp(-d.dot(up), -1, 1));
      if (w > 0 && high > WITH) {
        const less = high - WITH - (MOST - WITH) * (1 - Math.exp((WITH - high) / (MOST - WITH)));
        v.subVectors(at, s);
        p.addScaledVector(v, -w).addScaledVector(v.applyAxisAngle(x.crossVectors(up, d).normalize(), less), w);
      }
      const way = Math.atan2(d.dot(left) * (i ? -1 : 1), d.dot(front)), side = clamp((way - AHEAD[1]) / (ASIDE[1] - AHEAD[1]), 0, 1);
      const k = clamp((high - HANGS) / (AHEAD[0] + (ASIDE[0] - AHEAD[0]) * side - HANGS), 0, FURTHER) * (1 - ss(Math.abs(way), 1.9, 2.6)) * (i ? 1 - mine : mine);
      ahead += k * (1 - side); aside += k * side;
    });
    if (ahead + aside > 0) { const way = flipped ? -1 : 1; this.of(id * 4, LIFT_IS[0], ahead, chest, p, way); this.of(id * 4 + 2, LIFT_IS[0], aside, chest, p, way); }
    for (const { s, e } of arms) {
      d.subVectors(e, s); v.subVectors(p, s);
      const t = clamp(v.dot(d) / d.lengthSq(), 0, 1), off = Math.max(0, 0.02 - v.addScaledVector(d, -t).length()) * (v.dot(up) < 0 ? -1 : 1), r = v.addScaledVector(up, off).length();
      p.addScaledVector(up, off);
      if (r < SLEEVE) p.addScaledVector(v, 0.9 * (SLEEVE - r) / Math.max(r, 0.01) * ss(t, 0, 0.35));
    }
    return p;
  }
}

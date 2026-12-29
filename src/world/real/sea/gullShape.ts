import * as THREE from "three";

/**
 * A slender-billed gull, a metre and a bit across its wings: a body drawn out from bill to tail, and each wing in three joints (arm, hand,
 * tip) thin and cambered, black at the tips. Drawn as many at once: how each beats, glides and leans is the vertex shader's, from its own
 * numbers (`aFly`: where in its beat it is, how deep the beat, how far folded; `aTurn`: head's turn).
 */
const WHITE = [0.93, 0.93, 0.91], GREY = [0.62, 0.66, 0.7], BLACK = [0.07, 0.07, 0.08], BILL = [0.55, 0.12, 0.07], LEG = [0.55, 0.16, 0.1];
type RGB = readonly number[];

export function gullGeometry(fine = 1): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], wing: number[] = [], idx: number[] = [], N = Math.max(5, Math.round(9 * fine));
  const v = (x: number, y: number, z: number, c: RGB, w = 0): number => { pos.push(x, y, z); col.push(c[0]!, c[1]!, c[2]!); wing.push(w); return pos.length / 3 - 1; };
  // the body: rings from the bill's tip back to the tail; [z, y, half width, half height, colour]
  const R: [number, number, number, number, RGB][] = [[0.262, 0.018, 0.002, 0.003, BILL], [0.235, 0.024, 0.006, 0.008, BILL], [0.212, 0.03, 0.011, 0.012, BILL], [0.208, 0.031, 0.013, 0.014, WHITE], [0.19, 0.036, 0.026, 0.028, WHITE], [0.16, 0.036, 0.034, 0.035, WHITE], [0.125, 0.024, 0.034, 0.036, WHITE], [0.08, 0.006, 0.046, 0.048, WHITE], [0.02, 0, 0.057, 0.055, WHITE], [-0.05, 0.002, 0.052, 0.046, WHITE], [-0.12, 0.008, 0.032, 0.026, WHITE], [-0.17, 0.012, 0.026, 0.009, WHITE], [-0.25, 0.012, 0.052, 0.003, WHITE]];
  R.forEach(([z, y, a, b, c], r) => { for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI * 2, up = Math.sin(t); v(Math.cos(t) * a, y + up * b, z, up > 0.45 && z < 0.09 && z > -0.13 ? GREY : c); } if (r) for (let i = 0; i < N; i++) { const p = r * (N + 1) + i, q = p - N - 1; idx.push(p, q, p + 1, p + 1, q, q + 1); } });
  { const c = v(0, 0.012, -0.262, WHITE), r = (R.length - 1) * (N + 1); for (let i = 0; i < N; i++) idx.push(c, r + i, r + i + 1); }
  // an eye each side, its feet drawn up under the tail
  for (const s of [-1, 1]) { const a = v(s * 0.0325, 0.046, 0.181, BLACK), b = v(s * 0.0345, 0.046, 0.171, BLACK), c = v(s * 0.0335, 0.053, 0.176, BLACK), d = v(s * 0.034, 0.041, 0.176, BLACK); idx.push(a, c, b, a, b, d, a, b, c, a, d, b); const e = v(s * 0.014, -0.024, -0.09, LEG), f = v(s * 0.014, -0.016, -0.2, LEG), g = v(s * 0.022, -0.02, -0.2, LEG); idx.push(e, f, g, e, g, f); }
  // the wings: stations out along the span: [x, leading edge z, trailing edge z, y]
  const W: [number, number, number, number][] = [[0.035, 0.075, -0.085, 0.03], [0.12, 0.1, -0.075, 0.036], [0.22, 0.12, -0.05, 0.036], [0.31, 0.105, -0.055, 0.032], [0.41, 0.055, -0.085, 0.026], [0.49, -0.005, -0.12, 0.02], [0.56, -0.075, -0.145, 0.015], [0.6, -0.13, -0.155, 0.012]];
  for (const s of [-1, 1]) for (const side of [1, -1]) {
    const base = pos.length / 3; for (const [x, f, b, y] of W) for (let k = 0; k <= 3; k++) { const t = k / 3, z = f + (b - f) * t, up = y + 0.016 * Math.sin(Math.PI * Math.min(1, t * 1.3 + 0.1)) * (1 - x) + (side > 0 ? 0.003 : -0.003) * (1 - t), tip = x > 0.5 || (x > 0.42 && t > 0.6); v(s * x, up, z, tip ? BLACK : side > 0 ? (t > 0.85 ? WHITE : GREY) : WHITE, s * x); }
    for (let i = 1; i < W.length; i++) for (let k = 0; k < 3; k++) { const p = base + i * 4 + k, q = p - 4; if (s * side > 0) idx.push(q, p, q + 1, p, p + 1, q + 1); else idx.push(q, q + 1, p, p, q + 1, p + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("aWing", new THREE.Float32BufferAttribute(wing, 1)); g.computeVertexNormals(); return g;
}

/** its wings bent at the shoulder and the wrist; the same bend turns what they're lit by */
export function gullMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true }); m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace("#include <common>", /* glsl */`#include <common>
      attribute float aWing; attribute vec3 aFly;
      // aFly: where in its beat, how deep it is (rad), how far folded
      vec2 bent(vec2 p, vec2 at, float a) { p -= at; float c = cos(a), s = sin(a); return at + vec2(c * p.x - s * p.y, s * p.x + c * p.y); }`)
      .replace("#include <beginnormal_vertex>", /* glsl */`
      float side = sign(aWing), out1 = abs(aWing), lift = 0.1 + 0.05 * aFly.z + aFly.y * sin(aFly.x), hand = -0.16 - 0.35 * aFly.z + aFly.y * 1.05 * sin(aFly.x - 1.15), arm = step(0.001, out1), far1 = smoothstep(0.2, 0.26, out1);
      vec3 objectNormal = normal; { vec2 n = vec2(objectNormal.x * side, objectNormal.y); n = mix(n, bent(n, vec2(0.0), hand), far1); n = mix(n, bent(n, vec2(0.0), lift), arm); if (arm > 0.5) objectNormal = vec3(n.x * side, n.y, objectNormal.z); }`)
      .replace("#include <begin_vertex>", /* glsl */`
      vec3 transformed = position; if (arm > 0.5) { vec2 p = vec2(position.x * side, position.y); if (out1 > 0.22) p = bent(p, vec2(0.22, 0.036), hand); p = bent(p, vec2(0.035, 0.03), lift); transformed.xy = vec2(p.x * side, p.y);
        // (drawn in and swept back a little on the way up, and in a fast glide)
        float sweep = max(0.0, cos(aFly.x)) * aFly.y * 0.35 + aFly.z * 0.5; transformed.x *= 1.0 - 0.28 * sweep; transformed.z -= max(0.0, out1 - 0.2) * sweep * 0.7; }`);
  }; m.customProgramCacheKey = () => "sea-gulls"; return m;
}

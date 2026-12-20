import * as THREE from "three";
import { ENV, lit } from "../env/shared";
import { box, build, cyl, type Part } from "./shapes";

/**
 * The animals' shapes and how they move: low-poly stray cats, gulls and sheep built from parts,
 * and (close by, when it has loaded) the real camel model the prop layer draws standing in the pens.
 * Each kind is one instanced mesh; how each one moves is worked out in its vertex shader from a
 * vec4 per instance (`aAnim`): x its own phase, y how much it's walking (0 … 1), z its pose, w for
 * a gull how hard it's flapping. Legs swing about the hip, a tail sways, a gull's wings beat or
 * fold, a sheep's head goes down to graze, a cat lies down in a loaf or stretches.
 *
 * Parts (`aPart`): 1–4 legs (front left, front right, back left, back right), 5 tail, 6 head,
 * 7 left wing, 8 right wing; 0 the body.
 */

/** poses (`aAnim.z`): standing; lying (a cat's loaf, a camel couched); stretching or grazing; flying */
export const POSE = { stand: 0, lie: 1, low: 2, fly: 3 } as const;

/** A stray cat, nose to +z, 0.25 m at the shoulder. */
export function catShape(): THREE.BufferGeometry {
  const c = "#ffffff", parts: Part[] = [
    { g: box(0.15, 0.13, 0.4, 0, 0.21, 0), color: c },
    { g: box(0.12, 0.11, 0.12, 0, 0.29, 0.24), color: c, part: 6 },
    { g: box(0.04, 0.05, 0.02, -0.035, 0.36, 0.25), color: c, part: 6 },
    { g: box(0.04, 0.05, 0.02, 0.035, 0.36, 0.25), color: c, part: 6 },
    { g: box(0.04, 0.03, 0.04, 0, 0.27, 0.31), color: "#e9d7c8", part: 6 },
    { g: box(0.03, 0.03, 0.3, 0, 0.3, -0.33, -0.7), color: c, part: 5 },
  ];
  [[-0.05, 0.15], [0.05, 0.15], [-0.05, -0.15], [0.05, -0.15]].forEach(([x, z], i) => parts.push({ g: box(0.035, 0.17, 0.035, x!, 0.085, z!), color: c, part: i + 1 }));
  return build(parts);
}

/** A gull, nose to +z, wings spread along x (folded by the shader when it stands). */
export function gullShape(): THREE.BufferGeometry {
  const white = "#f4f4f1", grey = "#9aa3ab";
  // (a swept wing, root at the body, tip 0.62 m out: drawn from both sides)
  const wing = (s: number) => new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0.18, 0.1, s * 0.62, 0.18, -0.08, 0, 0.18, -0.12, 0, 0.18, 0.1, s * 0.3, 0.18, 0.08, s * 0.62, 0.18, -0.08], 3));
  return build([
    { g: box(0.11, 0.1, 0.36, 0, 0.17, 0), color: white },
    { g: box(0.07, 0.07, 0.08, 0, 0.23, 0.2), color: white },
    { g: box(0.02, 0.02, 0.06, 0, 0.22, 0.27), color: "#e2b43a" },
    { g: box(0.08, 0.02, 0.12, 0, 0.18, -0.22), color: grey, part: 5 },
    { g: wing(-1), color: grey, part: 7 },
    { g: wing(1), color: grey, part: 8 },
    { g: cyl(0.01, 0.01, 0.12, -0.03, 0, 0, 3), color: "#d9a441", part: 1 },
    { g: cyl(0.01, 0.01, 0.12, 0.03, 0, 0, 3), color: "#d9a441", part: 2 },
  ]);
}

/** A sheep (Naeemi colours by tint), nose to +z. */
export function sheepShape(): THREE.BufferGeometry {
  const wool = "#ffffff", face = "#4a3a30", parts: Part[] = [
    { g: box(0.44, 0.42, 0.88, 0, 0.55, 0), color: wool },
    { g: box(0.2, 0.24, 0.3, 0, 0.72, 0.55), color: face, part: 6 },
    { g: box(0.16, 0.05, 0.08, 0, 0.8, 0.48), color: face, part: 6 },
    { g: box(0.1, 0.12, 0.08, 0, 0.5, -0.47), color: wool, part: 5 },
  ];
  [[-0.14, 0.3], [0.14, 0.3], [-0.14, -0.3], [0.14, -0.3]].forEach(([x, z], i) => parts.push({ g: box(0.08, 0.38, 0.08, x!, 0.19, z!), color: "#3a2e28", part: i + 1 }));
  return build(parts);
}

/** A camel in plain parts (until the real model loads, and on phones beyond its range), nose to +z, 2.1 m at the hump. */
export function camelShape(): THREE.BufferGeometry {
  const c = "#ffffff", parts: Part[] = [
    { g: box(0.62, 0.62, 1.7, 0, 1.45, 0), color: c },
    { g: box(0.5, 0.42, 0.8, 0, 1.86, -0.05), color: c },
    { g: box(0.22, 0.75, 0.26, 0, 1.75, 0.92, 0.55), color: c, part: 6 },
    { g: box(0.2, 0.2, 0.42, 0, 2.15, 1.25), color: c, part: 6 },
    { g: box(0.06, 0.55, 0.06, 0, 1.2, -0.88, 0.2), color: c, part: 5 },
  ];
  [[-0.2, 0.62], [0.2, 0.62], [-0.2, -0.62], [0.2, -0.62]].forEach(([x, z], i) => parts.push({ g: box(0.13, 1.2, 0.15, x!, 0.6, z!), color: "#e4d9c8", part: i + 1 }));
  return build(parts);
}

/**
 * The animals' material: the world's light (lit), and the moves. `hip`: the legs' pivot height
 * (m, in the shape's own frame); `stride`: how far a leg swings (radians); `cadence`: steps a second
 * at a full walk; `pace`: the legs on a side move together (a camel), else diagonal pairs.
 * `byHeight`: the shape has no parts (a loaded model): its legs are whatever's below the hip.
 */
export function animalMaterial(o: { hip: number; stride: number; cadence: number; pace?: boolean; stretch?: number; both?: boolean; byHeight?: { front: number; head: number }; map?: THREE.Texture | null; color?: THREE.ColorRepresentation }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: !o.byHeight, roughness: 0.9, map: o.map ?? null, color: o.color ?? "#ffffff", side: o.both ? THREE.DoubleSide : THREE.FrontSide });
  const hip = o.hip.toFixed(3), stride = o.stride.toFixed(3), cad = (o.cadence * Math.PI * 2).toFixed(3);
  m.onBeforeCompile = sh => {
    sh.uniforms.uLifeTime = ENV.time;
    const part = o.byHeight
      ? `float part = position.y < ${hip} ? (position.z > 0.0 ? (position.x < 0.0 ? 1.0 : 2.0) : (position.x < 0.0 ? 3.0 : 4.0)) : (position.z > ${o.byHeight.front.toFixed(3)} && position.y > ${o.byHeight.head.toFixed(3)} ? 6.0 : 0.0);`
      : "float part = aPart;";
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        uniform float uLifeTime;
        attribute vec4 aAnim;
        ${o.byHeight ? "" : "attribute float aPart;"}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        {
          ${part}
          float t = uLifeTime * ${cad} + aAnim.x * 6.2832, walk = aAnim.y, pose = aAnim.z;
          float lie = clamp(1.0 - abs(pose - 1.0), 0.0, 1.0), low = clamp(1.0 - abs(pose - 2.0), 0.0, 1.0), fly = clamp(pose - 2.0, 0.0, 1.0);
          if (part > 0.5 && part < 4.5) {
            // a leg: swung about the hip, front and back half a stride apart (diagonals, or each side's together)
            float side = (part < 2.5) ? 0.0 : 1.0, lr = mod(part, 2.0) < 0.5 ? 1.0 : 0.0;
            float ph = ${o.pace ? "lr * 3.1416" : "(side + lr) * 3.1416"};
            float a = sin(t + ph) * ${stride} * walk, below = max(0.0, ${hip} - transformed.y);
            transformed.z += sin(a) * below;
            transformed.y += (1.0 - cos(a)) * below * 0.5;
            // (lying: folded up flat under the body, which comes down onto them)
            transformed.y = mix(transformed.y, ${hip} * 0.1 + transformed.y * 0.15, lie);
            // (a gull in the air tucks its feet up)
            transformed.y = mix(transformed.y, ${hip}, fly);
          }
          if (part > 4.5 && part < 5.5) transformed.x += sin(uLifeTime * 1.7 + aAnim.x * 9.0) * 0.06 * (1.0 - fly);
          if (part > 5.5 && part < 6.5) {
            // the head: a nod as they walk, and down to the ground to graze (or a cat's front low in a stretch)
            transformed.y += sin(t * 2.0) * 0.012 * walk;
            transformed.y -= low * max(0.0, transformed.y - ${hip} * 0.6) * 0.75;
            transformed.z += low * 0.08;
          }
          if (part > 6.5 && part < 8.5) {
            // a wing: spread and beating in the air, folded along the back on the ground
            float s = part < 7.5 ? -1.0 : 1.0, span = abs(transformed.x);
            float beat = sin(uLifeTime * 9.0 + aAnim.x * 6.2832) * 0.75 * aAnim.w + 0.12 * fly;
            vec2 w = vec2(span * cos(beat), span * sin(beat));
            transformed.x = mix(s * span * 0.18, s * w.x, fly);
            transformed.y += mix(0.02 - span * 0.05, w.y, fly);
            transformed.z -= (1.0 - fly) * span * 0.35;
          }
          // lying, the body sinks to the ground; stretching, the front goes down
          transformed.y -= lie * ${hip} * 0.8 * (part > 0.5 && part < 4.5 ? 0.0 : 1.0);
          if (part < 0.5 || part > 4.5) transformed.y -= low * max(0.0, transformed.z) * ${(o.stretch ?? 0).toFixed(2)};
        }`);
  };
  m.customProgramCacheKey = () => `animal|${hip}|${stride}|${cad}|${o.pace ? 1 : 0}|${o.stretch ?? 0}|${o.byHeight ? `h${o.byHeight.front}/${o.byHeight.head}` : "p"}`;
  return lit(m);
}

/** The per-instance motion of an instanced animal mesh. */
export function withAnim(g: THREE.BufferGeometry, max: number): THREE.InstancedBufferAttribute {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("aAnim", a);
  return a;
}

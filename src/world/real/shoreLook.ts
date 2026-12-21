/**
 * Real-size Kuwait: how the shore looks on the ground, by the shore field (shore.ts, shoreAtlas.ts):
 * the beach's dry sand and its wet strip at the water's edge, rip-rap's stones, a seawall's or a
 * quay's concrete face with its weed line. Worked out per pixel from the field, so it's at the
 * coastline at every level of detail (a far tile's 31 m triangles included) and runs on across tiles.
 */
import type * as THREE from "three";
import { SHORE_GLSL } from "./shore";

/** what the ground's material needs for it */
export interface ShoreMaterial { glsl: string; uniforms: Record<string, THREE.IUniform> }

export const shoreMaterial = (uniforms: Record<string, THREE.IUniform>): ShoreMaterial => ({ glsl: SHORE_GLSL, uniforms });

/**
 * GLSL in the ground's fragment shader (terrainMesh.ts), after its own colouring: `diffuseColor`,
 * `vXZ` (world), `vLocal` (the tile's own), `depth` (under the sea's level, m) and `far` are there.
 */
export const SHORE_FRAGMENT = /* glsl */ `
  {
    vec3 sh = shoreAt(vXZ);
    if (sh.z > 0.5) {
      float d = sh.x;
      // (a far tile's land by the shore lies just under the sea's level: no seabed's light on it)
      if (d > 0.3) depth = min(depth, 0.0);
      if (abs(d) < 30.0) {
        vec4 kw = shoreKinds(sh.y);
        float detail = 1.0 - smoothstep(40.0, 260.0, far);
        vec3 col = diffuseColor.rgb;
        float lumC = dot(col, vec3(0.2126, 0.7152, 0.0722));
        // the sand's grain as the ground's own colour carries it (its brightness against its tone)
        // sand: dry up the beach, darker and wet in a strip at the water's edge, a swash line
        if (kw.x > 0.0 && d > -1.0) {
          float dry = kw.x * (1.0 - smoothstep(5.0, 22.0, d)) * 0.55 * step(0.0, d);
          col = mix(col, vec3(0.80, 0.67, 0.43) * (0.85 + 0.3 * lumC / 0.62), dry);
          float wet = kw.x * (1.0 - smoothstep(0.4, 2.4, d));
          col = mix(col, vec3(0.56, 0.45, 0.29) * (0.85 + 0.3 * lumC / 0.62), wet * 0.6);
          float swash = kw.x * (1.0 - smoothstep(0.0, 0.35, abs(d - 3.0))) * detail;
          col = mix(col, vec3(0.62, 0.52, 0.36), swash * 0.5);
        }
        // rock: rip-rap, blocks of a metre or so, darker and weedy at and under the water
        float rockW = kw.y * (1.0 - smoothstep(4.0, 6.5, d)) * (1.0 - smoothstep(4.0, 7.0, -d));
        if (rockW > 0.0) {
          vec2 q = vXZ * 1.3;
          vec2 c = floor(q + 0.45 * sin(q.yx * 0.7));
          vec3 p3 = fract(vec3(c.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          float hsh = fract((p3.x + p3.y) * p3.z);
          vec2 f = fract(q + 0.45 * sin(q.yx * 0.7)) - 0.5;
          float edge = smoothstep(0.32, 0.5, max(abs(f.x), abs(f.y)));
          vec3 stone = mix(vec3(0.20, 0.18, 0.145), vec3(0.40, 0.36, 0.29), hsh);
          stone *= 1.0 - 0.45 * edge * detail;
          float weed = 1.0 - smoothstep(-0.2, 0.5, -depth);
          stone = mix(stone, vec3(0.10, 0.11, 0.07), weed * 0.6);
          col = mix(col, stone, rockW);
        }
        // a seawall or a quay: concrete, the coping a little lighter, the face stained, the weed line at the water
        float hardW = (kw.z + kw.w) * (1.0 - smoothstep(1.3, 2.2, d)) * (1.0 - smoothstep(2.0, 4.0, -d));
        if (hardW > 0.0) {
          vec3 conc = mix(vec3(0.30, 0.285, 0.25), vec3(0.50, 0.475, 0.42), smoothstep(-0.2, 0.6, d));
          conc *= 0.92 + 0.08 * fract(sin(dot(floor(vXZ / 2.5), vec2(12.9898, 78.233))) * 43758.5453);
          float weed = 1.0 - smoothstep(0.0, 0.45, abs(-depth - 0.05));
          conc = mix(conc, vec3(0.09, 0.10, 0.07), weed * 0.7 * step(d, 0.6));
          col = mix(col, conc, hardW);
        }
        diffuseColor.rgb = col;
      }
    }
  }
`;

/**
 * Real-size Kuwait's buildings: their materials, made once and shared by every tile.
 *
 * - `facadeMaterial`: everything a tile's buildings are joined into. Flat colours by vertex (the Kit's
 *   look), the Kit's glow and gloss (aFx: gate lamps, signs, glass), and the facades drawn by the shader
 *   from aWin (style, base, top) and where on the wall a point is: windows in storeys, shopfronts on the
 *   ground floor, ribbon windows, curtain glass, roll-up shutters, a mosque's tall windows. After dark
 *   some windows are lit (by the same `night` the rest of the world lights by: env/shared ENV.night),
 *   the shops along the street nearly all of them.
 * - `propMaterial`: the instanced small things (water tanks, AC units, dishes, palms): the Kit's own.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { Kit } from "../../kit/Kit";

let facade: THREE.MeshStandardMaterial | null = null;

const FACADE = /* glsl */ `
  float bWin = 0.0;
  {
    float st = floor(vWin.x + 0.5);
    float side = 1.0 - step(0.55, abs(vBWN.y));
    vec2 tn = normalize(vec2(-vBWN.z, vBWN.x) + 1e-5);
    float u = dot(vEnvWP.xz, tn);
    float y = vEnvWP.y - vWin.y, top = vWin.z - vWin.y;
    float sh = st == 2.0 || st == 3.0 ? 3.2 : 3.4;
    float fl = floor(y / sh), fy = fract(y / sh);
    float below = step(y, top - 1.0) * step(0.4, y);
    float glassy = 0.0;
    if (st == 1.0) {
      // a villa: pairs of tall windows a storey, here and there behind a screen
      float fu = fract(u / 3.8);
      bWin = step(0.3, fu) * step(fu, 0.7) * step(0.28, fy) * step(fy, 0.8);
    } else if (st == 2.0 || st == 3.0) {
      // flats: a window and a balcony door a bay, the shops below (3)
      float fu = fract(u / 3.0);
      bWin = step(0.2, fu) * step(fu, 0.62) * step(0.3, fy) * step(fy, 0.82);
      if (st == 3.0 && fl < 0.5) bWin = step(0.04, fract(u / 4.6)) * step(fract(u / 4.6), 0.96) * step(0.04, fy) * step(fy, 0.72);
    } else if (st == 4.0) {
      // offices, schools, hospitals: ribbon windows
      bWin = step(0.36, fy) * step(fy, 0.86) * step(0.06, fract(u / 1.8));
      glassy = 0.5;
    } else if (st == 5.0) {
      // a glass tower: mullions and floor lines
      float fu = fract(u / 1.6);
      bWin = (1.0 - max(step(fu, 0.05), step(0.95, fu))) * (1.0 - step(fy, 0.07));
      glassy = 1.0;
    } else if (st == 6.0) {
      // a warehouse: a strip of high windows, roll-up shutters at the bottom
      float fu = fract(u / 6.0);
      bWin = step(y, top - 1.6) * step(top - 2.6, y) * step(0.1, fract(u / 2.0)) * step(fract(u / 2.0), 0.9);
      float shut = step(0.12, fu) * step(fu, 0.72) * step(y, 4.2);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.42, 0.44, 0.46), vec3(0.55, 0.57, 0.58), step(0.5, fract(y * 3.3))), shut * side);
    } else if (st == 7.0) {
      // a mosque: tall arched windows
      float fu = fract(u / 3.2), cx = (fu - 0.5) * 3.2;
      float arch = step(y, 4.6 + sqrt(max(0.0, 0.36 - cx * cx)) * 1.2);
      bWin = step(0.31, fu) * step(fu, 0.69) * step(1.1, y) * arch * step(y, top - 1.4);
    } else if (st == 8.0) {
      // a school: long windows in pairs
      float fu = fract(u / 4.0);
      bWin = step(0.08, fu) * step(fu, 0.92) * step(0.34, fy) * step(fy, 0.76) * (1.0 - step(0.48, fu) * step(fu, 0.52));
    } else if (st == 9.0) {
      // a shop: glass at the front, a band over it
      bWin = step(0.3, y) * step(y, 3.1) * step(0.05, fract(u / 4.0)) * step(fract(u / 4.0), 0.95);
    }
    bWin *= side * step(0.5, st) * (st == 6.0 || st == 9.0 ? 1.0 : below);
    // the storeys' lines, and the roofs a little lighter
    float band = st > 0.5 && st != 5.0 && st != 6.0 ? step(fy, 0.06) * step(sh, y) * step(y, top - 1.0) : 0.0;
    diffuseColor.rgb *= 1.0 - 0.1 * band * side;
    vec3 pane = mix(vec3(0.12, 0.15, 0.18), vec3(0.3, 0.42, 0.52) + 0.05 * sin(vEnvWP.y * 0.07), glassy);
    diffuseColor.rgb = mix(diffuseColor.rgb, pane, bWin);
    vBLit = bWin;
    // which are lit after dark: the shops nearly all, the rooms above here and there
    float bay = floor(u / (st == 5.0 ? 4.8 : st == 4.0 ? 3.6 : 3.0));
    float hs = fract(sin(dot(vec2(bay, fl) + floor(vEnvWP.xz / 37.0), vec2(127.1, 311.7))) * 43758.5453);
    float shop = (st == 3.0 && fl < 0.5) || st == 9.0 ? 1.0 : 0.0;
    float on = step(hs, mix(st == 4.0 || st == 5.0 ? 0.42 : st == 7.0 ? 0.9 : 0.34, 0.85, shop));
    vBGlow = mix(vec3(1.0, 0.8, 0.52), vec3(0.75, 0.87, 1.0), step(0.8, fract(hs * 7.3)) + step(3.5, st) * step(st, 5.5) * 0.5) * on * (1.0 + shop * 0.7);
  }`;

/** the buildings' material (one for every tile: made once) */
export function facadeMaterial(): THREE.MeshStandardMaterial {
  if (facade) return facade;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aWin; varying vec3 vWin; varying vec3 vBWN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWin = aWin; vBWN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWin; varying vec3 vBWN; float vBLit; vec3 vBGlow;")
      .replace("#include <color_fragment>", `#include <color_fragment>\n${FACADE}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.15, vBLit);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vBGlow * vBLit * uEnvNight * 0.9;");
  };
  m.customProgramCacheKey = () => "realBlocks";
  facade = lit(m, { kit: true });
  return facade;
}

/** the instanced small things' material: the Kit's own (flat colours, glow and gloss by vertex) */
export function propMaterial(): THREE.MeshStandardMaterial {
  return Kit.material();
}

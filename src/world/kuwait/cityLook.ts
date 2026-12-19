import * as THREE from "three";
import { lit } from "../env/shared";

/**
 * How Kuwait City looks: its materials (asphalt with lane markings, paving, the buildings' facades
 * drawn by a shader so any box becomes a building) and the shapes it's furnished with (palms, street
 * lamps, rooftop water tanks), all made in code.
 */

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** speckle: fine grit over a fill (asphalt, paving) */
function grit(g: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], spread: number, n: number): void {
  g.fillStyle = `rgb(${base.join(",")})`;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const d = (Math.random() - 0.5) * spread;
    g.fillStyle = `rgba(${base.map(v => Math.round(v + d)).join(",")},0.55)`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

const ASPHALT: [number, number, number] = [62, 63, 66];

/**
 * A road 16 m wide, one tile 16 m long (u across, v along): two lanes each way, white dashes between
 * the lanes, a double line down the middle, solid edge lines.
 */
export function roadTexture(): THREE.CanvasTexture {
  const S = 512, m = S / 16;
  return canvas(S, S, g => {
    grit(g, S, S, ASPHALT, 26, 26000);
    g.fillStyle = "#e9e6dc";
    const line = (u: number, w: number, dash: boolean) => {
      if (!dash) { g.fillRect(u * m - (w * m) / 2, 0, w * m, S); return; }
      for (let v = 0; v < 16; v += 8) g.fillRect(u * m - (w * m) / 2, (v + 2) * m, w * m, 4 * m);
    };
    line(0.55, 0.15, false); line(15.45, 0.15, false);
    line(4.25, 0.13, true); line(11.75, 0.13, true);
    g.fillStyle = "#e2c35a";
    line(7.82, 0.12, false); line(8.18, 0.12, false);
  });
}

/** Plain asphalt (junctions). */
export function asphaltTexture(): THREE.CanvasTexture {
  return canvas(256, 256, g => grit(g, 256, 256, ASPHALT, 26, 7000));
}

/** A zebra crossing: white bars across a 16 m road (u across), transparent between. */
export function crossingTexture(): THREE.CanvasTexture {
  return canvas(512, 64, g => {
    g.clearRect(0, 0, 512, 64);
    g.fillStyle = "rgba(236,233,224,0.92)";
    for (let i = 0; i < 16; i++) if (i % 2 === 0) g.fillRect(i * 32 + 4, 4, 24, 56);
  }, false);
}

/** Paving: square concrete slabs `px` pixels a side, in a tint. */
export function pavingTexture(base: [number, number, number], px: number, joint = "rgba(70,62,52,0.35)"): THREE.CanvasTexture {
  return canvas(256, 256, g => {
    grit(g, 256, 256, base, 18, 5000);
    g.strokeStyle = joint;
    g.lineWidth = 2;
    for (let i = 0; i <= 256; i += px) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    }
  });
}

/** The squares on the Kuwait Towers' spheres: blue, green and steel discs. */
export function sequinTexture(): THREE.CanvasTexture {
  return canvas(512, 256, g => {
    g.fillStyle = "#c9ced3";
    g.fillRect(0, 0, 512, 256);
    const cols = ["#1d4f8f", "#2a6fb0", "#3c8f74", "#1f6b5a", "#b8c2cc", "#2b5d9c"];
    for (let y = 6; y < 256; y += 12) for (let x = 6 + ((y / 12) % 2) * 6; x < 512; x += 12) {
      g.fillStyle = cols[Math.floor(Math.random() * cols.length)]!;
      g.beginPath(); g.arc(x, y, 4.6, 0, Math.PI * 2); g.fill();
    }
  });
}

/**
 * A material textured in world space (no UVs needed: tops from x-z, sides from their face), `scale`
 * texture repeats per metre.
 */
export function worldMapped(map: THREE.Texture, scale: number, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.9, ...o });
  m.onBeforeCompile = sh => {
    sh.uniforms.uScale = { value: scale };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        vec3 wn3 = objectNormal;
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4; wn3 = mat3(instanceMatrix) * wn3;
        #endif
        vWP = (modelMatrix * wp4).xyz; vWN = normalize(mat3(modelMatrix) * wn3);`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uScale;")
      .replace("#include <map_fragment>", `
        vec3 an = abs(vWN);
        vec2 wuv = an.y > 0.5 ? vWP.xz : (an.x > an.z ? vWP.zy : vWP.xy);
        diffuseColor *= texture2D(map, wuv * uScale);`);
  };
  return m;
}

/**
 * The buildings' material: one box per building (an instanced unit box, base at 0), its facade drawn
 * by the shader from where on the box it is: rows of windows a floor (3.4 m) apart, shopfronts on the
 * ground floor, a plain parapet round the roof. Per building (instance attributes): its colour, its
 * top (m) and its style: 0 render with windows, 1 a glass tower, 2 windows behind mashrabiya screens.
 */
export function facadeMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aStyle; attribute float aTop; attribute float aBase;\nvarying vec3 vWP; varying vec3 vWN; varying float vStyle; varying float vTop; varying float vBase;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        vec3 wn3 = objectNormal;
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4; wn3 = mat3(instanceMatrix) * wn3;
        #endif
        vWP = (modelMatrix * wp4).xyz; vWN = normalize(mat3(modelMatrix) * wn3);
        vStyle = aStyle; vTop = aTop; vBase = aBase;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying float vStyle; varying float vTop; varying float vBase;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float gWin = 0.0;
        float side = 1.0 - step(0.5, abs(vWN.y));
        // (along the wall, whichever way it faces)
        float u = dot(vWP.xz, normalize(vec2(-vWN.z, vWN.x) + 1e-5));
        float y = vWP.y - vBase;
        float fl = floor(y / 3.4), fy = fract(y / 3.4);
        float glass = step(0.5, vStyle) * (1.0 - step(1.5, vStyle));
        float screens = step(1.5, vStyle);
        float below = step(y, vTop - vBase - 1.1);
        if (glass > 0.5) {
          float fu = fract(u / 1.6);
          float mull = max(step(fu, 0.05), step(0.95, fu));
          mull = max(mull, step(fy, 0.07));
          gWin = (1.0 - mull) * below * step(0.6, y);
        } else {
          float fu = fract(u / 3.1);
          float win = step(0.22, fu) * step(fu, 0.78) * step(0.3, fy) * step(fy, 0.84);
          float shop = step(0.06, fract(u / 4.4)) * step(fract(u / 4.4), 0.94) * step(0.05, fy) * step(fy, 0.78);
          gWin = (fl < 0.5 ? shop : win) * below;
          // mashrabiya: a lattice over the upper windows
          float lat = step(0.5, fract((u + y) * 3.0)) * step(0.5, fract((u - y) * 3.0));
          gWin *= fl < 0.5 ? 1.0 : mix(1.0, 0.45 + 0.4 * lat, screens);
        }
        gWin *= side;
        // a band under the parapet, and the roof a little lighter
        diffuseColor.rgb *= 1.0 - 0.12 * side * step(vTop - vBase - 1.1, y) * step(y, vTop - vBase - 0.9);
        diffuseColor.rgb *= mix(1.0, 1.06, 1.0 - side);
        vec3 pane = mix(vec3(0.13, 0.17, 0.21), vec3(0.32, 0.45, 0.55) + 0.06 * sin(vWP.y * 0.07), glass);
        pane = mix(pane, vec3(0.2, 0.17, 0.13), screens * step(0.5, fl) * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, pane, gWin);`)
      // at night some windows are lit (the shops along the street nearly all, the flats above here and there)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float bay = glass > 0.5 ? floor(u / 4.8) : floor(u / (fl < 0.5 ? 4.4 : 3.1));
          float hsh = fract(sin(dot(vec2(bay, fl) + floor(vWP.xz / 40.0), vec2(127.1, 311.7))) * 43758.5453);
          float on = step(hsh, fl < 0.5 ? 0.82 : 0.3);
          vec3 glow = mix(vec3(1.0, 0.8, 0.52), vec3(0.72, 0.86, 1.0), step(0.78, fract(hsh * 7.3)));
          totalEmissiveRadiance += glow * gWin * on * uEnvNight * (fl < 0.5 ? 1.5 : 0.85); }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, gWin);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.55, gWin * 0.6);");
  };
  return lit(m);
}

/** A unit box with its base at y = 0 (scaled per instance into buildings, kerbs, tanks). */
export function unitBox(): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
}

/** A date palm's crown: drooping fronds round the top of the trunk (at the origin). */
export function palmCrown(): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const N = 11, SEG = 7;
  for (let f = 0; f < N; f++) {
    const a = (f / N) * Math.PI * 2 + (f % 2) * 0.2;
    const up = f % 3 === 0 ? 0.55 : f % 3 === 1 ? 0.25 : 0.0;
    const len = 3.2 + (f % 2) * 0.6;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const r = t * len, y = Math.sin(t * Math.PI * 0.55) * (0.5 + up) - t * t * 1.9;
      const w = 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.04;
      pos.push(dx * r + px * w, y, dz * r + pz * w, dx * r - px * w, y - 0.05, dz * r - pz * w);
      if (i < SEG) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A street lamp: a pole 9 m tall with an arm out over the road (+x) and its lamp. */
export function lampGeometry(): THREE.BufferGeometry {
  const pole = new THREE.CylinderGeometry(0.07, 0.11, 9, 8);
  pole.translate(0, 4.5, 0);
  const arm = new THREE.BoxGeometry(1.8, 0.08, 0.08);
  arm.translate(0.9, 8.9, 0);
  const head = new THREE.BoxGeometry(0.7, 0.14, 0.28);
  head.translate(1.75, 8.82, 0);
  const geos = [pole, arm, head].map(g => g.toNonIndexed());
  return mergeAll(geos);
}

/** Joins geometries with positions and normals (and UVs where all have them). */
export function mergeAll(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const keys = ["position", "normal", "uv"].filter(k => geos.every(g => g.getAttribute(k)));
  const out = new THREE.BufferGeometry();
  for (const k of keys) {
    const size = geos[0]!.getAttribute(k).itemSize;
    const total = geos.reduce((n, g) => n + (g.index ? g.index.count : g.getAttribute("position").count), 0);
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of geos) {
      const a = g.getAttribute(k) as THREE.BufferAttribute;
      const ix = g.index;
      const n = ix ? ix.count : a.count;
      for (let i = 0; i < n; i++) {
        const v = ix ? ix.getX(i) : i;
        for (let c = 0; c < size; c++) arr[o++] = a.array[v * size + c] as number;
      }
    }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

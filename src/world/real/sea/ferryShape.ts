import * as THREE from "three";
import type { Kit } from "../../kit/Kit";
import { fair, mix, rise, Shapes, type P3 } from "./shape";

/**
 * The Failaka ferry as it's seen from beside it: 34 m of white hull with a flared bow, a saloon with windows all round, an open deck over it
 * with rows of benches under an awning, rails, the wheelhouse forward and a pair of funnels behind it. Bow +z, port +x, the still waterline at
 * y 0, its keel 1.4 m down. No line's colours or name on it, only the island's. Gives where a passenger stands on the open deck.
 */
export const FERRY = { deck: 5.12, seat: 0.46, rows: [-8.6, -6.6, -4.6, -2.6, -0.6], rail: 1.02, side: 4.1, stern: -14 } as const;
const WHITE = "#f1f1ec", BLUE = "#1f4f8a", RED = "#8e2c28", GREY = "#aab0b4", STEEL = "#cfd3d6", GLASS = "#22313d", DECK = "#4f6f66", RUBBER = "#1c1d1f", BUFF = "#d9cfb6", ORANGE = "#d8571f";

const top = fair([[-17, 4.15], [-9, 4.5], [3, 4.48], [9, 3.75], [13.5, 2.15], [17.2, 0.1]]), water = fair([[-17, 3.7], [-9, 4.15], [2, 4.05], [8, 2.85], [12.5, 1.15], [15.4, 0.06]]), sheer = fair([[-17, 2.4], [-4, 2.4], [6, 2.52], [12, 3.0], [17.2, 3.75]]);
// the hull: from the waterline up it leans out, more and more towards the bow; its stem raked
const at = (u: number, h: number): P3 => { const z = mix(-17, 17.2, u), bow = rise(0.72, 1, u), up = Math.max(0, h) / sheer(z), zz = z - (1 - Math.min(1, up)) * 1.8 * bow, w = mix(water(Math.min(15.4, z * (1 - 0.105 * bow))), top(z), Math.min(1, up) ** (1 + 0.8 * bow)); return [Math.max(0.03, w), h, zz]; };

export function ferryShape(k: Kit): P3 {
  const s = new Shapes(k);
  s.sides((u, v) => { const w = at(u, 0.24 * v), y = mix(-1.4 * (1 - 0.5 * rise(0.8, 1, u)), 0.24, v); return [w[0] * (0.25 + 0.75 * Math.sin(v * Math.PI / 2) ** 0.7), y, w[2] - (1 - v) * 1.6 * rise(0.75, 1, u)]; }, 26, 5, RED, { flip: true, exact: true });
  s.sides((u, v) => at(u, mix(0.24, sheer(mix(-17, 17.2, u)) - 0.62, v)), 30, 5, WHITE, { flip: true, exact: true, gloss: 0.35 }); s.sides((u, v) => { const z = mix(-17, 17.2, u); return at(u, mix(sheer(z) - 0.62, sheer(z) - 0.12, v)); }, 30, 1, BLUE, { flip: true, exact: true, gloss: 0.35 });
  s.sides((u, v) => { const z = mix(-17, 17.2, u); return at(u, mix(sheer(z) - 0.12, sheer(z), v)); }, 30, 1, WHITE, { flip: true, exact: true });
  s.skin((u, v) => [mix(4.15, -4.15, u) * mix(0.55, 1, Math.min(1, v * 1.6)) * (v > 0.5 ? 1 : 0.96), mix(-1.3, 2.4, v), -17], 6, 6, (_u, v) => (v < 0.4 ? RED : WHITE), { exact: true });
  for (const side of [-1, 1]) { const l: P3[] = []; for (let i = 0; i <= 16; i++) { const p = at(i / 16 * 0.985, 0); const z = mix(-17, 17.2, i / 16 * 0.985); p[0] = top(z) + 0.05; l.push([side * p[0], sheer(z) - 0.02, z]); } s.tube(l, 0.085, RUBBER, { seg: 5, along: 26 }); }
  // the main deck, and the foredeck inside the bulwarks: a windlass, bollards, the anchor in its pocket
  s.skin((u, v) => { const z = mix(-17, 16.4, v); return [mix(1, -1, u) * (top(z) - 0.05), 2.4 - (z < 6 ? 0.03 : 0), z]; }, 2, 20, DECK, { exact: true });
  s.sides((u, v) => { const z = mix(7, 17, u); return [Math.max(0.02, top(z) - 0.1), mix(2.36, sheer(z), v), z]; }, 10, 1, WHITE, { exact: true });
  s.pad(0, 2.75, 12.2, 1.1, 0.6, 0.7, GREY, { hard: 5, nu: 12, nv: 6 }); s.turned(0.75, 2.75, 12.2, [[0.0, -0.1], [0.24, -0.1], [0.16, 0.1], [0.24, 0.3], [0, 0.3]], "#6d7276", { seg: 10 });
  for (const x of [-1, 1]) for (const [z, w] of [[10.2, 2.5], [-15.6, 3.6]] as const) for (const d of [-0.22, 0.22]) s.turned(x * w, 2.38, z + d, [[0.09, 0], [0.09, 0.3], [0.13, 0.32], [0.13, 0.38], [0, 0.38]], "#2b2d30", { seg: 8 });
  // the saloon: rounded forward, a ribbon of windows all the way round it
  const W = 3.98, F = 8.2, B = FERRY.stern, wall = (y0: number, y1: number, out: number, c: string, o: object = {}) => {
    s.sides((u, v) => { const y = mix(y0, y1, v); return [W + out, y, mix(B, F - (y - 2.4) * 0.3, u)]; }, 14, 1, c, { flip: true, exact: true, ...o });
    s.skin((u, v) => { const y = mix(y0, y1, v), x = mix(1, -1, u); return [x * (W + out), y, F - (y - 2.4) * 0.3 + (1.55 + out) * (1 - Math.abs(x) ** 2.6)]; }, 16, 1, c, { flip: true, exact: true, ...o });
  };
  wall(2.4, 3.25, 0, WHITE, { gloss: 0.3 }); wall(3.25, 4.35, -0.05, GLASS, { gloss: 0.95, night: 0.65 }); wall(4.35, 5.0, 0, WHITE, { gloss: 0.3 });
  for (const side of [-1, 1]) for (let i = 0; i <= 13; i++) { const z = B + 0.1 + i * 1.68; if (z < F - 0.6) k.box(side * (W - 0.005), 3.22, z, 0.05, 1.16, 0.16, WHITE); }
  for (let i = -3; i <= 3; i++) { const x = i * 1.12, z = F - 0.42 + 1.52 * (1 - Math.abs(x / W) ** 2.6); s.tube([[x, 3.2, z + 0.14], [x, 4.4, z - 0.22]], 0.05, WHITE, { seg: 4, ends: false }); }
  k.quad([-W, 2.4, B], [W, 2.4, B], [W, 5, B], [-W, 5, B], WHITE, { both: true }); for (const x of [-2.2, 2.2]) { k.box(x, 2.42, B - 0.04, 1.35, 2.05, 0.06, "#33485a", { gloss: 0.8, night: 0.5 }); k.box(x, 2.42, B - 0.02, 1.6, 2.2, 0.05, BLUE); }
  // the open deck over it, and its edge
  s.skin((u, v) => { const x = mix(1, -1, u), z = mix(B - 0.5, F + 0.75, v) + (v > 0.5 ? (v - 0.5) * 2 * 1.35 * (1 - Math.abs(x) ** 2.6) : 0); return [x * 4.22, FERRY.deck, z]; }, 12, 8, DECK, { exact: true });
  s.sides((u, v) => [4.22 + 0.03 * v, mix(4.92, FERRY.deck + 0.04, v), mix(B - 0.5, F + 0.75, u)], 6, 1, BLUE, { flip: true, exact: true }); s.skin((u, v) => { const x = mix(1, -1, u); return [x * 4.25, mix(4.92, FERRY.deck + 0.04, v), F + 0.75 + 1.35 * (1 - Math.abs(x) ** 2.6)]; }, 14, 1, BLUE, { flip: true, exact: true });
  k.box(0, 4.92, B - 0.52, 8.46, 0.24, 0.05, BLUE);
  // rails: posts, two lines, a wooden top one; along both sides and across the stern, and round the wheelhouse
  const D = FERRY.deck, X = FERRY.side + 0.05, line: P3[] = [[-X, 0, 6.2], [-X, 0, B - 0.1], [-X + 0.35, 0, B - 0.4], [X - 0.35, 0, B - 0.4], [X, 0, B - 0.1], [X, 0, 6.2]];
  for (const [y, r, c] of [[0.36, 0.016, STEEL], [0.7, 0.016, STEEL], [FERRY.rail - 0.03, 0.035, "#8a5a34"]] as const) for (let i = 1; i < line.length; i++) s.tube([[line[i - 1]![0], D + y, line[i - 1]![2]], [line[i]![0], D + y, line[i]![2]]], r, c, { seg: 5 });
  for (const side of [-1, 1]) for (let i = 0; i <= 12; i++) s.tube([[side * X, D, 6.2 - i * 1.69], [side * X, D + FERRY.rail - 0.04, 6.2 - i * 1.69]], 0.024, STEEL, { seg: 5, ends: false }); for (let i = 1; i < 6; i++) s.tube([[-X + 0.35 + i * 1.267, D, B - 0.4], [-X + 0.35 + i * 1.267, D + FERRY.rail - 0.04, B - 0.4]], 0.024, STEEL, { seg: 5, ends: false });
  const buoy = (x: number, y: number, z: number, side: number): void => { s.skin((u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, r = 0.29 + Math.cos(b) * 0.075; return [x + side * Math.sin(b) * 0.06, y + Math.sin(a) * r, z + Math.cos(a) * r * side]; }, 16, 6, u => (Math.floor(u * 8) % 2 ? ORANGE : "#f0efe9"), { flip: true, exact: true }); };
  for (const z of [-11.5, -3, 3.4]) for (const side of [-1, 1]) buoy(side * (X + 0.08), D + 0.62, z, side);
  // benches in rows, an aisle between, slatted; an awning over them on posts
  for (const z of FERRY.rows) for (const side of [-1, 1]) {
    const x = side * 1.95; for (let i = 0; i < 4; i++) k.box(x, D + FERRY.seat - 0.05, z - 0.18 + i * 0.12, 2.5, 0.045, 0.095, i % 2 ? "#a87445" : "#9c6a3e"); for (let i = 0; i < 3; i++) k.box(x, D + 0.6 + i * 0.13, z - 0.3 - i * 0.035, 2.5, 0.1, 0.035, i % 2 ? "#a87445" : "#9c6a3e");
    for (const q of [-1.1, 1.1]) { s.tube([[x + q, D, z + 0.18], [x + q, D + 0.41, z + 0.16], [x + q, D + 0.41, z - 0.22], [x + q, D + 0.95, z - 0.41]], 0.022, "#5d6468", { seg: 5, along: 8 }); s.tube([[x + q, D, z - 0.3], [x + q, D + 0.41, z - 0.2]], 0.022, "#5d6468", { seg: 5 }); }
  }
  s.skin((u, v) => { const x = mix(1, -1, u), z = mix(-9.9, 0.6, v), sag = Math.abs(Math.sin(v * Math.PI * 4)); return [x * 3.7, D + 2.62 - 0.3 * x * x - 0.07 * (1 - sag) + 0.02, z]; }, 8, 20, (u) => (u < 0.13 || u > 0.87 ? BLUE : BUFF), { both: true, exact: true });
  for (let i = 0; i <= 4; i++) { const z = -9.9 + i * 2.625, arc: P3[] = [-1, -0.6, 0, 0.6, 1].map(x => [x * 3.7, D + 2.6 - 0.3 * x * x, z]); s.tube(arc, 0.026, STEEL, { seg: 5, along: 8 }); for (const x of [-3.7, 3.7]) s.tube([[x, D, z], [x, D + 2.3, z]], 0.03, STEEL, { seg: 5, ends: false }); }
  // the wheelhouse: its windows leaning out over the bow, a visor, wings either side
  const H = D + 2.5, w0 = 2.75, house = (y0: number, y1: number, out: number, c: string, o: object = {}) => { const lean = (y: number) => (y - D) * 0.1; s.sides((u, v) => { const y = mix(y0, y1, v); return [w0 + out, y, mix(3.6, 6.7 + lean(y), u)]; }, 2, 1, c, { flip: true, exact: true, ...o }); s.skin((u, v) => { const y = mix(y0, y1, v), x = mix(1, -1, u); return [x * (w0 + out), y, 6.7 + lean(y) + 0.75 * (1 - Math.abs(x) ** 2.4)]; }, 12, 1, c, { flip: true, exact: true, ...o }); };
  house(D, D + 1.05, 0, WHITE); house(D + 1.05, D + 2.05, -0.04, GLASS, { gloss: 0.95, night: 0.3 }); house(D + 2.05, H, 0, WHITE); k.quad([-w0, D, 3.6], [w0, D, 3.6], [w0, H, 3.6], [-w0, H, 3.6], WHITE, { both: true }); k.box(1.3, D, 3.57, 0.85, 2.0, 0.05, "#7d5b3c"); k.box(-1.0, D + 1.05, 3.57, 1.6, 0.85, 0.04, GLASS, { gloss: 0.9, night: 0.3 });
  for (const side of [-1, 1]) for (const z of [4.6, 5.7]) k.box(side * (w0 - 0.005), D + 1.03, z, 0.05, 1.05, 0.12, WHITE); for (const x of [-1.7, -0.6, 0.6, 1.7]) s.tube([[x, D + 1.03, 6.82 + 0.75 * (1 - Math.abs(x / w0) ** 2.4)], [x, D + 2.07, 6.92 + 0.75 * (1 - Math.abs(x / w0) ** 2.4)]], 0.045, WHITE, { seg: 4, ends: false });
  s.pad(0, H + 0.08, 5.45, 6.3, 0.2, 5.1, WHITE, { hard: 8, nu: 28, nv: 6 }); s.pad(0, H - 0.02, 5.45, 6.36, 0.1, 5.16, BLUE, { hard: 8, nu: 28, nv: 4 });
  // the mast: a radar's bar, its lamps, a horn; the funnels; rafts in their canisters
  s.tube([[0, H + 0.1, 4.4], [0, H + 3.2, 3.9]], [0.1, 0.05], WHITE, { seg: 8 }); s.tube([[-1, H + 1.95, 4.08], [1, H + 1.95, 4.08]], 0.035, WHITE, { seg: 6 }); s.pad(0, H + 1.45, 4.75, 0.45, 0.2, 0.45, WHITE, { hard: 4, nu: 12, nv: 6 }); k.box(0, H + 1.56, 4.75, 1.9, 0.12, 0.16, WHITE); s.tube([[0, H + 1.3, 4.2], [0, H + 1.38, 4.75]], 0.05, WHITE, { seg: 5 });
  k.box(0, H + 3.18, 3.9, 0.14, 0.16, 0.14, "#fff6dd", { always: 1 }); k.box(2.95, H - 0.35, 6.4, 0.12, 0.16, 0.22, "#e0402e", { always: 0.8 }); k.box(-2.95, H - 0.35, 6.4, 0.12, 0.16, 0.22, "#2fbf62", { always: 0.8 }); s.turned(0.7, H + 0.32, 6.6, [[0.03, 0], [0.04, 0.3], [0.12, 0.42]], "#c9a33a", { seg: 10, lie: true });
  for (const side of [-1, 1]) { s.pad(side * 2.75, D + 1.15, 2.05, 0.95, 2.3, 1.5, (_u, v) => (v > 0.62 && v < 0.8 ? BLUE : v >= 0.8 ? "#2a2c2e" : WHITE), { hard: 7, nu: 18, nv: 14, tilt: -0.1 }); s.tube([[side * 2.75, D + 2.1, 1.85], [side * 2.75, D + 2.65, 1.72]], 0.13, "#3a3a3a", { seg: 8 }); for (const z of [4.6, 5.9]) { s.turned(side * 3.35, D + 0.42, z - 0.52, [[0, 0], [0.27, 0.03], [0.3, 0.12], [0.3, 0.92], [0.27, 1.01], [0, 1.04]], WHITE, { seg: 12, lie: true }); k.box(side * 3.35, D, z, 0.5, 0.16, 0.6, GREY); } }
  // the flag at the stern
  s.tube([[0, D, B - 0.36], [0, D + 2.4, B - 0.95]], [0.035, 0.022], "#e6e3da", { seg: 6 });
  return [0, D, -12.4];
}

/** The island's name and the boat's own number, painted on both bows and across the stern: laid to the hull, in a picture of its own. */
export function ferryName(n: number): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], N = 8, strip = (f: (u: number) => [P3, P3]): void => { const b = pos.length / 3; for (let i = 0; i <= N; i++) { const [p, q] = f(i / N); pos.push(...p, ...q); uv.push(i / N, 0, i / N, 1); if (i) { const a = b + i * 2; idx.push(a - 2, a, a + 1, a - 2, a + 1, a - 1); } } };
  // (read from beside it, bow to the right of one side and to the left of the other)
  for (const side of [-1, 1]) strip(u => { const z = 8.4 - side * (u - 0.5) * 4.4, k = (z + 17) / 34.2, a = at(k, 1.2), b = at(k, 1.92); return [[side * (a[0] + 0.03), a[1], a[2]], [side * (b[0] + 0.03), b[1], b[2]]]; }); strip(u => [[1.9 - u * 3.8, 1.2, -17.03], [1.9 - u * 3.8, 1.82, -17.03]]);
  const c = document.createElement("canvas"), g = c.getContext("2d")!; c.width = 512; c.height = 84; g.fillStyle = BLUE; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 58px Cairo, 'Noto Sans Arabic', 'Segoe UI', Arial, sans-serif"; g.fillText(`FAILAKA ${n}`, 172, 45, 320); g.fillText(n === 1 ? "فيلكا ١" : "فيلكا ٢", 428, 41, 160);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const q = new THREE.BufferGeometry(); q.setIndex(idx); q.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); q.computeVertexNormals();
  const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })); m.name = "ferry's name"; return m;
}

/** The flag at the stern, flying from its staff: a wave runs out along it, more towards its fly. */
export function ferryFlag(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(1.8, 0.9, 22, 8), at = { value: 0 }; g.translate(0.9, 0.45, 0); g.rotateY(Math.PI / 2); g.computeBoundingSphere(); g.boundingSphere!.radius += 0.6;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }); m.onBeforeCompile = s => {
    s.uniforms.at = at; const wave = "float out1 = uv.x, q = out1 * 5.6 - at * 6.2 + uv.y * 0.9, amp = 0.13 * out1 * (1.3 - 0.3 * out1);";
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float at; varying vec2 vFlag;").replace("#include <beginnormal_vertex>", `${wave} float slope = amp * 5.6 / 1.8 * cos(q); vec3 objectNormal = normalize(vec3(1.0, 0.0, slope));`)
      .replace("#include <begin_vertex>", "vFlag = uv; vec3 transformed = position; transformed.x += amp * sin(q) + 0.05 * out1 * sin(at * 2.3); transformed.y += -0.12 * out1 - 0.03 * out1 * sin(q * 0.5 + 1.0); transformed.z += -0.24 * position.y + 0.05 * out1;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vFlag;").replace("#include <color_fragment>", "vec3 band = vFlag.y > 0.6667 ? vec3(0.0, 0.196, 0.063) : vFlag.y > 0.3333 ? vec3(0.9) : vec3(0.462, 0.019, 0.03); if (vFlag.x < 0.25 * min(1.0, 1.0 - (abs(vFlag.y - 0.5) - 0.16667) * 3.0)) band = vec3(0.009); diffuseColor.rgb = band;");
  }; m.customProgramCacheKey = () => "ferry-flag"; const f = new THREE.Mesh(g, m); f.position.set(0, FERRY.deck + 1.38, FERRY.stern - 0.76); f.name = "ferry's flag"; f.onBeforeRender = () => { at.value = (performance.now() / 1000) % 1000; }; return f;
}

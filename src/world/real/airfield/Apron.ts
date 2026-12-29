import * as THREE from "three";
import { LAYER_TRAFFIC, type Body, type BodyOptions, type Q4, type V3 } from "../../../engine/physics/PhysicsWorld";
import { Kit } from "../../kit/Kit";
import { reach, T_LONG, type Bridge } from "./bridges";
import { TYPES } from "./fleet";
import { standsOf, type Ops } from "./ops";
import { SIZE, TUG, Turnrounds, type Drawn, type Kind } from "./turnround";

/**
 * What's round the planes at their stands, drawn: the jet bridges' tunnels and the ground crew's vehicles (turnround.ts says where each
 * is). Each kind is one instanced mesh in the world's own material; only what's near enough and in sight is sent.
 */
type Solids = { addBoxes(boxes: { size: V3; pos: V3; yaw: number }[], o?: BodyOptions): Body; moveKinematic(b: Body, pos: V3, rot: Q4, dt: number): void; remove(b: Body): void };
export interface ApronOptions { scene: THREE.Object3D; physics: Solids | null; mobile: boolean; heightAt(x: number, z: number): number }

const WHITE = "#f1efe9", STEEL = "#9aa1a5", DARK = "#3c4246", TYRE = "#1d1f22", GLASS = "#22323c", YELLOW = "#e3a51c", BLUE = "#2f5f8f", RED = "#b5342c";
const PANE = { gloss: 0.85 }, SHINE = { gloss: 0.45 };
/** wheels: a pair at each of these places along it */
const wheels = (k: Kit, half: number, at: readonly number[], r = 0.45, wide = 0.3): void => { for (const z of at) for (const s of [-1, 1]) { k.cyl(s * half - wide / 2, r, z, r, wide, TYRE, { axis: "x", seg: 12 }); k.cyl(s * (half + wide * 0.5) - 0.02, r, z, r * 0.5, 0.05, "#b9bec0", { axis: "x", seg: 8 }); } };
/** a lorry's cab, its front at `z`: `w` wide, its floor at 0.6 */
const cab = (k: Kit, z: number, w: number, col: string, h = 1.75, deep = 1.7): void => {
  const x = w / 2, y = 0.55, b = z - deep;
  k.box(0, y, z - deep / 2, w, h * 0.5, deep, col, SHINE); k.box(0, y - 0.18, z + 0.03, w * 0.96, 0.28, 0.12, DARK);
  // (the windows' band, leaning back at the front, the roof on it)
  const lo = y + h * 0.5, hi = y + h;
  k.quad([-x + 0.06, lo, z - 0.02], [x - 0.06, lo, z - 0.02], [x - 0.12, hi, z - 0.32], [-x + 0.12, hi, z - 0.32], GLASS, PANE);
  for (const s of [-1, 1]) k.quad(...(s > 0 ? [[x - 0.03, lo, z - 0.05], [x - 0.03, lo, b], [x - 0.1, hi, b], [x - 0.1, hi, z - 0.34]] : [[-x + 0.03, lo, b], [-x + 0.03, lo, z - 0.05], [-x + 0.1, hi, z - 0.34], [-x + 0.1, hi, b]]) as [[number, number, number], [number, number, number], [number, number, number], [number, number, number]], GLASS, PANE);
  for (const s of [-1, 1]) k.box(s * (x - 0.07), lo, b + 0.06, 0.1, h * 0.5, 0.12, col);
  k.box(0, hi, z - 0.32 - (deep - 0.32) / 2, w - 0.16, 0.1, deep - 0.28, col, SHINE); k.box(0, lo, b + 0.03, w - 0.1, h * 0.5, 0.06, col);
  for (const s of [-1, 1]) k.box(s * (x - 0.3), y + 0.3, z + 0.02, 0.32, 0.18, 0.05, "#fff3d8", { night: 0.9, gloss: 0.9 });
};
const beacon = (k: Kit, x: number, y: number, z: number): void => { k.cyl(x, y, z, 0.09, 0.16, "#f08a1c", { seg: 8, night: 0.8 }); };
/** a chequered or striped edge, so it's seen: short bars of two colours along x */
const stripes = (k: Kit, x0: number, x1: number, y: number, z: number, h = 0.16): void => { const n = Math.max(2, Math.round((x1 - x0) / 0.35)); for (let i = 0; i < n; i++) k.box(x0 + (i + 0.5) * (x1 - x0) / n, y, z, (x1 - x0) / n, h, 0.04, i % 2 ? "#23262a" : YELLOW); };

/** every shape: +z the way it drives, its middle over the ground under it; `lift…` rise by themselves */
const SHAPES: Record<string, (k: Kit) => void> = {
  power: k => {
    k.box(0, 0.45, -0.1, 1.55, 1.25, 2.5, YELLOW, SHINE); k.box(0, 1.7, -0.1, 1.45, 0.08, 2.4, "#c98f12"); wheels(k, 0.7, [-0.75, 0.6], 0.34, 0.2);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box(s * 0.79, 0.75 + i * 0.17, -0.6, 0.03, 0.07, 0.9, DARK);
    k.box(0.79, 0.9, 0.5, 0.03, 0.5, 0.6, "#d7dbdc"); k.box(0.81, 1.15, 0.5, 0.02, 0.15, 0.3, "#8fe0a0", { night: 0.8 });
    k.beam(0, 0.5, 1.1, 0, 0.3, 1.68, 0.09, STEEL); k.cyl(0.45, 1.75, -0.9, 0.07, 0.3, DARK, { seg: 8 }); stripes(k, -0.7, 0.7, 0.5, -1.37);
  },
  catering: k => {
    k.box(0, 0.62, -0.9, 0.95, 0.22, 6.2, DARK); cab(k, 4.05, 2.35, WHITE, 1.7, 1.55); wheels(k, 1.02, [2.95, -2.3], 0.46, 0.3); beacon(k, 0.7, 2.4, 3.2);
    for (const s of [-1, 1]) for (const z of [1.2, -3.6]) k.box(s * 1.05, 0.1, z, 0.22, 0.75, 0.22, STEEL);
    k.box(0, 0.4, -4.02, 2.3, 0.18, 0.08, RED);
  },
  // (its body, from the floor up: raised on the scissors to the plane's door)
  "lift catering": k => {
    k.box(0, 0, -0.95, 2.46, 2.35, 5.9, WHITE, SHINE); k.box(0, 0.75, -0.95, 2.48, 0.42, 5.92, BLUE); k.box(0, 1.2, -0.95, 2.48, 0.09, 5.92, "#2ba3b8");
    k.box(0, 0.02, 2.02, 1.7, 2.15, 0.06, "#c4cacc"); for (const x of [-0.42, 0.42]) k.box(x, 0.9, 2.06, 0.06, 0.4, 0.04, DARK);
    // (the ledge out to the door, railed)
    k.box(0, -0.06, 3.1, 2.3, 0.1, 2.3, STEEL); for (const s of [-1, 1]) { k.box(s * 1.12, 0.95, 3.1, 0.06, 0.06, 2.3, YELLOW); k.box(s * 1.12, 0.5, 3.1, 0.05, 0.05, 2.3, YELLOW); for (const z of [2.1, 3.1, 4.2]) k.box(s * 1.12, 0, z, 0.06, 1, 0.06, YELLOW); } k.box(0, -0.1, 4.28, 2.3, 0.2, 0.14, TYRE);
  },
  // (one metre high: stretched to what's under the box)
  scissors: k => { for (const s of [-1, 1]) for (const z of [-2.2, 0.5]) { k.beam(s * 0.78, 0, z - 1.1, s * 0.78, 1, z + 1.1, 0.14, STEEL); k.beam(s * 0.9, 1, z - 1.1, s * 0.9, 0, z + 1.1, 0.14, "#7f878b"); } },
  loader: k => {
    k.box(0, 0.55, 0, 3.0, 0.5, 8.3, YELLOW, SHINE); wheels(k, 1.25, [-3.2, -2.1, 2.4], 0.42, 0.34);
    // (the rear platform, low, a container coming on; the front one up at the hold's sill)
    k.box(0, 1.05, -2.2, 2.9, 0.16, 3.7, STEEL); for (let i = 0; i < 9; i++) k.cyl(-1.2, 1.25, -3.8 + i * 0.4, 0.06, 2.4, "#cfd4d6", { axis: "x", seg: 6 });
    for (const s of [-1, 1]) { k.beam(s * 1.1, 1.05, 0.3, s * 1.1, 2.6, 3.6, 0.16, STEEL); k.beam(s * 1.25, 2.6, 0.3, s * 1.25, 1.05, 3.6, 0.16, "#7f878b"); }
    k.box(0, 2.6, 2.0, 2.9, 0.18, 4.2, STEEL); for (let i = 0; i < 9; i++) k.cyl(-1.2, 2.83, 0.4 + i * 0.4, 0.06, 2.4, "#cfd4d6", { axis: "x", seg: 6 }); k.box(0, 2.55, 4.18, 2.9, 0.3, 0.12, TYRE);
    for (const z of [0.1, 1.4, 2.7, 3.9]) k.box(1.42, 2.75, z, 0.07, 1.05, 0.07, YELLOW); k.box(1.42, 3.75, 2, 0.07, 0.07, 3.9, YELLOW); k.box(1.42, 3.3, 2, 0.06, 0.06, 3.9, YELLOW);
    // (a container on its way up)
    container(k, 0, 1.33, -2.1); k.box(-1.75, 2.35, 3.3, 0.5, 1.4, 1.1, WHITE); k.box(-1.75, 2.95, 3.87, 0.44, 0.7, 0.04, GLASS, PANE); beacon(k, -1.75, 3.76, 3.3);
  },
  belt: k => {
    k.box(0, 0.4, -0.4, 1.7, 0.55, 5.6, WHITE, SHINE); wheels(k, 0.75, [-2.3, 1.5], 0.4, 0.26); k.box(0.55, 0.95, -0.9, 0.55, 0.45, 0.6, DARK); k.box(0.55, 1.4, -1.15, 0.55, 0.45, 0.1, DARK);
    // (the belt, up at the front to the hold)
    k.beam(-0.35, 0.95, -3.7, -0.35, 2.35, 3.7, 1.0, "#3a4043", { tall: 0.22 }); k.beam(-0.35, 1.08, -3.7, -0.35, 2.48, 3.7, 0.7, "#17191b", { tall: 0.04 });
    for (const s of [-0.88, 0.18]) k.beam(s, 1.14, -3.7, s, 2.54, 3.7, 0.08, YELLOW, { tall: 0.14 }); k.beam(-0.35, 0.8, 1.3, -0.35, 1.9, 2.0, 0.16, STEEL);
    for (const [z, c] of [[-2.2, "#7a3b2e"], [-0.6, "#2f4a75"], [1.2, "#3a3f47"], [2.7, "#4d6a3f"]] as const) k.box(-0.35, 1.18 + (z + 3.7) * 0.189, z, 0.5, 0.32, 0.72, c);
    beacon(k, 0.7, 1.85, -1.15);
  },
  tractor: k => {
    k.box(0, 0.35, 0, 1.35, 0.6, 2.7, YELLOW, SHINE); k.box(0, 0.95, 0.75, 1.25, 0.18, 1.1, YELLOW, SHINE); wheels(k, 0.62, [-0.85, 0.9], 0.36, 0.26); k.box(0, 0.9, -0.45, 1.1, 0.35, 0.55, DARK); k.box(0, 1.2, -0.78, 1.1, 0.5, 0.12, DARK);
    for (const s of [-0.6, 0.6]) for (const z of [-1.1, 0.25]) k.box(s, 0.95, z, 0.06, 1.0, 0.06, DARK); k.box(0, 1.95, -0.42, 1.35, 0.08, 1.6, YELLOW); k.quad([-0.56, 1.05, 0.3], [0.56, 1.05, 0.3], [0.56, 1.92, 0.26], [-0.56, 1.92, 0.26], GLASS, PANE);
    for (const s of [-0.42, 0.42]) k.box(s, 0.62, 1.37, 0.24, 0.16, 0.04, "#fff3d8", { night: 0.9, gloss: 0.9 }); beacon(k, 0, 2.03, -0.9);
  },
  cart: k => {
    k.box(0, 0.42, 0, 1.45, 0.12, 2.6, STEEL); wheels(k, 0.6, [-0.85, 0.85], 0.24, 0.16); for (const z of [-1.26, 1.26]) k.box(0, 0.54, z, 1.45, 1.45, 0.06, "#7d8a92"); k.box(0, 1.98, 0, 1.55, 0.06, 2.7, BLUE);
    for (const s of [-0.7, 0.7]) k.box(s, 0.54, 0, 0.05, 1.45, 0.05, STEEL); k.beam(0, 0.4, 1.3, 0, 0.4, 1.95, 0.08, STEEL);
    const L = ["#3a3f47", "#7a3b2e", "#4d6a3f", "#2f4a75", "#b08a4a", "#5d2f46"]; for (let q = 0; q < 7; q++) k.box((q % 2 - 0.5) * 0.7, 0.54 + Math.floor(q / 4) * 0.42, (Math.floor(q / 2) % 2 - 0.5) * 1.15, 0.6, 0.4, 0.95, L[q % 6]!);
  },
  dolly: k => { k.box(0, 0.38, 0, 2.1, 0.16, 3.1, STEEL); wheels(k, 0.85, [-1, 1], 0.26, 0.2); k.beam(0, 0.4, 1.5, 0, 0.4, 2.2, 0.09, STEEL); container(k, 0, 0.56, 0); },
  fuel: k => {
    k.box(0, 0.6, -0.8, 1.0, 0.24, 7.2, DARK); cab(k, 4.25, 2.4, WHITE, 1.65, 1.5); wheels(k, 1.02, [3.1, -1.9, -3.0], 0.46, 0.3); beacon(k, -0.7, 2.35, 3.4);
    k.cyl(0, 1.62, -4.1, 0.92, 5.9, "#e9ebea", { axis: "z", seg: 18, smooth: true, gloss: 0.35 }); k.cyl(0, 1.62, -1.45, 0.94, 0.5, BLUE, { axis: "z", seg: 18, smooth: true }); k.box(0, 2.5, -1.2, 0.5, 0.06, 4.6, STEEL);
    k.box(0, 0.85, 2.15, 2.3, 1.2, 0.85, "#d7dbdc"); for (const s of [-1, 1]) { k.box(s * 1.17, 1.05, 2.15, 0.03, 0.75, 0.65, DARK); k.cyl(s * 1.17 - 0.03, 1.4, 2.15, 0.26, 0.06, YELLOW, { axis: "x", seg: 12 }); }
    k.box(0, 0.45, -4.4, 2.3, 0.2, 0.08, RED);
  },
  steps: k => {
    k.box(0, 0.5, -0.6, 1.9, 0.3, 7.0, WHITE, SHINE); cab(k, -2.0, 2.1, WHITE, 1.45, 1.4); wheels(k, 0.9, [-3.0, 1.2], 0.42, 0.28);
  },
  // (as high as the sill of its plane's door: made for 5 m)
  "lift steps": k => {
    const n = 19, z0 = -2.9, z1 = 2.3; for (let i = 0; i < n; i++) k.box(0, 0.75 + (i + 0.6) * 4.2 / n, z0 + (i + 0.5) * (z1 - z0) / n, 1.5, 0.05, 0.3, "#b9bfc1");
    for (const s of [-1, 1]) { k.beam(s * 0.82, 0.85, z0, s * 0.82, 5.0, z1, 0.09, BLUE, { tall: 0.3 }); k.beam(s * 0.86, 1.85, z0, s * 0.86, 6.0, z1, 0.06, WHITE); for (let i = 0; i < 6; i++) k.box(s * 0.86, 0.95 + i * 0.83, z0 + i * (z1 - z0) / 5, 0.05, 0.95, 0.05, WHITE); k.box(s * 0.98, 5.95, 3.2, 0.06, 0.06, 1.85, WHITE); for (const z of [2.35, 3.2, 4.1]) k.box(s * 0.98, 5.0, z, 0.06, 1, 0.06, WHITE); k.beam(s * 0.7, 0.7, 1.7, s * 0.7, 4.8, 2.5, 0.14, STEEL); }
    k.box(0, 4.88, 3.2, 2.05, 0.12, 1.9, STEEL); k.box(0, 4.8, 4.18, 2.05, 0.24, 0.12, TYRE);
  },
  tug: k => {
    k.box(0, 0.35, 0, 2.6, 0.85, 6.3, WHITE, SHINE); k.box(0, 1.2, 0.9, 2.5, 0.14, 4.0, "#d9dcdb"); k.box(0, 0.62, 0, 2.63, 0.2, 6.33, BLUE); wheels(k, 1.05, [-1.9, 1.9], 0.55, 0.42);
    k.box(-0.5, 1.2, -1.9, 1.5, 0.35, 1.7, WHITE); k.box(-0.5, 1.55, -1.9, 1.4, 0.7, 1.55, GLASS, PANE); k.box(-0.5, 2.25, -1.9, 1.5, 0.1, 1.7, WHITE); beacon(k, -0.5, 2.35, -1.9); for (const s of [-1.22, 0.22]) for (const z of [-2.7, -1.1]) k.box(s, 1.5, z, 0.08, 0.78, 0.08, WHITE);
    stripes(k, -1.25, 1.25, 0.42, 3.17); stripes(k, -1.25, 1.25, 0.42, -3.17); for (const s of [-0.95, 0.95]) for (const z of [-3.17, 3.17]) k.box(s, 0.75, z, 0.3, 0.16, 0.05, "#fff3d8", { night: 0.9, gloss: 0.9 });
    // (its bar to the nose wheel)
    k.beam(0, 0.62, 3.1, 0, 0.42, TUG - 0.35, 0.13, RED); k.box(0, 0.32, TUG - 0.75, 0.7, 0.14, 0.5, STEEL); wheels(k, 0.4, [6.1], 0.22, 0.12);
  },
  // (flat, two arms round the nose wheel at its back: +z is to the plane)
  lowtug: k => {
    k.box(0, 0.18, -0.75, 2.5, 0.5, 2.7, WHITE, SHINE); k.box(0, 0.68, -0.75, 2.3, 0.07, 2.5, "#d9dcdb"); k.box(0, 0.36, -0.75, 2.53, 0.14, 2.73, BLUE); wheels(k, 0.95, [-1.4], 0.3, 0.24); wheels(k, 1.05, [1.6], 0.24, 0.2);
    for (const s of [-1, 1]) { k.box(s * 0.92, 0.2, 1.35, 0.5, 0.4, 1.7, YELLOW, SHINE); k.box(s * 0.45, 0.12, 2.12, 0.5, 0.1, 0.2, STEEL); } stripes(k, -1.2, 1.2, 0.3, -2.12); beacon(k, -0.9, 0.75, -1.7);
  },
  // ---- a bridge: the drum it turns on and its outer tunnel; the inner one, sliding; the cab; its wheels
  outer: k => { k.cyl(0, -0.4, 0, 2.35, 3.6, WHITE, { seg: 16 }); tunnel(k, 0.6, T_LONG + 0.6, 3.05, 3.15, WHITE); k.box(0, 0.75, (T_LONG + 1.8) / 2 + 0.6, 3.08, 1.15, T_LONG - 2.2, GLASS, { gloss: 0.85, night: 0.55 }); for (let i = 1; i < 5; i++) for (const s of [-1, 1]) k.box(s * 1.55, 0.7, 1.2 + i * 1.35, 0.06, 1.25, 0.12, WHITE); },
  // (from the cab's middle back)
  inner: k => { tunnel(k, -T_LONG, -0.6, 2.7, 2.85, "#dfe2e2"); k.box(0, 0.8, -T_LONG / 2 - 0.4, 2.73, 1.05, T_LONG - 1.8, GLASS, { gloss: 0.85, night: 0.55 }); k.box(1.62, -0.35, -2.7, 0.75, 0.14, 1.7, STEEL); k.box(1.4, 0, -2.7, 0.06, 2.1, 0.9, "#b9bfc1"); },
  cab: k => {
    k.cyl(0, -0.35, 0, 1.85, 3.2, WHITE, { seg: 16 }); k.box(0, -0.3, 1.15, 3.2, 0.2, 1.9, STEEL);
    for (const s of [-1, 1]) { k.box(s * 1.55, -0.1, 1.05, 0.12, 2.75, 1.5, WHITE); k.box(s * 1.58, 0.85, 1.05, 0.1, 1.1, 1.1, GLASS, { gloss: 0.85, night: 0.6 }); }
    // (the hood that folds against the plane, in black pleats)
    for (let i = 0; i < 3; i++) { const z = 1.75 + i * 0.14; for (const s of [-1, 1]) k.box(s * (1.62 - i * 0.06), -0.15, z, 0.2, 2.75, 0.12, i % 2 ? "#33383b" : "#1f2326"); k.box(0, 2.45 - i * 0.04, z, 3.3 - i * 0.12, 0.35, 0.12, i % 2 ? "#33383b" : "#1f2326"); }
    k.box(0, 2.6, 1.0, 3.3, 0.14, 1.6, WHITE); k.box(0, -0.35, 2.1, 3.0, 0.16, 0.16, TYRE); k.box(0, 2.3, 0.6, 1.2, 0.06, 0.4, "#fff3d8", { night: 0.9 });
  },
  legs: k => {
    for (const s of [-1, 1]) { k.box(s * 1.72, 0.7, 0, 0.36, 5.4, 0.36, STEEL); k.box(s * 1.72, 0.7, 0, 0.44, 2.6, 0.44, "#878f93"); k.cyl(s * 1.05 - 0.25, 0.55, 0, 0.55, 0.5, TYRE, { axis: "x", seg: 14 }); k.cyl(s * 1.05 + (s > 0 ? 0.25 : -0.3), 0.55, 0, 0.26, 0.05, "#b9bec0", { axis: "x", seg: 8 }); }
    k.box(0, 0.75, 0, 3.9, 0.36, 0.62, YELLOW, SHINE); stripes(k, -1.9, 1.9, 0.84, 0.33); stripes(k, -1.9, 1.9, 0.84, -0.33);
    // (the steps from its door to the ground, turning once: a spiral)
    for (let i = 0; i < 17; i++) { const a = -Math.PI / 2 + i * 0.37, h = 0.2 + i * 0.235; k.place(3.25, h, 1.2, a, () => { k.box(0, 0, 0.55, 0.34, 0.05, 0.95, STEEL); k.box(0, 0, 1.0, 0.05, 1.0, 0.05, WHITE); }); } k.cyl(3.25, 0, 1.2, 0.09, 4.9, WHITE, { seg: 8 });
  },
  cones: k => { for (let i = 0; i < 5; i++) { const x = i * 0.7 - 1.4; k.cyl(x, 0.04, 0, 0.17, 0.66, "#e2641c", { seg: 10, top: 0.035 }); k.cyl(x, 0.3, 0, 0.115, 0.13, "#f3f1ea", { seg: 10, top: 0.085 }); k.box(x, 0, 0, 0.42, 0.05, 0.42, "#23262a"); } },
};
/** a tunnel from z0 to z1, its floor at 0: `w` wide, `h` high */
function tunnel(k: Kit, z0: number, z1: number, w: number, h: number, col: string): void { const L = z1 - z0, m = (z0 + z1) / 2; k.box(0, -0.3, m, w, h, L, col); for (const z of [z0 + 0.1, z1 - 0.1]) k.box(0, -0.36, z, w + 0.14, h + 0.12, 0.2, STEEL); for (let i = 1; i < 4; i++) k.box(0, h - 0.32, z0 + i * L / 4, w + 0.02, 0.06, 0.12, STEEL); }
/** one of the cans bags and boxes travel in, its cut corner on one side */
function container(k: Kit, x: number, y: number, z: number): void {
  const w = 1.0, h = 1.6, d = 0.75, c = "#c9ced0", P = (q: number, a: number, b: number): [number, number, number] => [x + a, y + b, z + q];
  const ring: [number, number][] = [[-w * 0.62, 0], [w, 0], [w, h], [-w, h], [-w, h * 0.38]];
  for (let i = 0; i < 5; i++) { const a = ring[i]!, b = ring[(i + 1) % 5]!; k.quad(P(-d, a[0], a[1]), P(-d, b[0], b[1]), P(d, b[0], b[1]), P(d, a[0], a[1]), i === 2 ? "#dfe3e4" : c, { ...SHINE, both: true }); }
  for (const s of [-1, 1]) { for (let i = 1; i < 4; i++) { const v = [ring[0]!, ring[i]!, ring[i + 1]!].map(q => P(d * s, q[0], q[1])) as [[number, number, number], [number, number, number], [number, number, number]]; k.tri(v[0], v[1], v[2], c, { ...SHINE, both: true }); } k.box(x + 0.15, y + 0.12, z + s * (d + 0.01), 1.3, 1.3, 0.03, "#8d979c"); k.box(x + 0.15, y + 0.9, z + s * (d + 0.03), 1.3, 0.25, 0.02, BLUE); }
}

/** how far off each is drawn, m (a phone's: six tenths of it) */
const FAR = { bridge: 1500, big: 620, small: 260 }, SMALL = new Set(["power", "cones", "cart", "scissors", "tractor"]), SOLID = 45;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), BALL = new THREE.Sphere();
/** the terminal's floor over the ground round it, as siteAirport.ts has it */
const floors = new Map<unknown, number>();

export class Apron {
  readonly rounds = new Turnrounds();
  private readonly many = new Map<string, THREE.InstancedMesh>();
  private readonly bodies = new Map<number, { b: Body; k: string }[]>();
  /** what's drawn just now: things, and kinds of them */
  readonly stats = { things: 0, kinds: 0 };
  private readonly group = new THREE.Group();
  constructor(private readonly o: ApronOptions) { this.group.name = "apron"; o.scene.add(this.group); }

  /** the shapes made, one a call; true once they all are */
  private left = Object.keys(SHAPES);
  build(compile?: (o: THREE.Object3D) => Promise<unknown>): boolean {
    const n = this.left.pop(); if (!n) return true;
    const g = Kit.geometry(SHAPES[n]!), most = n === "cart" || n === "dolly" ? standsOf().length * 3 : standsOf().length, m = new THREE.InstancedMesh(g, Kit.material(), this.o.mobile ? Math.min(most, 90) : most);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = !this.o.mobile && n !== "cones"; m.receiveShadow = true; m.name = `apron ${n}`; this.group.add(m); this.many.set(n, m);
    if (this.left.length === 0) void compile?.(this.group).catch(() => { /* (as it's drawn, then) */ });
    return false;
  }

  /** Each frame, after the traffic's moved. `seen`: what the camera sees */
  update(dt: number, ops: Ops, eye: THREE.Vector3, seen: THREE.Frustum, bodies: readonly { x: number; z: number }[]): void {
    this.rounds.step(dt, ops, bodies); if (!this.rounds.ready || this.left.length) return; this.group.visible = true;
    for (const m of this.many.values()) m.count = 0;
    this.stats.things = this.stats.kinds = 0;
    const scale = this.o.mobile ? 0.6 : 1, H = this.o.heightAt;
    this.rounds.all.forEach((t, i) => {
      const s = t!.stand, d = Math.hypot(s.x - eye.x, s.z - eye.z), who = bodies.some(q => Math.abs(q.x - s.x) < SOLID && Math.abs(q.z - s.z) < SOLID && Math.hypot(q.x - s.x, q.z - s.z) < SOLID); this.solid(i, who, dt);
      if (d > FAR.bridge * scale) return;
      const g = H(s.x, s.z) + 0.02; BALL.center.set(s.x, g + 4, s.z); BALL.radius = 42; if (!seen.intersectsSphere(BALL)) { if (!t!.away || d > FAR.big) return; }
      if (t!.bridge) this.bridge(t!.bridge, TYPES[t!.type], t!.out, g);
      if (d > FAR.big * scale) return;
      const small = d < FAR.small * scale, sill = TYPES[t!.type].doors[0]![1];
      t!.each(q => this.vehicle(q, H(q.x, q.z) + 0.02, small, sill));
      if (small) this.put("cones", s.x - Math.cos(s.yaw) * 6 + Math.sin(s.yaw) * 7.2, g, s.z + Math.sin(s.yaw) * 6 + Math.cos(s.yaw) * 7.2, s.yaw);
    });
    for (const m of this.many.values()) { m.visible = m.count > 0; if (m.count) { this.stats.kinds++; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } }
  }
  private put(k: string, x: number, y: number, z: number, yaw: number, tall = 1, pitch = 0): void {
    const m = this.many.get(k)!; if (m.count >= m.instanceMatrix.count) return;
    Q.setFromAxisAngle(UP, yaw); if (pitch) Q.multiply(QX.setFromAxisAngle(X, pitch)); S.y = tall; m.setMatrixAt(m.count++, M.compose(P.set(x, y, z), Q, S)); S.y = 1; this.stats.things++;
  }
  private vehicle(q: Drawn, y: number, small: boolean, sill: number): void {
    if (!small && SMALL.has(q.kind)) return;
    this.put(q.kind, q.x, y, q.z, q.yaw);
    if (q.kind === "catering") { const lift = 0.95 + Math.max(0, sill - 0.12 - 0.95) * q.up; this.put("lift catering", q.x, y + lift, q.z, q.yaw); if (small) this.put("scissors", q.x, y + 0.84, q.z, q.yaw, Math.max(0.1, lift - 0.86)); }
    if (q.kind === "steps") this.put("lift steps", q.x, y, q.z, q.yaw, sill / 5);
  }
  private bridge(b: Bridge, t: (typeof TYPES)[keyof typeof TYPES], out: number, g: number): void {
    const r = reach(b, t, out), s = Math.sin(r.yaw), c = Math.cos(r.yaw), y0 = this.floor(b), y1 = g + r.floor, x = b.pivot[0] + s * r.long, z = b.pivot[1] + c * r.long, slope = Math.atan2(y0 - y1, r.long);
    this.put("outer", b.pivot[0], y0, b.pivot[1], r.yaw, 1, slope); this.put("inner", x, y1, z, r.yaw, 1, slope); this.put("cab", x, y1, z, r.cab);
    const lx = x - s * 3.4, lz = z - c * 3.4; this.put("legs", lx, this.o.heightAt(lx, lz) + 0.02, lz, r.yaw);
  }
  /** how high its floor is where it turns: the gangway's, off the terminal's own */
  private floor(b: Bridge): number { let f = floors.get(b.ring); if (f === undefined) floors.set(b.ring, f = Math.max(...b.ring.map(p => this.o.heightAt(p[0], p[1]))) + 0.05); return f + b.floor; }

  /** what's at a stand somebody's near is solid (boxes that go with it), and nothing else is */
  private solid(i: number, by: boolean, dt: number): void {
    const w = this.o.physics, had = this.bodies.get(i); if (!w) return;
    if (!by) { if (had) { for (const q of had) w.remove(q.b); this.bodies.delete(i); } return; }
    const t = this.rounds.all[i]!, now: { k: string; x: number; z: number; yaw: number }[] = []; t.each(q => now.push({ k: q.kind, x: q.x, z: q.z, yaw: q.yaw }));
    if (t.bridge) { const r = reach(t.bridge, TYPES[t.type], t.out); now.push({ k: "legs", x: t.bridge.pivot[0] + Math.sin(r.yaw) * (r.long - 3.4), z: t.bridge.pivot[1] + Math.cos(r.yaw) * (r.long - 3.4), yaw: r.yaw }); }
    if (had && (had.length !== now.length || had.some((q, n) => q.k !== now[n]!.k))) { for (const q of had) w.remove(q.b); this.bodies.delete(i); return; }
    const list = had ?? now.map(q => {
      const boxes = q.k === "legs" ? [{ pos: { x: 0, y: 1.2, z: 0 }, size: { x: 3.9, y: 2.4, z: 1 }, yaw: 0 }, { pos: { x: 3.25, y: 1.2, z: 1.2 }, size: { x: 2, y: 2.4, z: 2 }, yaw: 0 }] : [{ pos: { x: 0, y: HIGH[q.k as Kind] / 2, z: 0 }, size: { x: SIZE[q.k as Kind][1], y: HIGH[q.k as Kind], z: SIZE[q.k as Kind][0] }, yaw: 0 }];
      const b = w.addBoxes(boxes, { motion: "kinematic", layer: LAYER_TRAFFIC, friction: 0.6 }); P.set(q.x, this.o.heightAt(q.x, q.z), q.z); w.moveKinematic(b, P, Q.setFromAxisAngle(UP, q.yaw), 1 / 60); return { b, k: q.k };
    });
    if (!had) this.bodies.set(i, list); else if (dt > 0) now.forEach((q, n) => { P.set(q.x, this.o.heightAt(q.x, q.z), q.z); w.moveKinematic(list[n]!.b, P, Q.setFromAxisAngle(UP, q.yaw), Math.max(dt, 1 / 120)); });
  }
  /** nothing of it there any more (the airport's far behind) */
  hide(): void { if (!this.group.visible) return; this.group.visible = false; for (const i of [...this.bodies.keys()]) this.solid(i, false, 0); }
}
const X = new THREE.Vector3(1, 0, 0), QX = new THREE.Quaternion();
const HIGH: Record<Kind, number> = { power: 1.8, catering: 3.2, loader: 2.8, belt: 1.8, tractor: 2, cart: 2, dolly: 2.1, fuel: 2.6, steps: 2.4, tug: 1.5, lowtug: 0.7 };

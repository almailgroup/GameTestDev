import * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import { T, type Text } from "../services/text";
import { PLAQUES, type Plaque } from "./plaques";

/**
 * Plaques by the landmarks, to stop and read: a low stone with a metal plate, set where you arrive. Up to it,
 * the prompt, and it's there on a card big enough to read on a phone; any way of leaving closes it.
 */
export interface ReadingWorld {
  stage: HTMLElement; scene: THREE.Scene; input: Input; player: Player;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  say: (t: Text) => string;
  /** each landmark's way in; `arrive` is where you're put down going there, and the way it's from that */
  places: readonly { id: string; x: number; z: number }[];
  arrive: (id: string) => { x: number; z: number; heading: number } | null;
  /** its ground and whatever stands on it in the physics: known what there's room for */
  ready: (x: number, z: number) => boolean;
  ground: (x: number, z: number) => number;
  /** room for it there: off the road, nothing stood on it, not in the sea */
  clear: (x: number, y: number, z: number) => boolean;
  solid: (x: number, y: number, z: number, yaw: number, w: number, h: number, d: number) => () => void;
}
interface Stone { p: Plaque; x: number; y: number; z: number; yaw: number; mesh: THREE.Object3D; free: () => void }
/** put up when he's this near, m, and away again */
const NEAR = 70, GONE = 110;
/** a landmark's middle may be this far from the way in to it, m */
const WIDE = 420;
const W = 0.62, H = 0.92, D = 0.3;

/** where one may stand: m on from where you come to it, and to the side (never right in your way) */
const SPOTS: readonly (readonly [number, number])[] = (() => {
  const all: [number, number][] = [[3.5, 1.8], [3.5, -1.8]];
  for (let on = -8; on <= 34; on += 2) for (let side = -14; side <= 14; side += 2) if (Math.hypot(on, side) > 2.5 && (side || on > 8)) all.push([on, side]);
  const far = ([on, side]: readonly [number, number]): number => Math.hypot(on - 3, side * 1.2) + (on < 1 ? 26 : 0);
  return all.sort((a, b) => far(a) - far(b));
})();
/** how many are looked at in one go */
const TRIES = 14;

export class Reading {
  private readonly up = new Map<string, Stone>();
  /** where each is come to from */
  private readonly ways = new Map<string, { x: number; z: number; heading: number }>();
  /** how far down the list of places it's been looked for */
  private readonly tried = new Map<string, number>();
  private readonly card = document.createElement("div");
  private look = 0;
  private open: Stone | null = null;
  private since = 0;
  private made: THREE.Object3D | null = null;

  constructor(private readonly o: ReadingWorld) {
    this.card.className = "read-card"; this.card.hidden = true; this.card.setAttribute("role", "dialog");
    this.card.addEventListener("click", () => this.shut());
    o.stage.append(this.card);
  }
  get reading(): boolean { return !!this.open; }
  get stones(): readonly { x: number; y: number; z: number; yaw: number }[] { return [...this.up.values()]; }

  update(real: number, free: boolean, ctl: Controls): void {
    const { o } = this, { input } = o, p = o.player.character.root.position;
    if (this.open) {
      this.since += real;
      const s = this.open, done = this.since > 0.25 && (input.padTapped("B") || input.padTapped("A") || input.tapped("Space") || input.tapped("KeyZ") || ctl.punch || Math.hypot(ctl.moveX, ctl.moveY) > 0.7);
      ctl.jump = ctl.punch = ctl.crouch = false;
      if (done || !free || Math.hypot(s.x - p.x, s.z - p.z) > 2.6) this.shut(); else ctl.moveX = ctl.moveY = 0;
      return;
    }
    if ((this.look -= real) > 0) return;
    this.look = 0.4;
    for (const at of o.places) {
      const words = PLAQUES[at.id], have = this.up.get(at.id);
      if (!words) continue;
      if (!have) {
        let to = this.ways.get(at.id);
        if (!to && Math.hypot(at.x - p.x, at.z - p.z) < WIDE) { to = o.arrive(at.id) ?? undefined; if (to) this.ways.set(at.id, to); }
        if (to && Math.hypot(to.x - p.x, to.z - p.z) < NEAR && o.ready(to.x, to.z)) this.raise(at.id, to, words);
      } else if (Math.hypot(have.x - p.x, have.z - p.z) > GONE) { have.mesh.removeFromParent(); have.free(); this.up.delete(at.id); }
    }
    let near: Stone | null = null;
    if (free) for (const s of this.up.values()) {
      const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
      if (d < 1.7 && Math.abs(s.y - p.y) < 1.2 && Math.cos(Math.atan2(dx, dz) - o.player.move.heading) > 0.5) near = s;
    }
    const n = near;
    o.prompt("read", n ? { text: T("Read the plaque", "اقرأ اللوحة"), at: () => n, r: 1.9, act: () => this.show(n) } : null);
  }

  private show(s: Stone): void {
    const { o } = this;
    // (the same button puts it away: and isn't a car's door meanwhile)
    o.prompt("read", { text: T("Done", "تم"), at: () => s, r: 2.7, act: () => this.shut() });
    this.open = s; this.since = 0;
    this.card.replaceChildren();
    const add = (tag: string, text: string, cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; this.card.append(e); };
    add("h2", o.say(s.p.name));
    s.p.lines.forEach((l, i) => add("p", o.say(l), i ? "" : "when"));
    this.card.setAttribute("aria-label", o.say(s.p.name));
    this.card.dir = "auto"; this.card.hidden = false;
  }
  private shut(): void { this.open = null; this.card.hidden = true; this.o.prompt("read", null); this.look = 0.4; }

  /**
   * By the way in, a little to one side of it: nearest first, and the landmark's side of the road before
   * the other; on the first bit of ground with room. (A few places at a time: it's looked for again and
   * again till there is one.)
   */
  private raise(id: string, at: { x: number; z: number; heading: number }, p: Plaque): void {
    const { o } = this, s = Math.sin(at.heading), c = Math.cos(at.heading), from = this.tried.get(id) ?? 0;
    this.tried.set(id, from + TRIES >= SPOTS.length ? 0 : from + TRIES);
    for (const [on, side] of SPOTS.slice(from, from + TRIES)) {
      const x = at.x + s * on + c * side, z = at.z + c * on - s * side, y = o.ground(x, z);
      if (Math.abs(o.ground(x + 0.4, z) - y) > 0.08 || Math.abs(o.ground(x, z + 0.4) - y) > 0.08 || !o.clear(x, y, z)) continue;
      // (its face to whoever's come: the landmark behind it; and room to stand and read it)
      const yaw = at.heading + Math.PI, rx = x + Math.sin(yaw), rz = z + Math.cos(yaw), ry = o.ground(rx, rz);
      if (Math.abs(ry - y) > 0.12 || !o.clear(rx, ry, rz)) continue;
      const mesh = this.shape().clone();
      mesh.position.set(x, y, z); mesh.rotation.y = yaw;
      o.scene.add(mesh);
      this.up.set(id, { p, x, y, z, yaw, mesh, free: o.solid(x, y, z, yaw, W, H, D) });
      this.tried.delete(id);
      return;
    }
  }

  private shape(): THREE.Object3D {
    if (this.made) return this.made;
    const g = new THREE.Group(), stone = new THREE.MeshStandardMaterial({ color: "#b9a98c", roughness: 0.9 }), plate = new THREE.MeshStandardMaterial({ color: "#6f5a37", roughness: 0.42, metalness: 0.75 }), ink = new THREE.MeshStandardMaterial({ color: "#d9c48e", roughness: 0.45, metalness: 0.6 });
    // (a sloped top: cut back towards the reader)
    const side = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(D / 2, H - 0.17), new THREE.Vector2(-D / 2, H)]);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(side, { depth: W, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }).translate(0, 0, -W / 2).rotateY(-Math.PI / 2), stone);
    const top = new THREE.Group(), slope = Math.atan2(0.17, D);
    top.position.set(0, H - 0.085 + 0.012, 0); top.rotation.x = slope;
    const face = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, 0.012, Math.hypot(D, 0.17) - 0.05), plate);
    top.add(face);
    // (raised lettering: a title and lines of text, as they look from stood over it)
    [[0.3, 0.02, -0.095], [0.42, 0.009, -0.045], [0.44, 0.009, -0.015], [0.4, 0.009, 0.015], [0.43, 0.009, 0.045], [0.26, 0.009, 0.075]].forEach(([w, d, z]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.004, d), ink); m.position.set(0, 0.008, z!); top.add(m); });
    g.add(body, top);
    g.traverse(m => { m.castShadow = m.receiveShadow = true; });
    return (this.made = g);
  }
}

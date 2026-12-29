import * as THREE from "three";
import type { Controls } from "../../engine/core/Input";
import type { Body, PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import type { Player } from "../../engine/player/Player";
import { num, obj, type ServiceSave } from "../services/save";
import { join, kd, T, type Text } from "../services/text";

/**
 * Things lying about outside the shops that can be picked up, carried in both hands, put down or thrown, and
 * put in the back of your car: a cardboard box, a crate, a pack of water, a tyre. The water's the shop's: it's
 * paid for at the till, or he's walked off with it.
 */
export type ThingKind = "box" | "crate" | "water" | "tyre" | "basket" | "bags" | "wood";
interface Kind { name: Text; w: number; h: number; d: number; kg: number; fils: number }
export const THINGS: Readonly<Record<ThingKind, Kind>> = {
  box: { name: T("the box", "الكرتون"), w: 0.42, h: 0.3, d: 0.32, kg: 4, fils: 0 },
  crate: { name: T("the crate", "الصندوق"), w: 0.48, h: 0.27, d: 0.32, kg: 5, fils: 0 },
  water: { name: T("the water", "كرتون الماي"), w: 0.38, h: 0.23, d: 0.25, kg: 11, fils: 900 },
  tyre: { name: T("the tyre", "التاير"), w: 0.6, h: 0.19, d: 0.6, kg: 12, fils: 0 },
  basket: { name: T("the basket", "السلة"), w: 0.44, h: 0.24, d: 0.3, kg: 4, fils: 0 },
  bags: { name: T("the shopping", "الأغراض"), w: 0.42, h: 0.34, d: 0.26, kg: 6, fils: 0 },
  wood: { name: T("the wood", "الحطب"), w: 0.52, h: 0.2, d: 0.26, kg: 6, fils: 0 },
};
/** what's on a co-op's shelves: each shelf's its own */
export const GOODS: readonly { name: Text; fils: number; color: string }[] = [
  { name: T("milk", "حليب"), fils: 450, color: "#e9eef2" }, { name: T("bread", "خبز"), fils: 250, color: "#c99a5e" }, { name: T("dates", "تمر"), fils: 1500, color: "#5b3420" },
  { name: T("rice", "عيش"), fils: 2750, color: "#d8cfb4" }, { name: T("laban", "لبن"), fils: 350, color: "#dfe8ea" }, { name: T("eggs", "بيض"), fils: 1250, color: "#b98f63" },
  { name: T("coffee", "قهوة"), fils: 2250, color: "#6b4a2c" }, { name: T("tomatoes", "طماط"), fils: 600, color: "#b8352a" }, { name: T("cheese", "جبن"), fils: 950, color: "#e6c65a" }, { name: T("juice", "عصير"), fils: 500, color: "#d9822b" },
];
/** the most a basket holds */
const FULL = 8;
export const KIND_LIST = Object.keys(THINGS) as ThingKind[];
/** over this it's a load: no running or jumping with it, and a slower walk */
const HEAVY = 10;
/** the most of them about at once, and in the back of a car */
const MOST = 10, BOOT = 6;
/** s: down to it (or down with it), and up again */
const DOWN = 0.55, UP = 0.6;

export interface ThingsWorld {
  scene: THREE.Scene;
  world: PhysicsWorld;
  player: Player;
  save: ServiceSave;
  toast: (t: string) => void;
  say: (t: Text) => string;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  /** the shops' doors near by */
  doors: (x: number, z: number, r: number) => { id: string; x: number; y: number; z: number; nx: number; nz: number; width: number; kind: string; shop: string | null }[];
  /** shelves he's stood at indoors */
  shelf: (x: number, z: number) => { x: number; z: number; shop: string | null } | null;
  pay: (what: Text, fils: number) => Text | null;
  /** he's gone off with something that isn't his */
  theft: () => void;
  /** his own car, if it's stood somewhere */
  car: () => { id: number; x: number; y: number; z: number; yaw: number; speed: number; length: number; driven: boolean } | null;
  /** the shopping's paid for: a bite of it for his pocket */
  bite: () => void;
  /** his pockets filled with what a pack of water has; false: they're full */
  fill: () => boolean;
}
export interface ThingsNow { free: boolean; building: string | null; till: { x: number; z: number; shop: string | null } | null }

interface Thing { kind: ThingKind; mesh: THREE.Object3D; body: Body | null; key: string; owed: boolean; /** what's in the basket, fils */ sum?: number; goods?: number; from: THREE.Vector3; y0: number }

const HL = new THREE.Vector3(), HR = new THREE.Vector3(), V = new THREE.Vector3();
const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** what a door has beside it, or nothing: always the same */
export function besideDoor(id: string, kind: string, shop: string | null): ThingKind | null {
  const h = hash(id), k = h % 100;
  if (kind === "workshop" || kind === "garage" || shop === "garage" || shop === "tyres") return k < 60 ? "tyre" : null;
  if (!shop) return null;
  if (shop === "baqala" || shop === "coop") return k < 45 ? "water" : k < 75 ? "crate" : null;
  if (shop === "restaurant" || shop === "bakery" || shop === "cafe") return k < 22 ? "crate" : null;
  return k < 16 ? "box" : null;
}

export class Things {
  readonly all: Thing[] = [];
  private held: Thing | null = null;
  private fresh = false;
  private in = 0;
  private readonly gap = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  /** getting hold of it, or putting it down: how far on, s */
  private move: { how: "up" | "down"; t: number; what: Thing } | null = null;
  private lookIn = 0;
  private readonly taken = new Set<string>();
  private readonly boot: Partial<Record<ThingKind, number>>;
  private readonly look = new Map<ThingKind, THREE.Object3D>();

  constructor(private readonly o: ThingsWorld) {
    this.boot = o.save.part<Partial<Record<ThingKind, number>>>({ name: "boot", fresh: () => ({}), mend: raw => { const b = obj(raw), out: Partial<Record<ThingKind, number>> = {}; for (const k of KIND_LIST) { const n = Math.floor(num(b[k], 0, 0, BOOT)); if (n) out[k] = n; } return out; } });
  }

  get carrying(): ThingKind | null { return this.held?.kind ?? null; }
  /** he's something in his hands that isn't paid for */
  get owing(): boolean { return !!this.held?.owed; }
  get busy(): boolean { return !!this.held || !!this.move || this.also(); }
  /** his hands are full of something that isn't these (the fishing rod) */ also: () => boolean = () => false;
  get inBoot(): number { let n = 0; for (const k of KIND_LIST) n += this.boot[k] ?? 0; return n; }

  /** Something of theirs put in his arms (a camp's firewood); false: they're full, or he's busy. */
  give(kind: ThingKind): boolean { if (this.busy || this.o.player.manners.busy || this.o.player.phoneOut) return false; this.handed(kind); return true; }
  /** What he's carrying is used up (the wood, on the fire). */
  use(): void { const t = this.held; if (!t || this.move) return; this.held = null; this.gone(t); this.o.player.manners.drop(); }

  /** What he can't do with his arms full is taken out of what's asked. */
  hold(ctl: Controls, back: boolean): void {
    if (this.move) { ctl.moveX = ctl.moveY = 0; ctl.jump = ctl.punch = ctl.crouch = false; ctl.aim = 0; return; }
    if (!this.held) return;
    if (ctl.punch) this.toss(); else if (back) this.putDown();
    ctl.punch = ctl.crouch = ctl.dash = false; ctl.aim = 0;
    if (THINGS[this.held?.kind ?? "box"].kg > HEAVY) { ctl.sprint = ctl.jump = false; ctl.moveX *= 0.65; ctl.moveY *= 0.65; }
  }

  update(dt: number, real: number, n: ThingsNow): void {
    const { player, world } = this.o, p = player.character.root.position, m = player.manners;
    if (this.move && dt > 0) this.reach(dt);
    // knocked down, or in the water, or at the wheel: it's dropped where he was
    if (this.held && !this.move && !n.free) this.drop(0);
    if (this.held) { if (m.doing === "carry") m.keepOn(1); else if (!m.busy) m.start("carry", 2); }
    for (const t of this.all) if (t.body) { world.read(t.body, t.mesh.position, t.mesh.quaternion); if (t.mesh.position.y < t.y0 - 4) { this.gone(t); break; } }
    if ((this.lookIn -= real) > 0) return;
    this.lookIn = 0.3;
    this.about(p);
    this.offer(n, p);
    const h = this.held;
    // (an empty basket stays in the shop)
    if (h?.kind === "basket" && !h.owed && n.building === null) { this.held = null; this.gone(h); this.o.player.manners.drop(); }
    if (h?.owed && n.building === null && Math.hypot(p.x - h.from.x, p.z - h.from.z) > 10) { h.owed = false; this.o.toast("Hey! That isn't paid for!"); this.o.theft(); }
  }

  /** After he's drawn: it's between his hands. */
  draw(dt = 1 / 60): void {
    const t = this.held;
    if (!t) return;
    if (this.fresh) { this.gap.copy(t.mesh.position); this.turn.copy(t.mesh.quaternion); }
    const c = this.o.player.character;
    c.bone("hand_l")!.getWorldPosition(HL); c.bone("hand_r")!.getWorldPosition(HR);
    const yaw = c.root.rotation.y, k = THINGS[t.kind];
    t.mesh.position.copy(HL).add(HR).multiplyScalar(0.5).add(V.set(Math.sin(yaw) * 0.07, -0.03, Math.cos(yaw) * 0.07));
    t.mesh.rotation.set(0, yaw, 0);
    // (never through the ground as it's taken up)
    t.mesh.position.y = Math.max(t.mesh.position.y, c.root.position.y + k.h / 2 + 0.01);
    // (just taken hold of: it comes in to his hands from how it lay)
    if (this.fresh) { this.fresh = false; this.gap.sub(t.mesh.position); this.in = 1; }
    if (this.in > 0) { const u = smooth(this.in); t.mesh.position.addScaledVector(this.gap, u); t.mesh.quaternion.slerp(this.turn, u); this.in -= dt / 0.35; }
  }

  // ---- in hand -----------------------------------------------------------------------------------------------------------------

  /** Down to it and up with it. */
  /** Straight into his hands, from a shelf or a car. */
  private handed(kind: ThingKind): Thing {
    const { player } = this.o, p = player.character.root.position, t = this.put(kind, p.x, p.y + 0.9, p.z, 0), k = THINGS[kind];
    t.owed = false; this.unbody(t); this.held = t;
    player.cupLeft = 0; player.manners.pack = { w: k.w / 2, d: k.d / 2, low: 0 }; player.manners.start("carry", 2);
    return t;
  }
  private pick(t: Thing): void {
    const { player } = this.o;
    if (this.busy || player.manners.busy || player.phoneOut) return;
    player.cupLeft = 0;
    const k = THINGS[t.kind];
    player.manners.pack = { w: k.w / 2, d: k.d / 2, low: 0 };
    player.manners.start("carry", 3);
    this.move = { how: "up", t: 0, what: t };
    if (!player.crouched) player.toggleCrouch();
  }
  putDown(): void {
    if (!this.held || this.move) return;
    this.move = { how: "down", t: 0, what: this.held };
    if (!this.o.player.crouched) this.o.player.toggleCrouch();
  }
  private reach(dt: number): void {
    const v = this.move!, { player } = this.o, m = player.manners, was = v.t;
    v.t += dt;
    if (v.how === "up" || v.t < DOWN) m.keepOn(1);
    // (from wherever it lies, brought in between his hands)
    m.pack.low = v.t < DOWN ? smooth(v.t / DOWN) : 1 - smooth((v.t - DOWN) / UP);
    if (was < DOWN && v.t >= DOWN) {
      if (player.crouched) player.toggleCrouch();
      if (v.how === "up") { this.unbody(v.what); this.held = v.what; this.fresh = true; } else { this.drop(0); m.drop(); }
    }
    if (v.t >= DOWN + UP) { this.move = null; m.pack.low = 0; }
  }

  /** Thrown, the way he faces: the lighter, the further. */
  private toss(): void { const t = this.held; if (!t) return; const v = Math.min(5.5, 26 / THINGS[t.kind].kg); this.drop(v); this.o.player.manners.start("push", 0.45); }

  private drop(speed: number): void {
    const t = this.held;
    if (!t) return;
    this.in = 0; this.fresh = false; this.draw();
    const h = this.o.player.character.root.rotation.y, v = this.o.player.move;
    this.held = null;
    // (clear of his own legs)
    if (!speed) {
      const at = this.o.player.character.root.position, clear = THINGS[t.kind].d / 2 + 0.36, on = (t.mesh.position.x - at.x) * Math.sin(h) + (t.mesh.position.z - at.z) * Math.cos(h);
      if (on < clear) t.mesh.position.add(V.set(Math.sin(h) * (clear - on), 0, Math.cos(h) * (clear - on)));
    }
    t.y0 = this.o.player.character.root.position.y;
    this.solid(t);
    this.o.world.setVelocity(t.body!, { x: v.vx + Math.sin(h) * speed, y: speed * 0.45, z: v.vz + Math.cos(h) * speed }, speed ? { x: Math.cos(h) * speed * 0.6, y: 0, z: -Math.sin(h) * speed * 0.6 } : undefined);
    if (!speed && !this.move) this.o.player.manners.drop();
  }

  // ---- lying about -------------------------------------------------------------------------------------------------------------

  private about(p: THREE.Vector3): void {
    for (const t of [...this.all]) if (t !== this.held && this.move?.what !== t && t.mesh.position.distanceTo(p) > 60) this.gone(t);
    if (this.all.length >= MOST) return;
    for (const d of this.o.doors(p.x, p.z, 30)) {
      const kind = this.taken.has(d.id) ? null : besideDoor(d.id, d.kind, d.shop);
      if (!kind || this.all.some(t => t.key === d.id)) continue;
      const side = hash(d.id) & 128 ? 1 : -1, k = THINGS[kind], off = d.width / 2 + 0.35 + k.w / 2, out = 0.12 + k.d / 2;
      this.put(kind, d.x + d.nx * out - d.nz * off * side, d.y + k.h / 2 + 0.05, d.z + d.nz * out + d.nx * off * side, Math.atan2(d.nx, d.nz), d.id);
      if (this.all.length >= MOST) break;
    }
  }

  put(kind: ThingKind, x: number, y: number, z: number, yaw: number, key = ""): Thing {
    const mesh = this.shape(kind).clone();
    mesh.position.set(x, y, z); mesh.rotation.y = yaw;
    this.o.scene.add(mesh);
    const t: Thing = { kind, mesh, body: null, key, owed: THINGS[kind].fils > 0, from: new THREE.Vector3(x, y, z), y0: y };
    this.all.push(t);
    this.solid(t);
    return t;
  }
  private solid(t: Thing): void {
    const k = THINGS[t.kind], q = t.mesh.quaternion;
    this.unbody(t);
    t.body = this.o.world.addBox({ x: k.w, y: k.h, z: k.d }, t.mesh.position, { motion: "dynamic", mass: k.kg, friction: 0.7, restitution: t.kind === "tyre" ? 0.35 : 0.05, rotation: { x: q.x, y: q.y, z: q.z, w: q.w } });
  }
  private unbody(t: Thing): void { if (t.body) { this.o.world.remove(t.body); t.body = null; } }
  /** every one of them out of the world */
  clear(): void { this.held = null; this.move = null; for (const t of [...this.all]) this.gone(t); }
  private gone(t: Thing): void { this.unbody(t); t.mesh.removeFromParent(); const i = this.all.indexOf(t); if (i >= 0) this.all.splice(i, 1); }

  private offer(n: ThingsNow, p: THREE.Vector3): void {
    const { prompt, player } = this.o, off = (...keys: string[]) => { for (const k of keys) prompt(k, null); };
    if (!n.free || this.move) { off("thing", "boot", "pay"); return; }
    const h = this.held, car = this.o.car(), rear = car && !car.driven && Math.abs(car.speed) < 0.3 ? { x: car.x - Math.sin(car.yaw) * (car.length / 2 + 0.45), z: car.z - Math.cos(car.yaw) * (car.length / 2 + 0.45) } : null;
    const behind = rear && n.building === null && Math.abs(car!.y - p.y) < 1.8 && Math.hypot(rear.x - p.x, rear.z - p.z) < 1.3 ? rear : null;
    if (h) {
      const k = THINGS[h.kind];
      const fils = h.sum || k.fils;
      if (h.owed && n.till) prompt("pay", { text: join(T("Pay: ", "ادفع: "), kd(fils)), at: () => n.till!, r: 2, act: () => {
        const no = this.o.pay(h.sum ? T("Groceries", "أغراض") : k.name, fils);
        if (no) { this.o.toast(this.o.say(no)); return; }
        h.owed = false; this.o.toast("Paid"); off("pay");
        if (h.kind === "basket") { this.held = null; this.gone(h); this.handed("bags"); this.o.bite(); }
      } });
      else off("pay");
      if (behind && this.inBoot < BOOT && h.kind !== "basket") prompt("boot", { text: T("Put it in the back", "حطه بالدبة"), at: () => behind, r: 1.6, act: () => { if (h.owed) { h.owed = false; this.o.theft(); } this.boot[h.kind] = (this.boot[h.kind] ?? 0) + 1; this.held = null; this.gone(h); if (h.key) this.taken.add(h.key); player.manners.drop(); this.o.save.touch(); off("boot", "thing"); } });
      else off("boot");
      const shelf = h.kind === "basket" && n.building && !(h.owed && n.till) ? this.o.shelf(p.x, p.z) : null;
      if (shelf && sells(shelf.shop) && h.goods! < FULL) {
        const g = GOODS[hash(`${Math.round(shelf.x * 4)}_${Math.round(shelf.z * 4)}`) % GOODS.length]!;
        prompt("thing", { text: join(T("Add ", "حط "), g.name, T(", ", "، "), kd(g.fils)), at: () => shelf, r: 1.6, act: () => {
          h.goods!++; h.sum! += g.fils; h.owed = true; h.from.copy(p);
          const y = -0.05, i = h.goods! - 1, m = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.17, 0.1), new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.7 }));
          m.position.set((i % 4 - 1.5) * 0.095, y + 0.04 + (i * 7 % 3) * 0.012, (Math.floor(i / 4) - 0.5) * 0.125); m.castShadow = true; h.mesh.add(m);
        } });
      } else if (h.owed && n.till || behind && this.inBoot < BOOT && h.kind !== "basket") off("thing");
      else prompt("thing", { text: join(T("Put down ", "نزّل "), k.name), at: () => ({ x: p.x + 0.4, z: p.z }), r: 1, act: () => this.putDown() });
      return;
    }
    off("pay");
    // out of the back of the car
    const got = behind ? KIND_LIST.find(k => (this.boot[k] ?? 0) > 0) : undefined;
    if (behind && got) {
      prompt("boot", { text: got === "water" ? T("Take some water", "خذ ماي") : join(T("Take out ", "طلّع "), THINGS[got].name), at: () => behind, r: 1.6, act: () => {
        if (got !== "water" || !this.o.fill()) this.handed(got);
        const left = this.boot[got]! - 1; if (left) this.boot[got] = left; else delete this.boot[got];
        this.o.save.touch(); off("boot");
      } });
    } else off("boot");
    // the nearest one at his feet; or a pack of water off the co-op's shelves
    let best: Thing | null = null, least = 1.15;
    for (const t of this.all) { const q = t.mesh.position, d = Math.hypot(q.x - p.x, q.z - p.z); if (d < least && Math.abs(q.y - p.y) < 1) { least = d; best = t; } }
    const t = best;
    if (t) { const k = THINGS[t.kind]; prompt("thing", { text: t.owed ? join(T("Pick up ", "شيل "), k.name, T(", ", "، "), kd(k.fils)) : join(T("Pick up ", "شيل "), k.name), at: () => t.mesh.position, r: 1.4, act: () => { off("thing"); this.pick(t); } }); return; }
    const shelf = n.building ? this.o.shelf(p.x, p.z) : null;
    if (shelf && sells(shelf.shop)) prompt("thing", { text: T("Take a basket", "خذ سلة"), at: () => shelf, r: 1.6, act: () => { off("thing"); if (!player.phoneOut && !player.manners.busy) { const t = this.handed("basket"); t.sum = t.goods = 0; } } });
    else off("thing");
  }

  // ---- what they look like ------------------------------------------------------------------------------------------------------

  private shape(kind: ThingKind): THREE.Object3D {
    const have = this.look.get(kind);
    if (have) return have;
    const g = new THREE.Group(), k = THINGS[kind], std = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    if (kind === "box") {
      add(new THREE.BoxGeometry(k.w, k.h, k.d), std("#b08a5b"));
      // (its flaps' seam and the tape along it; a label)
      add(new THREE.BoxGeometry(k.w + 0.002, 0.002, 0.05), std("#c9b07c", { roughness: 0.3 }), 0, k.h / 2 + 0.001, 0);
      for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.002, 0.07, 0.05), std("#c9b07c", { roughness: 0.3 }), s * (k.w / 2 + 0.001), k.h / 2 - 0.035, 0);
      add(new THREE.BoxGeometry(0.12, 0.08, 0.002), std("#eee9dc"), 0.09, 0.02, k.d / 2 + 0.001);
    } else if (kind === "wood") {
      // (six split logs, two and three and one)
      const bark = std("#5b4430", { roughness: 1 }), cut = std("#b98f5f", { roughness: 0.95 });
      [[-0.085, -0.062, 0.2], [0, -0.066, 1.4], [0.085, -0.06, 2.6], [-0.044, 0.004, 0.9], [0.046, 0.002, 2], [0.004, 0.066, 0.4]].forEach(([z, y, a], i) => {
        const L = k.w * (0.88 + 0.12 * ((i * 0.37) % 1)), geo = new THREE.CylinderGeometry(0.046, 0.05, L, 5, 1).rotateX(a!).rotateZ(Math.PI / 2); add(geo, bark, ((i % 3) - 1) * 0.012, y!, z!);
        for (const e of [-1, 1]) add(new THREE.CircleGeometry(0.044, 5).rotateY(e * Math.PI / 2), cut, ((i % 3) - 1) * 0.012 + e * (L / 2 + 0.001), y!, z!);
      });
    } else if (kind === "crate") {
      const m = std("#2f6aa3", { roughness: 0.55 }), t = 0.014;
      add(new THREE.BoxGeometry(k.w, t, k.d), m, 0, -k.h / 2 + t / 2, 0);
      // (slatted sides, a hand hole in each end)
      for (const y of [-0.085, 0, 0.1]) { for (const s of [-1, 1]) add(new THREE.BoxGeometry(k.w, 0.055, t), m, 0, y, s * (k.d / 2 - t / 2)); for (const s of [-1, 1]) if (y < 0.1) add(new THREE.BoxGeometry(t, 0.055, k.d), m, s * (k.w / 2 - t / 2), y, 0); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.035, k.h, 0.035), m, sx * (k.w / 2 - 0.0175), 0, sz * (k.d / 2 - 0.0175));
      for (const s of [-1, 1]) add(new THREE.BoxGeometry(t * 1.4, 0.03, k.d), m, s * (k.w / 2 - t / 2), k.h / 2 - 0.015, 0);
    } else if (kind === "basket") {
      const m = std("#b3262b", { roughness: 0.5 }), t = 0.01, y0 = -k.h / 2;
      add(new THREE.BoxGeometry(k.w - 0.05, t, k.d - 0.05), m, 0, y0 + t / 2, 0);
      // (ribbed sides, a thick rim, its two handles folded down over it)
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) { add(new THREE.BoxGeometry(k.w - 0.03, 0.016, t), m, 0, y0 + 0.03 + i * 0.036, s * (k.d / 2 - 0.016)); add(new THREE.BoxGeometry(t, 0.016, k.d - 0.03), m, s * (k.w / 2 - 0.016), y0 + 0.03 + i * 0.036, 0); }
        for (let i = 0; i < 9; i++) add(new THREE.BoxGeometry(0.012, 0.19, t), m, (i - 4) * 0.048, y0 + 0.1, s * (k.d / 2 - 0.014));
        for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(t, 0.19, 0.012), m, s * (k.w / 2 - 0.014), y0 + 0.1, (i - 2.5) * 0.048);
        add(new THREE.BoxGeometry(k.w, 0.022, 0.022), m, 0, y0 + 0.2, s * (k.d / 2 - 0.011)); add(new THREE.BoxGeometry(0.022, 0.022, k.d), m, s * (k.w / 2 - 0.011), y0 + 0.2, 0);
        const hoop = add(new THREE.TorusGeometry(0.15, 0.006, 6, 20, Math.PI), std("#2a2c2e", { roughness: 0.4 }), 0, y0 + 0.205, s * 0.1); hoop.rotation.x = s * 1.35;
      }
    } else if (kind === "bags") {
      // (two of them, held together: the paper's creases, what sticks out at the top)
      for (const s of [-1, 1]) {
        const geo = new THREE.BoxGeometry(0.2, 0.28, 0.24, 4, 5, 4), at = geo.attributes.position!;
        for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i), n = Math.sin(x * 61 + y * 37 + s * 2) * Math.cos(z * 53 - y * 29), up = (y + 0.14) / 0.28; at.setXYZ(i, x * (1 - 0.1 * up) + n * 0.006, y + n * 0.004, z * (1 - 0.14 * up) + n * 0.006); }
        geo.computeVertexNormals();
        add(geo, std(s < 0 ? "#e8e4d8" : "#f1efe9", { roughness: 0.9 }), s * 0.105, -0.03, 0);
        add(new THREE.CapsuleGeometry(0.028, 0.16, 4, 10), std("#c99a5e"), s * 0.12, 0.12, 0.03).rotation.z = s * 0.3;
        add(new THREE.BoxGeometry(0.06, 0.12, 0.06), std(s < 0 ? "#dfe8ea" : "#d9822b", { roughness: 0.5 }), s * 0.08, 0.1, -0.05);
      }
    } else if (kind === "water") {
      const clear = std("#cfe4ef", { roughness: 0.15, transparent: true, opacity: 0.62 }), label = std("#3f86b8", { roughness: 0.5 }), cap = std("#2d6fa8", { roughness: 0.5 });
      const nx = 4, nz = 3, r = 0.036, n = nx * nz, one = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
        const im = new THREE.InstancedMesh(geo, mat, n), at = new THREE.Matrix4(); let i = 0;
        for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) im.setMatrixAt(i++, at.makeTranslation((a - (nx - 1) / 2) * (k.w / nx), y, (b - (nz - 1) / 2) * (k.d / nz)));
        im.castShadow = true; g.add(im);
      };
      one(new THREE.CylinderGeometry(r, r, 0.17, 10), clear, -0.03); one(new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.06, 10, 1, true), label, -0.03);
      one(new THREE.ConeGeometry(r, 0.04, 10), clear, 0.075); one(new THREE.CylinderGeometry(0.013, 0.013, 0.018, 8), cap, 0.1);
      // (the film round them)
      add(new THREE.BoxGeometry(k.w, 0.17, k.d), std("#dfeef6", { roughness: 0.1, transparent: true, opacity: 0.2, depthWrite: false }), 0, -0.03, 0).castShadow = false;
    } else {
      const r = k.w / 2, w = k.h / 2, prof: [number, number][] = [[0.6, -0.8], [0.68, -0.98], [0.86, -1], [0.97, -0.82], [1, -0.5], [1, 0.5], [0.97, 0.82], [0.86, 1], [0.68, 0.98], [0.6, 0.8], [0.62, 0], [0.6, -0.8]];
      add(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a * r, b * w)), 36), std("#1c1c1d", { roughness: 0.92, side: THREE.DoubleSide }));
      // (the tread: blocks round its face)
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, k.h * 0.2, r * 0.13), std("#151516", { roughness: 0.95 }), 120), at = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < 120; i++) { const a = ((i % 40) + (i % 3) * 0.33) / 40 * 2 * Math.PI; im.setMatrixAt(i, at.compose(V.set(Math.cos(a) * r, ((i % 3) - 1) * k.h * 0.25, -Math.sin(a) * r), q.setFromAxisAngle(HL.set(0, 1, 0), a), one)); }
      im.castShadow = true; g.add(im);
    }
    this.look.set(kind, g);
    return g;
  }
}
const sells = (shop: string | null): boolean => shop === "coop" || shop === "baqala";
const smooth = (x: number): number => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

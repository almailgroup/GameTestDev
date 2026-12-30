import * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import type { SeatAt } from "../../engine/character/seat";
import type { Player } from "../../engine/player/Player";
import type { CityLife, Place } from "../../playground/crowd/CityLife";
import { T, type Text } from "../services/text";

/**
 * Taking the weight off: sitting down on a bench, a café chair or a sofa, leaning back on a wall or on a rail to look
 * out over it; and keeping close along a wall, out of sight. The seats are the street's own (CityLife) and the rooms'
 * (RealInteriors): nobody else takes yours while you've got it. Any of them's over the moment you walk off.
 */
export interface RestWorld {
  input: Input;
  player: Player;
  life: CityLife | null;
  /** seats in the rooms round there */
  inside: (x: number, z: number, r: number) => { kind: string; x: number; y: number; z: number; yaw: number; low?: number }[];
  /** how far to something solid that way, m, or null */
  cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null;
  /** a free seat in a camp within `r` m (its cushions and chairs), or null */
  camp?: (x: number, z: number, r: number) => (SeatAt & { text: Text }) | null;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
}
export interface RestNow {
  /** on his feet with the game's controls, nothing else going on */
  free: boolean;
  /** in a fight or near the police: B's for that */
  wary: boolean;
  indoors: boolean;
  /** the action button's for something else just now (a glass held out to him) */
  asked?: boolean;
  /** there's fishing to be done here: a rail's not leant on */
  fishing?: boolean;
}

interface Lean { kind: "wall" | "rail"; x: number; z: number; yaw: number; high: number }
/** what he's keeping close to: the wall's face there, the way out of it, and whether it's over his head */
export interface Cover { x: number; z: number; nx: number; nz: number; high: boolean }

const O = new THREE.Vector3(), D = new THREE.Vector3();
/** how often he looks about him for somewhere, s; how long he's stood there before a wall's worth leaning on */
const LOOK = 0.2, IDLE = 1.2;
/** his back this far from the wall, m */
const BACK = 0.3;

export class Rest {
  private lookIn = 0;
  private still = 0;
  private place: Place | null = null;
  /** on his way to lean there */
  private going: { to: Lean; t: number } | null = null;
  private on: Lean | null = null;
  private pressed = -1;
  cover: Cover | null = null;

  constructor(private readonly o: RestWorld) {}

  /** sat, leaning, or about to */
  get resting(): boolean { return !!this.o.player.perch || !!this.on || !!this.going; }

  /** A ray from him at `h` m, the way (x, z): how far, or null. */
  private feel(h: number, x: number, z: number, far: number, side = 0): number | null {
    const p = this.o.player.character.root.position;
    return this.o.cast(O.set(p.x + z * side, p.y + h, p.z - x * side), D.set(x, 0, z), far);
  }
  /** What's solid that way: how far, which way it faces, and which heights it's there at. */
  private face(x: number, z: number, far: number): { d: number; nx: number; nz: number; low: boolean; mid: boolean; high: boolean } | null {
    const d = this.feel(0.75, x, z, far);
    if (d === null) return null;
    const l = this.feel(0.75, x, z, far + 0.4, 0.15), r = this.feel(0.75, x, z, far + 0.4, -0.15);
    if (l === null || r === null || Math.abs(l - r) > 0.32) return null;
    // (its face, by how much further one side of it is than the other: turned about by that)
    const a = Math.atan2(l - r, 0.3), c = Math.cos(a), s = Math.sin(a), nx = -(x * c - z * s), nz = -(z * c + x * s);
    return { d, nx, nz, low: this.feel(0.4, x, z, far + 0.2) !== null, mid: true, high: this.feel(1.45, x, z, far + 0.35) !== null };
  }

  /** Each frame, before the player's told what's asked of him (`ctl`: changed if he's resting or keeping to a wall). */
  update(dt: number, real: number, n: RestNow, ctl: Controls, move: { x: number; z: number }): { x: number; z: number; yaw: number; crouch?: boolean } | null {
    const { player, input } = this.o, p = player.character.root.position, asked = Math.hypot(move.x, move.z);
    const speed = Math.hypot(player.move.vx, player.move.vz);
    this.still = speed < 0.25 && asked < 0.2 ? this.still + dt : 0;
    if (player.perch) {
      const off = asked > 0.4 || ctl.jump || ctl.crouch || ctl.punch || !n.asked && (input.tapped("KeyE") || input.padTapped("Y")) || input.padTapped("B");
      if (off && player.perch.sat) player.standUp(asked > 0.4);
      ctl.moveX = ctl.moveY = 0; ctl.jump = ctl.punch = ctl.crouch = false; ctl.aim = 0;
      this.o.prompt("rest", null);
      return null;
    }
    if (this.place) { this.place.yours = false; this.place = null; }
    if (!n.free) { this.leave(); if (this.cover) { this.cover = null; player.kept = null; } this.pressed = -1; this.o.prompt("rest", null); return null; }

    // ---- leaning: there, then back on it
    if (this.going || this.on) {
      if (asked > 0.3 || ctl.jump || ctl.punch || ctl.crouch || ctl.aim > 0.3 || input.padTapped("B")) { this.leave(); return null; }
      if (this.going) {
        const { to } = this.going, dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), turn = Math.abs(Math.atan2(Math.sin(to.yaw - player.move.heading), Math.cos(to.yaw - player.move.heading)));
        this.going.t += dt;
        player.kept = to;
        if ((d < 0.05 && turn < 0.25) || this.going.t > 2.5) { this.going = null; if (d < 0.15) { this.on = to; player.propped = to; } else this.leave(); }
        return { x: 0, z: 0, yaw: to.yaw };
      }
      this.o.prompt("rest", null);
      return { x: 0, z: 0, yaw: this.on!.yaw };
    }

    // ---- keeping to a wall: a tap of B (Z), and another lets go
    if (this.cover) return this.along(real, ctl, move, asked);
    const down = input.padHeld("B") || input.keyHeld("KeyZ");
    if (down) this.pressed = this.pressed < 0 ? (input.padTapped("B") || input.tapped("KeyZ") ? 0 : -1) : this.pressed + real;
    else if (this.pressed >= 0) { const quick = this.pressed < 0.25; this.pressed = -1; if (quick && !n.wary) this.snap(); }

    // (a thumb has no button for it: down by a wall is keeping to it)
    if (ctl.crouch && input.lastDevice === "touch" && !player.crouched && speed < 2.5) { this.snap(0.75); if (this.cover) { ctl.crouch = false; return null; } }

    // ---- what there is to rest on
    if ((this.lookIn -= real) <= 0) { this.lookIn = LOOK; this.offer(n); }
    return null;
  }

  private leave(): void { if (!this.going && !this.on) return; this.going = this.on = null; this.o.player.propped = this.o.player.kept = null; }

  private offer(n: RestNow): void {
    const { player, life, prompt, inside } = this.o, p = player.character.root.position;
    // a seat nobody has
    const out = n.indoors ? null : life?.freeSeat(p.x, p.y, p.z, 1.35) ?? null;
    // (a terminal's benches stand before its doors too)
    const room = !out ? inside(p.x, p.z, 1.35).find(s => (s.kind === "seat" || s.kind === "table") && Math.abs(s.y - p.y) < 0.7 && !this.taken(s.x, s.z)) : undefined;
    const camp = out || room || n.indoors ? null : this.o.camp?.(p.x, p.z, 1.45) ?? null;
    const seat: SeatAt | null = camp ?? (out ? { x: out.x, y: p.y, z: out.z, yaw: out.yaw, tight: out.tight } : room ? { x: room.x, y: room.y, z: room.z, yaw: room.yaw, tight: room.kind === "table", ...(room.low ? { low: room.low } : {}) } : null);
    if (seat) {
      prompt("rest", { text: camp?.text ?? T("Sit down", "اقعد"), at: () => seat, r: 1.6, act: () => {
        if (!player.sitDown(seat)) return;
        if (out) { this.place = out.place; out.place.yours = true; }
        prompt("rest", null);
      } });
      return;
    }
    // stood by a wall or a rail a moment, facing it or with his back to it
    if (this.still > IDLE && !n.fishing) {
      const h = player.move.heading;
      for (const s of [1, -1]) {
        const f = this.face(Math.sin(h) * s, Math.cos(h) * s, 0.95);
        if (!f || !f.low && !f.high) continue;
        const rail = !f.high, wx = p.x + Math.sin(h) * s * f.d, wz = p.z + Math.cos(h) * s * f.d, back = rail ? 0.36 : BACK;
        const to: Lean = { kind: rail ? "rail" : "wall", x: wx + f.nx * back, z: wz + f.nz * back, yaw: rail ? Math.atan2(-f.nx, -f.nz) : Math.atan2(f.nx, f.nz), high: rail ? this.top(-f.nx, -f.nz, 0.95) : 1.4 };
        if (rail && (to.high < 0.8 || to.high > 1.3)) continue;
        prompt("rest", { text: rail ? T("Lean on the rail", "اتكي على السياج") : T("Lean on the wall", "اتكي على الطوفة"), at: () => p, r: 0.9, act: () => { this.going = { to, t: 0 }; prompt("rest", null); } });
        return;
      }
    }
    prompt("rest", null);
  }
  /** how high the top of what's that way is, m over his feet */
  private top(x: number, z: number, far: number): number { let h = 0.75; while (h < 1.4 && this.feel(h + 0.07, x, z, far) !== null) h += 0.07; return h + 0.035; }
  /** is somebody sat there? */
  private taken(x: number, z: number): boolean { return this.o.life?.crowd.people.some(w => !w.away && Math.hypot(w.c.root.position.x - x, w.c.root.position.z - z) < 0.45) ?? false; }

  // ---- cover ----------------------------------------------------------------------------------------------------------------

  private snap(far = 1.2): void {
    const { player } = this.o, p = player.character.root.position, h = player.move.heading;
    let best: Cover | null = null, least = far;
    for (let i = 0; i < 8; i++) {
      // (the way he's facing first)
      const a = h + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 4, x = Math.sin(a), z = Math.cos(a), f = this.face(x, z, 1.2);
      if (!f || !f.low || f.d + i * 0.04 > least) continue;
      least = f.d + i * 0.04;
      best = { x: p.x + x * f.d, z: p.z + z * f.d, nx: f.nx, nz: f.nz, high: f.high };
    }
    this.cover = best;
    if (best && !best.high !== player.crouched) player.toggleCrouch();
  }

  /** Along it, his back to it: the way he's asked to go, less what's into it or off it; a pull off it for a moment, and he's away. */
  private off = 0;
  /** the end of the wall he last came to, which way */
  private end = 0;
  private along(real: number, ctl: Controls, move: { x: number; z: number }, asked: number): { x: number; z: number; yaw: number } | null {
    const { player, input } = this.o, c = this.cover!, p = player.character.root.position;
    const out = move.x * c.nx + move.z * c.nz;
    this.off = out > 0.55 * Math.max(0.5, asked) && asked > 0.4 ? this.off + real : 0;
    if (this.off > 0.3 || ctl.jump || ctl.punch || ctl.sprint || ctl.dash || input.padTapped("B") || input.tapped("KeyZ")) { this.uncover(); return null; }
    if (ctl.crouch && input.lastDevice === "touch") { ctl.crouch = false; this.uncover(); return null; }
    if (ctl.crouch) { c.high = !c.high; ctl.crouch = false; player.toggleCrouch(); }
    const tx = -c.nz, tz = c.nx;
    let go = move.x * tx + move.z * tz;
    if (Math.abs(go) < 0.15) go = 0;
    // the wall a step on that way: its face as it goes, or its end, and no further
    const look = go ? Math.sign(go) * 0.45 : 0, d = this.o.cast(O.set(p.x + tx * look, p.y + 0.6, p.z + tz * look), D.set(-c.nx, 0, -c.nz), 0.9);
    let stop = 0;
    if (d === null) { stop = Math.sign(go); go = 0; }
    else { const f = this.face(-c.nx, -c.nz, 0.9); if (f) { c.nx = f.nx; c.nz = f.nz; c.x = p.x - f.nx * f.d; c.z = p.z - f.nz * f.d; } }
    player.kept = { nx: c.nx, nz: c.nz, d: c.x * c.nx + c.z * c.nz + BACK + 0.02, stop: stop || this.end };
    if (go || stop) this.end = stop;
    return { x: tx * go * 0.6, z: tz * go * 0.6, yaw: Math.atan2(c.nx, c.nz) };
  }
  private uncover(): void { this.cover = null; this.off = this.end = 0; this.o.player.kept = null; if (this.o.player.crouched) this.o.player.toggleCrouch(); }
}

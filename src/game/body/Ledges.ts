import type { Controls, Input } from "../../engine/core/Input";
import { findDrop, type Drop } from "../../engine/player/Hang";
import type { Player } from "../../engine/player/Player";
import { T, type Text } from "../services/text";

/**
 * Edges, with the controls: stood at a roof's or a balcony's or a pier's, he can climb down over it and hang there;
 * climbing a high wall, B stops him hanging; hanging, he goes along it, pulls up, or lets go. His arms tire.
 */
export interface LedgeWorld {
  input: Input;
  player: Player;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  toast: (t: Text) => void;
  /** arms at work: this much breath gone. False: there's none left */
  tire: (breath: number) => boolean;
  /** he's let go, or dropped down somewhere: whoever's below may look up */
  dropped?: (x: number, y: number, z: number) => void;
}

/** breath a second, hanging */
const TIRES = 4;
/** how far down it must go, m: less, and he'd just jump */
const DEEP = 2.35;

export class Ledges {
  private look = 0;
  private still = 0;
  private going: { drop: Drop; t: number } | null = null;
  private told = false;

  constructor(private readonly o: LedgeWorld) {}

  get busy(): boolean { return !!this.o.player.hang || !!this.going; }

  /** Each frame, before the player's told what's asked of him. What he's to do instead, or null. */
  update(dt: number, real: number, free: boolean, ctl: Controls, move: { x: number; z: number }): { x: number; z: number; yaw: number } | null {
    const { player, input, prompt } = this.o, asked = Math.hypot(move.x, move.z);
    const away = input.padTapped("B") || input.tapped("KeyZ") || (ctl.crouch && input.lastDevice !== "controller");
    if (player.hang) {
      this.going = null;
      prompt("ledge", null);
      const { hang } = player, n = hang.ledge.normal, h = player.move.heading, up = ctl.jump || -(move.x * n.x + move.z * n.z) > 0.75;
      if (!this.told && hang.move.hanging) { this.told = true; this.o.toast(input.lastDevice === "controller" ? T("A: pull up. B: let go", "A: اصعد. B: اترك") : input.lastDevice === "touch" ? T("Jump: pull up. Crouch: let go", "اقفز: اصعد. انزل: اترك") : T("Space: pull up. Z: let go", "Space: اصعد. Z: اترك")); }
      ctl.jump = ctl.punch = ctl.crouch = ctl.dash = ctl.sprint = false; ctl.aim = 0;
      if (hang.move.hanging) {
        if (up) player.hangUp();
        else if (away || (dt > 0 && !this.o.tire(TIRES * dt))) { const p = player.character.root.position; player.hangOff(); this.o.dropped?.(p.x, p.y, p.z); }
      }
      return { x: move.x, z: move.z, yaw: h };
    }
    // (on the way up a high wall: stopped as his hands have the top)
    if (player.traverse?.hangs && player.traverse.way === "up" && away) { if (player.hangOn()) ctl.crouch = false; return null; }
    if (!free) { this.going = null; player.kept = this.kept ? null : player.kept; this.kept = false; prompt("ledge", null); return null; }
    if (this.going) {
      const { drop } = this.going, p = player.character.root.position, d = Math.hypot(drop.stand.x - p.x, drop.stand.z - p.z), off = Math.abs(Math.atan2(Math.sin(drop.yaw - player.move.heading), Math.cos(drop.yaw - player.move.heading)));
      this.going.t += dt;
      if (asked > 0.4 && this.going.t > 0.3 || ctl.jump || this.going.t > 2.5) { this.stop(); return null; }
      player.kept = drop.stand; this.kept = true;
      if (d < 0.08 && off < 0.12) { this.stop(); player.hangDown(drop); return null; }
      return { x: 0, z: 0, yaw: drop.yaw };
    }
    this.still = Math.hypot(player.move.vx, player.move.vz) < 0.4 ? this.still + dt : 0;
    if ((this.look -= real) <= 0) {
      this.look = 0.25;
      const h = player.move.heading, b = player.body.position, drop = this.still > 0.25 && player.sense ? findDrop(player.sense, player.character.root.position.clone().set(b.x, b.y, b.z), Math.sin(h), Math.cos(h), player.params.height / 100) : null;
      prompt("ledge", drop && drop.deep > DEEP ? { text: T("Climb down", "انزل من الحافة"), at: () => player.character.root.position, r: 0.9, act: () => { this.going = { drop, t: 0 }; prompt("ledge", null); } } : null);
    }
    return null;
  }
  private kept = false;
  private stop(): void { this.going = null; this.o.player.kept = null; this.kept = false; }
}

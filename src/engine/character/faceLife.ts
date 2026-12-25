import type { Persona } from "./persona";
import { rng } from "./params";

/**
 * What a face is doing this moment, as plain numbers: whatever draws faces (people/material.ts) reads these and
 * nothing else. All still, it's the face as it's modelled.
 */
export interface FaceState {
  /** 0 open … 1 the lids shut */
  blink: number;
  /** where the eyes point in the head, radians: + to their left, + up */
  gazeX: number;
  gazeY: number;
  /** 0 shut … 1 the mouth as wide as it goes (talking keeps under a half) */
  jaw: number;
  /** 0 … 1 the corners of the mouth up */
  smile: number;
}

export const stillFace = (): FaceState => ({ blink: 0, gazeX: 0, gazeY: 0, jaw: 0, smile: 0 });

/** How one person's face goes about it. */
export interface FaceHabit {
  /** s between blinks, about */
  every: number;
  /** s a blink takes, shutting and opening */
  blink: number;
  /** s the eyes rest on one place before they flick to another, and how far they flick, radians */
  dwell: number;
  flick: number;
  /** syllables a second, and how wide the mouth goes for them */
  pace: number;
  wide: number;
  /** how readily the mouth smiles (0 … 1), and what's left of it at rest */
  warm: number;
  rest: number;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** The face of this person: the same every time it's asked. */
export function faceHabitOf(p: Persona): FaceHabit {
  const r = rng((Math.imul(p.seed | 0, 0x3c6ef372) ^ 0xface) >>> 0), about = (by: number) => (r() + r() - 1) * by;
  return {
    // (people blink ten to twenty times a minute, the nervous more and the settled less)
    every: clamp(4.2 + 1.6 * (p.bold - 0.5) - 1.2 * (p.energy - 0.5) + about(1.5), 2.2, 7),
    blink: clamp(0.15 + 0.06 * p.age + 0.03 * p.heavy + about(0.025), 0.12, 0.26),
    dwell: clamp(1.3 - 0.9 * (p.energy - 0.5) + 0.4 * (p.careful - 0.5) + about(0.5), 0.45, 2.6),
    flick: clamp(0.09 + 0.05 * p.sociable + about(0.03), 0.05, 0.17),
    pace: clamp(4.4 + 1.6 * (p.energy - 0.5) + 0.8 * (p.hurry - 0.5) - 0.7 * p.age + about(0.5), 3, 6),
    wide: clamp(0.27 + 0.16 * (p.bold - 0.5) + 0.12 * (p.sociable - 0.5) + about(0.05), 0.14, 0.42),
    warm: clamp(0.25 + 0.7 * p.sociable - 0.4 * p.heavy + about(0.12), 0.05, 1),
    rest: clamp(0.16 * (p.sociable - p.heavy) + about(0.05), 0, 0.16),
  };
}

/** What the face is told of the moment. */
export interface FaceNow {
  /** where they're looking and how far the head has come round to it: radians from the way the body faces, + left, + up */
  lookYaw: number;
  lookPitch: number;
  headYaw: number;
  headPitch: number;
  /** it's their turn to speak; they're laughing (0 … 1); a yawn (0 … 1) */
  talking: boolean;
  laugh?: number;
  yawn?: number;
}

/** further off than this (m) nobody sees what a face is doing: it's left still, and nothing's worked out for it */
export const FACE_SEEN = 12;

/** The face of whoever `seed` is, on the body whose face is `state`: the one had already, or a new one if that was another's. */
export function faceOn(had: FaceLife | null | undefined, state: FaceState, seed: number, who: () => Persona): FaceLife {
  return had?.state === state ? had : new FaceLife(faceHabitOf(who()), seed, state);
}

/** eyes go this far round in the head, and up and down, radians */
const ROUND = 0.5, TILT = 0.32;

/**
 * Has a face live: blinks (never at even times, now and then two together, and often with a big move of the eyes),
 * eyes that go to a thing before the head does and flick about it, a mouth that opens for each syllable and rests
 * between phrases. By its own clock and its own dice from the seed, so no two are ever in step, and the same at any
 * frame rate near enough. Nothing's allocated a frame; not worth calling for a face too far off to see (12 m).
 */
export class FaceLife {
  private readonly r: () => number;
  /** s since the blink began (past its length: none going on), and s till the next */
  private lid = 9;
  private till: number;
  private twice = false;
  private hold = 0;
  private offX = 0;
  private offY = 0;
  private wasX = 0;
  /** the phrase being said: how much is left of it (−: of the pause after it), and where in a syllable */
  private phrase = 0;
  private beat = 0;
  private size = 0;

  constructor(readonly habit: FaceHabit, seed: number, readonly state: FaceState = stillFace()) {
    this.r = rng((Math.imul(seed | 0, 0x7feb352d) ^ 0xb11c) >>> 0);
    this.till = this.r() * habit.every * 1.6;
    this.hold = this.r() * habit.dwell;
  }

  /** doing anything since it was last still */
  live = false;

  /** Once a frame. */
  update(dt: number, now: FaceNow): void {
    this.live = true;
    const h = this.habit, s = this.state, r = this.r;
    // ---- the eyes: on what's looked at, at once; the head comes after and they come back to the middle of it
    if ((this.hold -= dt) <= 0) {
      // (mostly small ones, about a face or a shop window; talking, away now and then to think)
      const far = r() < (now.talking ? 0.22 : 0.1) ? 2.2 : 1, a = r() * 6.283;
      this.offX = Math.cos(a) * h.flick * far * (0.4 + 0.6 * r()); this.offY = Math.sin(a) * h.flick * 0.5 * far * (0.4 + 0.6 * r());
      this.hold = h.dwell * (0.35 + 1.3 * r());
      if (far > 1 && r() < 0.6) this.till = Math.min(this.till, 0.03);
    }
    const toX = clamp(now.lookYaw - now.headYaw + this.offX, -ROUND, ROUND), toY = clamp(now.lookPitch - now.headPitch + this.offY, -TILT, TILT), quick = 1 - Math.exp(-dt / 0.022);
    s.gazeX += (toX - s.gazeX) * quick; s.gazeY += (toY - s.gazeY) * quick;
    // (a big look round takes a blink with it)
    if (Math.abs(toX - this.wasX) > 0.3 && this.till > 0.25 && r() < 0.5) this.till = 0.02;
    this.wasX = toX;

    // ---- the lids: down in a third of the time, and up slower
    this.lid += dt;
    if ((this.till -= dt) <= 0 && this.lid > h.blink) {
      this.lid = 0;
      this.twice = !this.twice && r() < 0.13;
      // (from a third of the usual to well over twice it: most soon, a few late)
      this.till = this.twice ? h.blink + 0.12 : h.every * (0.35 - 0.62 * Math.log(1 - 0.94 * r()));
    }
    const u = this.lid / h.blink, shut = u >= 1 ? 0 : u < 0.32 ? u / 0.32 : u < 0.45 ? 1 : 1 - (u - 0.45) / 0.55, yawn = now.yawn ?? 0, laugh = now.laugh ?? 0;
    // (looking down brings them down some; a laugh narrows them, a yawn shuts them)
    s.blink = Math.max(shut * (2 - shut), clamp(-s.gazeY * 0.7, 0, 0.25), 0.3 * laugh, 0.95 * yawn);

    // ---- the mouth
    if (now.talking) {
      this.phrase -= dt;
      if (this.phrase < -0.45 + 0.3 * h.pace / 6) { this.phrase = 0.7 + 1.9 * r(); this.beat = 0; }
      if (this.phrase > 0) {
        const was = Math.floor(this.beat);
        this.beat += dt * h.pace;
        if (was !== Math.floor(this.beat) || !this.size) this.size = 0.35 + 0.65 * r();
      }
    } else { this.phrase = 0; this.beat = 0; this.size = 0; }
    const open = now.talking && this.phrase > 0 ? h.wide * this.size * Math.sin(Math.PI * (this.beat % 1)) + 0.03 : 0;
    s.jaw += (Math.max(open, 0.3 * laugh, 0.95 * yawn) - s.jaw) * (1 - Math.exp(-dt / 0.03));
    s.smile += (Math.max(h.rest, laugh, now.talking ? 0.35 * h.warm : 0) - s.smile) * (1 - Math.exp(-dt / 0.25));
  }

  /** Still again (gone from near, or knocked out): asked as often as you like, done the once. */
  rest(): void {
    if (!this.live) return;
    this.live = false;
    const s = this.state;
    s.blink = s.gazeX = s.gazeY = s.jaw = s.smile = 0;
    this.lid = 9;
  }
}

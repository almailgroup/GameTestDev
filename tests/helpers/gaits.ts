import * as THREE from "three";
import { Crowd, type Walker } from "../../src/playground/crowd/Crowd";
import { STRIDE } from "../../src/engine/player/Player";
import type { CharacterAssets } from "../../src/engine/character/assets";
import type { Gait } from "../../src/engine/character/gait";

/**
 * People walking (or running) straight ahead side by side, 3 m apart, each with the gait and at the pace given.
 * `alone`: each as if nobody else were by (nobody's steps hurried or held to keep out of time with a neighbour's).
 */
export function abreast(assets: CharacterAssets, who: { gait: Gait; v: number }[], scene = new THREE.Scene(), alone = false) {
  const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), crowd = new Crowd(scene, assets), up = new THREE.Vector3(0, 1, 0);
  crowd.ground = () => ({ y: 0, normal: up });
  crowd.zone = { x0: -200, x1: 200, z0: -500, z1: 500 };
  crowd.avoid.set(0, 0, -300);
  crowd.fill(who.length, 3);
  // (each at the pace asked, whatever their own)
  const pace = new Map<Walker, number>(), any = crowd as unknown as { paceOf(w: Walker, clip: string): number };
  any.paceOf = (w, clip) => pace.get(w)! / (w.c.speedOf(clip) * (/Run/.test(clip) ? STRIDE.run : STRIDE.walk));
  crowd.people.forEach((w, i) => {
    const run = who[i]!.v > 2.1, p = w.c.root.position;
    w.c.apply({ ...w.c.params, height: 175, weight: 0, muscle: 0 });
    p.set((i - (who.length - 1) / 2) * 3, 0, 0);
    Object.assign(w, { heading: 0, mode: "walk", relaxedReady: false, v: 0, carry: undefined, cup: undefined, party: undefined, until: 0 });
    // (their walk is the one record on who they are; and nothing in their hands, nor any way of carrying them, to hide it)
    w.persona = { ...w.persona, kind: run ? "jogger" : "stroller", stops: 0, gait: who[i]!.gait, walks: null, own: null, reads: false, calls: false, fidget: 0, busy: 0 };
    w.walk = run ? "M_Neutral_Run_Loop_F" : "M_Neutral_Walk_Loop_F";
    pace.set(w, who[i]!.v);
    // (a clip of theirs is only faster or slower by this)
    w.pace = 1;
  });
  const step = (dt: number, after?: () => void) => {
    let z = 0;
    crowd.people.forEach((w, i) => { const p = w.c.root.position; w.target.set((i - (who.length - 1) / 2) * 3, p.z + 60); w.mode = "walk"; z += p.z / who.length; if (alone) { w.beatAt = Infinity; w.offbeat = 0; } });
    cam.position.set(0, 2, z - 9); cam.lookAt(0, 1, z); cam.updateMatrixWorld(true);
    crowd.update(dt, cam);
    after?.();
  };
  return { crowd, cam, step };
}

export interface Seen { v: number; cadence: number; stride: number; bounce: number; shoulders: number; swing: number; elbow: number; toe: number; lift: number; width: number; lean: number; slide: number; knee: number; pass: number }

/** What a gait looks like from outside: `secs` of it at `fps`, measured on the bones. */
export function measure(assets: CharacterAssets, who: { gait: Gait; v: number }[], secs = 5, fps = 60): Seen[] {
  const { crowd, step } = abreast(assets, who, undefined, true), dt = 1 / fps;
  for (let i = 0; i < 4 * fps; i++) step(dt);
  const P = (w: Walker, n: string) => w.c.bone(n)!.getWorldPosition(new THREE.Vector3());
  const rows = crowd.people.map(() => ({ z0: 0, y: [] as number[], yaw: [] as number[], arm: [] as number[], elbow: [] as number[], toe: [] as number[], ankle: [] as number[], wide: [] as number[], lean: [] as number[], fore: [] as number[], slide: [] as number[], knee: 180, pass: Infinity, was: [null, null] as (THREE.Vector3 | null)[] }));
  crowd.people.forEach((w, i) => { rows[i]!.z0 = w.c.root.position.z; });
  const n = Math.round(secs * fps);
  for (let f = 0; f < n; f++) step(dt, () => crowd.people.forEach((w, i) => {
    const o = rows[i]!, p = w.c.root.position, hip = P(w, "pelvis"), neck = P(w, "neck_01"), al = P(w, "upperarm_l"), ar = P(w, "upperarm_r"), hand = P(w, "hand_l"), el = P(w, "lowerarm_l"), fl = P(w, "foot_l"), fr = P(w, "foot_r"), bl = P(w, "ball_l"), br = P(w, "ball_r"), kl = P(w, "calf_l"), tl = P(w, "thigh_l");
    o.y.push(hip.y); o.yaw.push(Math.atan2(-(al.z - ar.z), al.x - ar.x));
    o.arm.push(Math.atan2(el.z - al.z, al.y - el.y)); o.elbow.push(Math.PI - al.clone().sub(el).angleTo(hand.sub(el)));
    o.ankle.push(fl.y); o.lean.push(Math.atan2(neck.z - hip.z, neck.y - hip.y)); o.fore.push(fl.z - fr.z);
    // (the room between the ankles as one passes the other)
    if (Math.abs(fl.z - fr.z) < 0.2) o.pass = Math.min(o.pass, fl.x - fr.x);
    o.knee = Math.min(o.knee, tl.sub(kl).angleTo(fl.clone().sub(kl)) * 57.3);
    // (standing on it: how far it's turned out, how far from the middle, and how fast it goes over the ground)
    let least = Infinity;
    [[fl, bl], [fr, br]].forEach(([a, b], k) => {
      const down = b!.y < 0.035, was = o.was[k]!;
      if (down && was) least = Math.min(least, Math.hypot(b!.x - was.x, b!.z - was.z) / dt);
      if (down && a!.y < 0.12) { o.toe.push((k ? -1 : 1) * Math.atan2(b!.x - a!.x, b!.z - a!.z)); o.wide.push((k ? -1 : 1) * (a!.x - p.x)); }
      o.was[k] = b!.clone();
    });
    if (least < Infinity) o.slide.push(least);
  }));
  const range = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * 0.97)]! - s[Math.floor(s.length * 0.03)]!; }, mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  return crowd.people.map((w, i) => {
    const o = rows[i]!, v = (w.c.root.position.z - o.z0) / (n * dt);
    // (a step each time the feet pass each other: timed from the first to the last)
    const at: number[] = []; o.fore.forEach((x, k) => { const y = o.fore[k - 1]; if (k && Math.sign(x) !== Math.sign(y!)) at.push(k - x / (x - y!)); });
    const cadence = at.length > 1 ? ((at.length - 1) / ((at[at.length - 1]! - at[0]!) * dt)) * 60 : 0;
    return { v, cadence, stride: cadence ? (v * 60) / cadence : 0, bounce: range(o.y), shoulders: range(o.yaw), swing: range(o.arm), elbow: mean(o.elbow), toe: mean(o.toe), lift: range(o.ankle), width: 2 * mean(o.wide), lean: mean(o.lean), slide: mean(o.slide), knee: o.knee, pass: o.pass };
  });
}

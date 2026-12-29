import * as THREE from "three";
import type { Input } from "../../engine/core/Input";
import type { FollowCamera } from "../../engine/core/FollowCamera";
import type { Player } from "../../engine/player/Player";
import { type Crowd, strikeZone, type Walker } from "../../playground/crowd/Crowd";
import type { FootMap } from "../../playground/crowd/footmap";
import type { Extra } from "../services/live/extras";
import type { Run } from "../services/runs";
import { T, type Text } from "../services/text";
import { CALL, EYES, guarded, Law, type Offence, woundOf } from "./law";
import type { Vitals } from "./vitals";

/**
 * Trouble in the street: fists that land, both ways; the guard, the parry, the push and the step
 * aside; who saw it and who's ringing 112; the patrol that comes, and its officers on foot. What the
 * law makes of it all is law.ts's; how a body takes a blow is the crowd's and the player's.
 */
export interface TroubleWorld {
  stage: HTMLElement; input: Input; player: Player; crowd: Crowd; camera: THREE.Camera; follow: FollowCamera; vitals: Vitals; foot: FootMap;
  say: (t: Text) => string;
  toast: (t: string) => void;
  /** something said, on the screen where words go */
  speak: (t: Text, him?: boolean) => void;
  cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null;
  patrol: () => Run;
  officer: (at: { x: number; z: number }, face: number) => Extra | null;
  fine: (fils: number, what: Text) => void;
  /** 1 … 5: how good he is with people by now */
  composure: () => number;
  /** a dark screen, some time gone by, `then` meanwhile */
  later: (what: Text, then: () => void) => void;
  indoors: () => boolean;
  /** his car, if he's driving, and how fast (m/s) */
  car: () => { x: number; z: number; speed: number } | null;
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Vector3();
const PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.5 18.2h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

interface Officer { e: Extra; think: number; near: number; said: boolean; /** s of getting no nearer to somebody with their hands up, and the nearest yet, m */ stuck: number; best: number }

export class Trouble {
  readonly law = new Law();
  /** how long the guard's been up, s; −1: down */
  private up = -1;
  private hitStop = 0;
  private pushIn = 0;
  private dodgeIn = 0;
  private heavy = 0;
  private run: Run | null = null;
  private readonly officers: Officer[] = [];
  private late = 0;
  private yielding = 0;
  /** hands up: an officer's on his way over */
  yielded = false;
  private over = false;
  private look = 0;
  private watched = false;
  private readonly seeing = new Map<number, boolean>();
  private readonly callers = new Map<number, Walker>();
  private readonly down = new WeakSet<Walker>();
  private readonly marks = new Map<number, HTMLElement>();
  private readonly stars = document.createElement("div");
  private shown = "";

  constructor(private readonly o: TroubleWorld) {
    this.stars.className = "law-stars"; this.stars.hidden = true;
    o.stage.append(this.stars);
    o.input.pushes = true;
    const { player, crowd, input, follow } = o;
    player.aim = (from, fwd, reach) => crowd.aim(from, fwd, reach, 2.2, 1.45)?.point ?? null;
    player.onPunch = (fist, dir, impulse, elbow) => {
      const hit = crowd.strike(fist, dir, impulse, player.character.root.position, crowd.fight, elbow);
      if (!hit) return;
      // (a heavy one, on somebody who's had about enough, with a wall or a car at their back: into it they go)
      if (impulse > 80 && (hit.outcome === "fall" || hit.outcome === "stagger" && hit.who.balance > 0.45)) {
        const w = hit.who.c.root.position, way = D.set(w.x - player.character.root.position.x, 0, w.z - player.character.root.position.z).normalize();
        if (o.cast(A.copy(w).setY(w.y + 0.9), way, 1.5) !== null) { crowd.finish(hit.who, way, 2.6); hit.outcome = "fall"; this.o.toast("Up against it"); }
      }
      const how = { stagger: [0.35, 0.55, 110, 0.05, 0.3], fall: [0.7, 0.6, 220, 0.08, 0.45], knockout: [0.9, 0.7, 300, 0.1, 0.6] }[hit.outcome] as [number, number, number, number, number];
      input.rumble(how[0], how[1], how[2]);
      this.hitStop = how[3];
      follow.shake(how[4]);
      this.did(hit.outcome === "stagger" ? "punch" : "down", hit.who);
    };
    const me = this;
    crowd.foe = {
      at: player.character.root.position,
      get down() { return (!!player.active && player.active.state !== "balance") || player.gettingUp > 0 || me.yielded || me.over; },
      head: out => { const h = player.character.bone("Head"); return h ? h.getWorldPosition(out).add(A.set(0, 0.08 * player.params.height / 175, 0)) : out.copy(player.character.root.position).setY(player.character.root.position.y + 1.6); },
      hit: (fist, dir, impulse, elbow, who) => this.struck(fist, dir, impulse, elbow, who),
    };
  }

  /** How much of the time goes by: held a moment as a blow lands. */
  get time(): number { return this.hitStop > 0 ? 0.08 : 1; }
  get blocking(): boolean { return this.up >= 0; }
  /** somebody's squared up to him, near */
  get fight(): Walker | null {
    const p = this.o.player.character.root.position;
    for (const w of this.o.crowd.people) if (w.mode === "fight" && !w.away && w.c.root.position.distanceTo(p) < 4) return w;
    return null;
  }

  /** somebody to guard against, or give himself up to */
  get close(): boolean { return this.surrenders || this.yielded || !!this.fight; }

  private struck(fist: THREE.Vector3, dir: THREE.Vector3, impulse: number, elbow: THREE.Vector3, who: Walker): boolean {
    const { player, vitals, input, follow, crowd } = this.o, z = strikeZone(player.character, fist, elbow);
    if (!z) return false;
    const h = player.move.heading, p = player.character.root.position, q = who.c.root.position;
    const g = guarded(this.up, (q.x - p.x) * Math.sin(h) + (q.z - p.z) * Math.cos(h) > 0, vitals.s.breath);
    if (this.dodgeIn > 0.75) return false;
    if (g.how === "parry") {
      vitals.s.breath = Math.min(vitals.most, vitals.s.breath + 10);
      crowd.shove(who, p, 95);
      this.hitStop = 0.07; input.rumble(0.2, 0.7, 90); follow.shake(0.15);
      return true;
    }
    if (g.how === "block") vitals.spend(Math.min(8, vitals.s.breath));
    const j = dir.clone().setY(Math.max(dir.y, 0.1)).normalize().multiplyScalar(impulse * g.k);
    vitals.hurt(woundOf(j.length(), z.part));
    const out = player.takeHit(j, z.point, z.part, g.how === "block" ? 9 : crowd.fight.flinch), r = { flinch: [0.35, 0.5, 130, 0.3], stagger: [0.65, 0.55, 220, 0.45], fall: [0.95, 0.7, 380, 0.6], knockout: [1, 0.9, 550, 0.75] }[out] as [number, number, number, number];
    input.rumble(r[0], r[1], r[2]); follow.shake(r[3]);
    return true;
  }

  // ---- what he does with his hands -----------------------------------------------------------------------------------

  /** Before the player's told what's asked: `free`, on his feet with the controls; `mine`: B's his (nobody he's turned to has it). */
  controls(real: number, free: boolean, mine: boolean, move: { x: number; z: number }, punching: boolean): void {
    const { input, player, crowd, vitals } = this.o;
    this.hitStop -= real; this.pushIn -= real; this.dodgeIn -= real;
    const key = input.keyHeld("KeyZ"), held = free && (key || (mine && input.padHeld("B"))), tapped = free && (input.tapped("KeyZ") || (mine && input.padTapped("B")));
    const at = player.character.root.position, foe = this.fight;
    // a step aside, out of a fight's way or a car's: B with the stick well over
    if (tapped && foe && Math.hypot(move.x, move.z) > 0.6 && this.dodgeIn <= 0 && vitals.spend(12)) { player.dodge(move.x, move.z); this.dodgeIn = 1; }
    this.up = held && !player.punch.busy && !player.active ? (this.up < 0 ? 0 : this.up + real) : -1;
    if (!this.yielded) player.blocking = this.up >= 0 && this.dodgeIn < 0.7 && !this.surrenders;
    // hands up, with an officer near
    if (held && this.surrenders) { this.yielding += real; if (this.yielding > 1) this.giveUp(); } else if (!this.yielded) this.yielding = 0;
    // a push: RB (or L) with somebody within arm's reach
    const shove = free && this.pushIn <= 0 && (input.padTapped("RB") || input.tapped("KeyL"));
    if (shove) {
      const h = player.move.heading, who = crowd.aim(at, D.set(Math.sin(h), 0, Math.cos(h)), undefined, 1.35, 1.1)?.who;
      if (who && vitals.spend(10)) { this.pushIn = 0.9; player.manners.start("push", 0.7); this.pending = { w: who, in: 0.16 }; } else if (input.padTapped("RB")) player.attack();
    }
    // held on, the next one's a heavy one
    if (free && input.punchHeld) { const was = this.heavy; this.heavy += real; if (was < 0.32 && this.heavy >= 0.32 && this.swung && vitals.spend(18)) player.attack(true); } else { this.heavy = 0; this.swung = false; }
    if (punching && free) { this.swung = true; vitals.spend(6); }
  }
  private swung = false;
  private pending: { w: Walker; in: number } | null = null;
  /** near enough to an officer, and not so bad: hands up will do */
  get surrenders(): boolean { return this.law.canYield && !this.yielded && this.officers.some(f => f.near < 12); }

  private giveUp(): void { this.yielded = true; this.yielding = 0; const { player } = this.o; player.blocking = false; player.manners.start("up", 60); this.o.speak(T("All right, all right", "خلاص، خلاص"), true); }

  // ---- who saw -------------------------------------------------------------------------------------------------------------

  /** He's done something, to `who` if to anybody. */
  did(what: Offence, who?: Walker): void {
    const { law, o } = this;
    if (this.officers.some(f => f.near < 25)) { law.caught(what); return; }
    law.did(what);
    if (!law.worth || law.calls.size > 1 || law.stars > 1) return;
    const me = o.player.character.root.position, most = o.indoors() ? EYES.in : EYES.out;
    const saw = o.crowd.people.filter(w => w !== who && !w.away && !w.cared && !w.active && w.mode !== "fight" && w.mode !== "held" && w.persona.kind !== "jogger" && !this.callers.has(w.seed) && w.c.root.position.distanceTo(me) < most && this.sees(w))
      .sort((a, b) => b.persona.is.careful - a.persona.is.careful);
    const w = saw[0];
    if (!w) return;
    const p = w.c.root.position;
    o.crowd.stay(w, CALL + 3, Math.atan2(me.x - p.x, me.z - p.z));
    o.crowd.alertTo(w, me.x, me.z, CALL + 1, 0.2);
    w.phone = "call"; w.phoneTill = o.crowd.now + CALL + 2;
    this.callers.set(w.seed, w);
    law.ring(w.seed);
  }

  private clear(from: THREE.Vector3, to: THREE.Vector3): boolean { const d = D.copy(to).sub(from), far = d.length(); if (far < 0.5) return true; const hit = this.o.cast(from, d.divideScalar(far), far); return hit === null || hit > far - 0.6; }
  private sees(w: { c: Walker["c"] }): boolean { A.copy(w.c.root.position).y += 1.55; B.copy(this.o.player.character.root.position).y += 1.4; return this.clear(A, B); }

  /** They've taken his sorry. */
  forgiven(): void { if (this.law.forgive()) for (const w of this.callers.values()) w.phone = null; }

  // ---- each frame ------------------------------------------------------------------------------------------------------------

  update(dt: number, real: number): void {
    const { law, o } = this, { player, crowd } = o, me = player.character.root.position;
    if (this.pending && (this.pending.in -= dt) <= 0) {
      const { w } = this.pending; this.pending = null;
      if (!w.active && w.c.root.position.distanceTo(me) < 1.7) { crowd.shove(w, me, 85); o.input.rumble(0.3, 0.3, 90); this.did("shove", w); }
    }
    // his car into somebody
    const car = o.car();
    if (car && Math.abs(car.speed) > 3) for (const w of crowd.people) {
      if (!w.active || w.away || this.down.has(w)) continue;
      const p = w.c.root.position;
      if (Math.hypot(p.x - car.x, p.z - car.z) < 4) { this.down.add(w); this.did("car", w); }
    }
    if ((this.look -= real) <= 0) {
      this.look = 0.3;
      for (const [id, w] of this.callers) this.seeing.set(id, !w.away && !w.active && !w.fleeing && w.c.root.position.distanceTo(me) < 45 && this.sees(w));
      this.watched = this.officers.some(f => f.near < 45 && this.sees(f.e.w)) || (!!this.run?.car && Math.hypot(this.run.x - me.x, this.run.z - me.z) < 40);
    }
    const news = law.step(dt, id => this.seeing.get(id) ?? true, this.watched);
    for (const [id, w] of this.callers) if (!law.calls.has(id)) { this.callers.delete(id); this.seeing.delete(id); if (w.phone === "call" && !w.away) { w.phone = null; crowd.stay(w, 0.5); } }
    if (news === "reported") { o.toast("Somebody's rung 112: a patrol's on its way"); if (!this.run && !this.officers.length) this.run = o.patrol(); }
    else if (news === "dropped") o.toast("They lost sight of you: the call came to nothing");
    else if (news === "lost") { o.toast("They've given up looking"); this.standDown(); }
    this.police(dt);
    if (o.vitals.s.health <= 0 && !this.over) this.carriedOff();
    this.draw();
  }

  /** The patrol there: its officers out, and after him on foot. */
  private police(dt: number): void {
    const { o, law, run } = this, me = o.player.character.root.position, car = o.car();
    if (run && run.state === "coming") run.tick(dt);
    if (run?.state === "there" && law.stars && this.officers.length < (law.stars > 2 ? 2 : 1) && (this.late -= dt) <= 0) {
      this.late = 1.5;
      const c = run.car, side = c ? { x: c.x + Math.cos(c.yaw) * 1.7, z: c.z - Math.sin(c.yaw) * 1.7 } : { x: run.x, z: run.z };
      const e = Math.hypot(side.x - me.x, side.z - me.z) < 90 ? o.officer(side, Math.atan2(me.x - side.x, me.z - side.z)) : null;
      if (e) this.officers.push({ e, think: 0, near: 99, said: false, stuck: 0, best: 99 });
    }
    const sp = car ? Math.abs(car.speed) : Math.hypot(o.player.move.vx, o.player.move.vz);
    for (let i = this.officers.length - 1; i >= 0; i--) {
      const f = this.officers[i]!;
      if (!f.e.here) { this.officers.splice(i, 1); continue; }
      f.near = Math.hypot(f.e.x - me.x, f.e.z - me.z);
      if (f.e.busy) continue;
      if (f.near < 14 && !f.said) { f.said = true; o.speak(T("Police! Stay where you are", "شرطة! قف مكانك")); if (law.canYield) o.toast(o.input.lastDevice === "controller" ? "Hold B: hands up" : o.input.lastDevice === "touch" ? "Hold Block: hands up" : "Hold Z: hands up"); }
      if ((f.think -= dt) <= 0) {
        f.think = 0.6;
        const face = Math.atan2(me.x - f.e.x, me.z - f.e.z);
        if (f.near > 1.7) {
          const k = 1.3 / f.near;
          if (!this.yielded) f.e.w.keen = o.crowd.now + 1.5;
          if (!f.e.walk({ x: me.x + (f.e.x - me.x) * k, z: me.z + (f.e.z - me.z) * k }, o.foot, face)) f.e.stand(face);
        } else f.e.stand(face);
      }
      // by him: hands up, it's a word and a fine; stood there or down, he's had
      // (hands up, and the officer can't get any nearer, a car or a crowd between them: from where they are)
      if (!this.yielded || f.near > 8) { f.stuck = 0; f.best = 99; } else if (f.near < f.best - 0.3) { f.stuck = 0; f.best = f.near; } else f.stuck += dt;
      if ((f.near < 2.1 || f.stuck > 2.5) && !car && !this.over) { this.held += this.yielded || sp < 2.2 || o.player.active ? dt : -dt; if (this.held > (this.yielded ? 1.4 : 1.1)) { this.settle(!this.yielded); return; } }
    }
    if (!this.officers.some(f => f.near < 2.1 || f.stuck > 2.5)) this.held = 0;
  }
  private held = 0;

  private settle(ran: boolean): void {
    const { o, law } = this, fils = law.fine(ran, o.composure());
    this.held = 0;
    if (!ran) {
      const f = this.officers[0];
      f?.e.give();
      o.speak(T("Here's your fine. Behave yourself", "هذي مخالفتك. وخلك محترم"));
      o.fine(fils, T("Fine: disorderly conduct", "مخالفة: إخلال بالنظام"));
      o.player.manners.reset(); this.yielded = false; law.clear(); this.standDown();
      return;
    }
    this.over = true;
    o.later(T("Taken in: a fine, and an hour gone", "توقيف: غرامة، وراحت ساعة"), () => { o.fine(fils, T("Fine: arrest", "غرامة: توقيف")); law.clear(); this.standDown(true); this.calm(); this.over = false; });
  }

  /** All he could take: he comes round after, the worse for it. */
  private carriedOff(): void {
    const { o, law } = this;
    this.over = true;
    o.later(T("An ambulance saw to you", "الإسعاف عالجك"), () => { o.vitals.s.health = 50; o.vitals.s.breath = 60; o.fine(5000, T("Ambulance", "إسعاف")); law.clear(); this.standDown(true); this.calm(); this.over = false; });
  }
  private calm(): void { for (const w of this.o.crowd.people) if (w.mode === "fight" && !w.away) this.o.crowd.stay(w, 1); this.yielded = false; this.o.player.manners.reset(); }

  private standDown(now = false): void {
    const { run } = this;
    for (const f of this.officers) {
      const c = run?.car;
      if (!now && f.e.here && c && f.e.walk({ x: c.x + Math.cos(c.yaw) * 1.7, z: c.z - Math.sin(c.yaw) * 1.7 }, this.o.foot)) { const e = f.e; setTimeout(() => e.leave(), 9000); } else f.e.leave();
    }
    this.officers.length = 0;
    this.run = null;
    if (run) { if (now) run.end(); else setTimeout(() => run.end(), 9500); }
    for (const w of this.callers.values()) w.phone = null;
    this.callers.clear();
  }

  private draw(): void {
    const { law, o } = this, key = law.stars ? `${law.stars}${this.watched ? "s" : ""}` : "";
    if (key !== this.shown) { this.shown = key; this.stars.hidden = !key; this.stars.innerHTML = law.stars ? "★★★".split("").map((s, i) => `<i class="${i < law.stars ? "on" : ""}">${s}</i>`).join("") : ""; this.stars.classList.toggle("hidden-from", !!key && !this.watched); }
    for (const [id, el] of this.marks) if (!law.calls.has(id)) { el.remove(); this.marks.delete(id); }
    for (const [id, c] of law.calls) {
      const w = this.callers.get(id);
      if (!w) continue;
      let el = this.marks.get(id);
      if (!el) { el = document.createElement("div"); el.className = "law-call"; el.innerHTML = PHONE; o.stage.append(el); this.marks.set(id, el); }
      M.copy(w.c.root.position).setY(w.c.root.position.y + 2.05 * w.c.scale).project(o.camera);
      const W = o.stage.clientWidth, H = o.stage.clientHeight, behind = M.z > 1, x = behind ? (M.x > 0 ? 24 : W - 24) : Math.min(W - 24, Math.max(24, (M.x * 0.5 + 0.5) * W)), y = behind ? H * 0.4 : Math.min(H - 60, Math.max(40, (0.5 - M.y * 0.5) * H));
      el.style.transform = `translate(${Math.round(x - 17)}px, ${Math.round(y - 17)}px)`;
      el.style.setProperty("--k", `${Math.round(Math.min(1, c.t / CALL) * 360)}deg`);
    }
  }
}

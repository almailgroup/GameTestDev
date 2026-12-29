import * as THREE from "three";
import type { Input, PadButton } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import type { Crowd, Walker } from "../../playground/crowd/Crowd";
import { handIcon, handKind } from "../../playground/ui/padIcons";
import { num, obj, type ServiceSave } from "../services/save";
import { T, type Text } from "../services/text";
import { ARMS, BYE, BYE_BACK, composure, forgiven, greetFor, helloBack, helloFrom, MIND, NO_HARM, SORRY, STILL_CROSS, type Them, wayWord } from "./regard";

/**
 * The player and whoever he turns to: LT held with somebody in front of him gives X, Y and B to them
 * (a greeting, a question, sorry or goodbye); G, I and H on a keyboard; a row of buttons on a phone.
 * They stop, turn to him and answer as they are (regard.ts), with the crowd's own gestures (Manners).
 */
export interface PeopleWorld {
  stage: HTMLElement; input: Input; player: Player; crowd: Crowd; camera: THREE.Camera; save: ServiceSave;
  say: (t: Text) => string;
  /** somewhere to ask the way to: where he's going, or something by */
  bound: () => { x: number; z: number; name: Text } | null;
}
const REACH = 6, KEEP: readonly PadButton[] = ["X", "Y", "B"];
const _c = new THREE.Vector3(), _p = new THREE.Vector3();
interface Meeting { w: Walker; t: number; how: "shake" | "nose"; done: boolean; them: Them }

export class People {
  /** who he's turned to */
  who: Walker | null = null;
  /** the buttons are theirs this frame */
  on = false;
  private readonly known = new Map<number, number>();
  private readonly cross = new WeakMap<Walker, number>();
  private readonly state: { civil: number };
  private wait = 0;
  private meeting: Meeting | null = null;
  private readonly bar = document.createElement("div");
  private readonly line = document.createElement("div");
  private readonly said: { who: "you" | "them"; text: string; left: number }[] = [];
  private readonly later: { in: number; act: () => void }[] = [];
  private drawn = "";
  private told = "";

  constructor(private readonly o: PeopleWorld) {
    this.state = o.save.part({ name: "manners", fresh: () => ({ civil: 0 }), mend: raw => ({ civil: num(obj(raw).civil, 0, 0, 1e6) }) });
    this.bar.className = "people-bar"; this.bar.hidden = true;
    this.line.className = "people-said"; this.line.hidden = true; this.line.setAttribute("aria-live", "polite");
    o.stage.append(this.bar, this.line);
    this.bar.addEventListener("click", e => { const b = (e.target as HTMLElement).closest("button"); if (b && this.who) this.act(b.dataset.a as "greet" | "ask" | "sorry", this.who); });
  }

  get level(): number { return composure(this.state.civil); }

  private themOf(w: Walker): Them {
    const at = w.c.root.position, me = this.o.player.character.root.position;
    return {
      woman: w.c.params.sex === "female", elder: w.persona.elder, sociable: w.persona.social, known: this.known.get(w.seed) ?? 0, cross: this.cross.get(w) ?? 0,
      free: (w.mode === "walk" || w.mode === "stand") && !w.seat && !w.carry && !w.cup && !w.phone && !w.fleeing && !w.hold && !w.onRoad && w.persona.kind !== "jogger", far: Math.hypot(at.x - me.x, at.z - me.z),
    };
  }

  /** Whoever's most in front of the camera and near: not somebody down, fighting or running off. */
  private find(): Walker | null {
    const me = this.o.player.character.root.position;
    this.o.camera.getWorldDirection(_c); _c.y = 0; _c.normalize();
    let best: Walker | null = null, least = Infinity;
    for (const w of this.o.crowd.people) {
      // (a family out with its children, on Gergean, isn't to be stopped)
      if (w.away || w.cared || (w.mode !== "walk" && w.mode !== "stand") || w.active || w.fleeing) continue;
      const p = w.c.root.position, dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz);
      if (d > REACH || d < 0.3 || Math.abs(p.y - me.y) > 1.6) continue;
      const off = Math.acos(Math.min(1, Math.max(-1, (dx * _c.x + dz * _c.z) / d)));
      // (an arm's length off, there's no missing who's meant)
      if (off > (d < 1.6 ? 1 : 0.6)) continue;
      // (the one he's turned to stays the one, unless somebody's plainly more in front)
      const s = off * 3 + d * 0.25 - (w === this.who ? 0.5 : 0);
      if (s < least) { least = s; best = w; }
    }
    return best;
  }

  /** First thing in a frame: whose the buttons are. `free`: on his feet, with the game's controls. */
  early(real: number, free: boolean): void {
    const { input } = this.o, touch = input.lastDevice === "touch", pad = input.padValue("LT") > 0.35;
    this.who = free && !this.meeting ? this.find() : null;
    const on = !!this.who && pad;
    if (on !== this.on) { this.on = on; input.keep(on ? KEEP : []); }
    this.wait -= real;
    const w = this.who;
    if (w && this.wait <= 0) {
      const act = on && input.keptTapped("X") || input.tapped("KeyG") ? "greet" : on && input.keptTapped("Y") || input.tapped("KeyI") ? "ask" : on && input.keptTapped("B") || input.tapped("KeyH") ? "sorry" : null;
      if (act) this.act(act, w);
    }
    this.show(w && (on || input.keyHeld("KeyQ") || (touch && Math.hypot(w.c.root.position.x - this.o.player.character.root.position.x, w.c.root.position.z - this.o.player.character.root.position.z) < 3.2)) ? w : null, touch);
  }

  /** He's facing them, not squaring up to them. */
  get facing(): number | null {
    const w = this.meeting?.w ?? (this.on ? this.who : null);
    if (!w) return null;
    const p = w.c.root.position, me = this.o.player.character.root.position;
    return Math.atan2(p.x - me.x, p.z - me.z);
  }
  /** a hand's being shaken: he stands for it */
  get still(): boolean { return !!this.meeting; }

  /** a room full of people he's come into, and hasn't greeted: the greeting's to all of them (game/diwaniya; true: it's been said) */
  room: (() => boolean) | null = null;
  private act(what: "greet" | "ask" | "sorry", w: Walker): void {
    if (what === "greet" && this.room?.()) { this.wait = 1.5; return; }
    const { player, crowd } = this.o, me = player.character.root.position, at = w.c.root.position, t = this.themOf(w), mine = player.manners, theirs = crowd.mannersOf(w), luck = Math.random();
    this.wait = 1.5;
    const back = Math.atan2(me.x - at.x, me.z - at.z);
    const stop = (secs: number) => { if (t.free) { crowd.stay(w, secs, back); w.near2 = undefined; } crowd.alertTo(w, me.x, me.z, secs, 0); };
    if (what === "greet") {
      const how = greetFor(t);
      this.speak("you", helloFrom(how, t));
      this.known.set(w.seed, t.known + 1);
      if (!t.known) { this.state.civil++; this.o.save.touch(); }
      if (how === "shake" || how === "nose") {
        stop(how === "nose" ? 7 : 6);
        this.meeting = { w, t: 0, how, done: false, them: t };
      } else {
        if (how === "heart") mine.start("heart", 1.5);
        mine.nod(1.1);
        stop(2);
        this.after(0.7, () => { if (how === "heart" && !w.carry && !w.cup) theirs.start("heart", 1.4); theirs.nod(1); this.speak("them", helloBack(how, t, luck)); });
      }
      if (t.cross > 0) this.cross.set(w, Math.max(0, t.cross - 0.4));
    } else if (what === "sorry") {
      if (t.cross <= 0) { mine.start("wave", 1.1); this.speak("you", BYE); this.after(0.6, () => { theirs.nod(0.9); this.speak("them", BYE_BACK); }); return; }
      const ok = luck < forgiven(t, this.level);
      mine.start("heart", 1.6); mine.nod(1.2);
      this.speak("you", SORRY);
      this.state.civil++; this.o.save.touch();
      stop(2.2);
      this.cross.set(w, ok ? 0 : Math.max(0, t.cross - 0.3));
      if (ok) this.onForgiven?.();
      this.after(0.9, () => { if (ok) theirs.start("wave", 1); else theirs.nod(0.6); this.speak("them", ok ? NO_HARM : STILL_CROSS); });
    } else {
      const to = this.o.bound();
      mine.start("talk", 1.6);
      if (!to || t.cross > 0.5) {
        this.speak("you", T("Excuse me, may I ask you something?", "لو سمحت، ممكن سؤال؟"));
        this.after(1, () => { theirs.nod(0.6); this.speak("them", T("Sorry, I'm in a hurry", "السموحة، مستعجل")); });
        return;
      }
      const dx = to.x - at.x, dz = to.z - at.z, far = Math.hypot(dx, dz), way = wayWord(dx, dz), round = far < 950 ? `${Math.max(50, Math.round(far / 50) * 50)}` : `${(far / 1000).toFixed(far < 9500 ? 1 : 0)}`, m = far < 950;
      this.speak("you", T(`Excuse me, which way is ${to.name.en}?`, `لو سمحت، وين ${to.name.ar}؟`));
      stop(5);
      this.after(1.5, () => {
        theirs.start("point", 2.4, undefined, Math.atan2(dx, dz));
        this.speak("them", T(`${to.name.en}? That way, ${way.en}, about ${round} ${m ? "metres" : "km"}`, `${to.name.ar}؟ من هني، ${way.ar}، تقريباً ${round} ${m ? "متر" : "كيلو"}`));
        this.after(2.4, () => { mine.start("heart", 1.2); this.speak("you", T("Thank you", "مشكور")); });
      });
    }
  }

  /** Something said to him, or by him, that isn't a greeting's. */
  /** a kindness done: he's the calmer for it */
  civil(): void { this.state.civil += 2; this.o.save.touch(); }
  tell(who: "you" | "them", t: Text): void { this.speak(who, t); }
  /** they've taken his sorry */
  onForgiven: (() => void) | null = null;
  /** He's run into somebody. */
  bumped(w: Walker, hard: boolean): void {
    this.cross.set(w, Math.min(1, (this.cross.get(w) ?? 0) + (hard ? 0.8 : 0.45)));
    if (w.active) return;
    this.after(0.35, () => { if (!w.active) this.speak("them", MIND[Math.floor(Math.random() * MIND.length)]!); });
  }

  /** Once a frame of the game's time. */
  update(dt: number): void {
    for (let i = this.later.length - 1; i >= 0; i--) { const l = this.later[i]!; if ((l.in -= dt) <= 0) { this.later.splice(i, 1); l.act(); } }
    this.meet(dt);
    for (let i = this.said.length - 1; i >= 0; i--) if ((this.said[i]!.left -= dt) <= 0) this.said.splice(i, 1);
    const key = this.said.map(s => `${s.who}${s.text}`).join("|");
    if (key === this.told) return;
    this.told = key;
    this.line.hidden = !key;
    this.line.replaceChildren(...this.said.map(s => { const p = document.createElement("p"); p.className = s.who; p.dir = "auto"; p.textContent = s.text; return p; }));
  }

  /** A hand held out: they come up to him the last step, and take it. */
  private meet(dt: number): void {
    const m = this.meeting;
    if (!m) return;
    const { player, crowd } = this.o, me = player.character.root.position, at = m.w.c.root.position, d = Math.hypot(at.x - me.x, at.z - me.z);
    m.t += dt;
    if (m.w.away || m.w.active || player.active || m.t > 6 || d > ARMS + 1.5) { this.meeting = null; return; }
    const want = (m.how === "nose" ? 0.67 : 0.84) * (m.w.c.scale + player.character.scale) / 2, mine = player.manners, theirs = crowd.mannersOf(m.w);
    if (m.done) { if (m.t > (m.how === "nose" ? 3 : 2.1)) { mine.start("heart", 1.1); if (Math.random() < 0.6) theirs.start("heart", 1.2); this.meeting = null; } return; }
    if (d > want + 0.12 && m.t < 3.2) {
      if (m.w.mode === "stand" && m.w.v < 0.1 && m.t > 0.15) { const k = want / d; crowd.go(m.w, [[me.x + (at.x - me.x) * k, me.z + (at.z - me.z) * k]], 0.05, 0.85); }
      return;
    }
    const face = Math.atan2(me.x - at.x, me.z - at.z);
    crowd.stay(m.w, 5, face);
    if (d > want + 0.45) { mine.start("heart", 1.4); theirs.start("heart", 1.4); this.meeting = null; }
    else {
      const secs = m.how === "nose" ? 3 : 2.1;
      mine.start("shake", secs, m.w.c); theirs.start("shake", secs, player.character);
      if (m.how === "nose") { mine.leanIn("nose", 2.1, m.w.c); theirs.leanIn("nose", 2.1, player.character); } else { mine.nod(); theirs.nod(); }
      m.done = true; m.t = 0;
    }
    this.speak("them", helloBack(m.how, m.them, Math.random()));
  }

  private after(secs: number, act: () => void): void { this.later.push({ in: secs, act }); }
  private speak(who: "you" | "them", t: Text): void {
    const text = this.o.say(t);
    for (let i = this.said.length - 1; i >= 0; i--) if (this.said[i]!.who === who) this.said.splice(i, 1);
    this.said.push({ who, text, left: 2 + text.length * 0.05 });
  }

  private show(w: Walker | null, touch: boolean): void {
    const device = this.o.input.lastDevice, sorry = w ? (this.cross.get(w) ?? 0) > 0 : false, key = w ? `${device}|${handKind()}|${sorry}` : "";
    if (key !== this.drawn) {
      this.drawn = key;
      this.bar.hidden = !key;
      if (key) {
        const cap = (pad: string, k: string) => (device === "controller" ? handIcon(pad) : touch ? "" : `<kbd>${k}</kbd>`);
        this.bar.innerHTML = `<button type="button" data-a="greet">${cap("X", "G")}Greet</button><button type="button" data-a="ask">${cap("Y", "I")}Ask</button><button type="button" data-a="sorry">${cap("B", "H")}${sorry ? "Sorry" : "Goodbye"}</button>`;
      }
    }
    if (!w) return;
    // by them, at the height of the chest, to one side
    _p.copy(w.c.root.position).setY(w.c.root.position.y + 1.25 * w.c.scale).project(this.o.camera);
    const W = this.o.stage.clientWidth, H = this.o.stage.clientHeight, x = Math.min(W - 140, Math.max(20, (_p.x * 0.5 + 0.5) * W + 46)), y = Math.min(H - 150, Math.max(70, (0.5 - _p.y * 0.5) * H));
    this.bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}

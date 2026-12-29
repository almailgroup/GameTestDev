import type { Controls } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import { newContact, type Vehicle } from "../../engine/vehicle/Vehicle";
import type { CityLife } from "../../playground/crowd/CityLife";
import { num, obj, type ServiceSave } from "../services/save";
import { join, kd, T, type Text } from "../services/text";
import { LEARNER, Skills, type SkillState } from "./skills";
import type { Vitals } from "./vitals";

/**
 * The small things of a day: a karak from a stall's hatch or a coffee at a café's till, carried about and
 * sipped; the manners of a mosque (walking, hands to himself); and getting better at driving by driving.
 */
export interface DayWorld {
  player: Player;
  vitals: Vitals;
  life: CityLife | null;
  save: ServiceSave;
  toast: (t: string) => void;
  /** null: paid */
  pay: (what: Text, fils: number) => Text | null;
  say: (t: Text) => string;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  /** it's a cup he has in his hand */
  cup: () => void;
  /** the doors near by: what kind of building each is of */
  doors: (x: number, z: number, r: number) => { kind: string; nx: number; nz: number; x: number; z: number }[];
}
export interface DayNow { free: boolean; /** the building he's in, or null */ building: string | null; till: { x: number; z: number; shop: string | null } | null }

const KARAK = T("Karak", "كرك"), LATTE = T("Spanish latte", "سبانش لاتيه");
/** in front of a mosque's doors this far, its courtyard */
const YARD = 9;

export class Everyday {
  readonly skills: Skills;
  /** he's in a mosque, or in its courtyard */
  mosque = false;
  private lookIn = 0;
  private hot = true;
  private told = false;
  private wasIn = false;

  constructor(private readonly o: DayWorld) {
    this.skills = new Skills(o.save.part<SkillState>({ name: "skills", fresh: LEARNER, mend: raw => { const b = obj(raw); return { road: num(b.road, 0, 0, 400), sand: num(b.sand, 0, 0, 400) }; } }));
    o.player.onSip = () => { o.vitals.drink(12, this.hot ? 0 : 10); if (this.hot) o.vitals.s.breath = Math.min(o.vitals.most, o.vitals.s.breath + 15); };
  }

  update(real: number, n: DayNow): void {
    if ((this.lookIn -= real) > 0) return;
    this.lookIn = 0.4;
    const { player, life, prompt } = this.o, p = player.character.root.position;
    this.mosque = n.building === "mosque" || (n.building === null && this.o.doors(p.x, p.z, YARD).some(d => d.kind === "mosque" && (p.x - d.x) * d.nx + (p.z - d.z) * d.nz > -0.5));
    if (this.mosque && !this.wasIn && !this.told) { this.told = true; this.o.toast("In a mosque he walks, and keeps his hands to himself"); }
    this.wasIn = this.mosque;
    const hatch = n.free && n.building === null && player.cupLeft < 1 ? life?.hatch(p.x, p.y, p.z) ?? null : null, cafe = n.free && player.cupLeft < 1 && n.till?.shop === "cafe" ? n.till : null, at = hatch ?? cafe;
    if (!at) { prompt("cup", null); return; }
    const what = hatch ? KARAK : LATTE, fils = hatch ? 250 : 1750;
    prompt("cup", {
      text: join(what, T(", ", "، "), kd(fils)), at: () => at, r: 2.4,
      act: () => {
        if (player.manners.busy || player.phoneOut) return;
        const no = this.o.pay(what, fils);
        if (no) { this.o.toast(this.o.say(no)); return; }
        prompt("cup", null);
        this.hot = !!hatch;
        player.manners.start("give", 1.1);
        this.owed = 1.2;
      },
    });
  }
  /** the cup's handed over a moment after the card's shown */
  private owed = 0;
  step(dt: number): void {
    if (this.owed > 0 && (this.owed -= dt) <= 0 && this.o.player.takeCup(4)) this.o.cup();
  }

  /** What isn't done in a mosque is taken out of what's asked. */
  hold(ctl: Controls): void {
    if (!this.mosque) return;
    ctl.sprint = ctl.dash = ctl.punch = false; ctl.aim = 0;
    const m = Math.hypot(ctl.moveX, ctl.moveY);
    if (m > 0.7) { ctl.moveX *= 0.7 / m; ctl.moveY *= 0.7 / m; }
  }

  /** Each frame at the wheel. */
  drive(dt: number, v: Vehicle, hit: boolean): void {
    let sand = 0, on = 0, slide = 0;
    for (let i = 0; i < v.spec.wheels.length; i++) { const c = v.contact(i, this.under); if (!c.on) continue; on++; if (c.ground === "sand" || c.ground === "dune" || c.ground === "dirt") sand++; slide = Math.max(slide, c.slide); }
    const soft = sand * 2 > on, s = this.skills;
    s.drive(on ? dt : 0, Math.abs(v.forwardSpeed), soft, slide, hit);
    v.skill = s.hold(soft);
    if (s.up) { this.o.toast(s.up === "sand" ? `Better on sand: level ${s.sand} of 5` : `Better at the wheel: level ${s.road} of 5`); this.o.save.touch(); }
    if ((this.saveIn -= dt) <= 0) { this.saveIn = 10; this.o.save.touch(); }
  }
  private readonly under = newContact();
  private saveIn = 10;
}

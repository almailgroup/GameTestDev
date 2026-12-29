import "./body.css";
import type * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import type { Food } from "../services/energy";
import { num, obj, type ServiceSave } from "../services/save";
import { BodyHud } from "./BodyHud";
import { onWheel, Pocket, type PocketId, POCKETS, POCKETS_FRESH, type PocketState, ROOM } from "./pocket";
import { FRESH, type Effort, Vitals, type VitalsState } from "./vitals";

/**
 * The player's body in the running game: what he's doing and where he is, told to his vitals once a
 * frame; what being out of breath keeps him from; the pockets on the D-pad's left (X, or the Pocket
 * button); and what of it is shown. Kept with the phone's services, in the same save.
 */
export interface BodyWorld {
  stage: HTMLElement;
  input: Input;
  save: ServiceSave;
  toast: (t: string) => void;
  /** °C now */
  temp: () => number;
  /** the way to the sun (y: how high), and how much of it the sky lets through, 0 … 1 */
  sun: () => THREE.Vector3;
  open: () => number;
  /** how far to something solid that way, m, or null */
  cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null;
  /** a sip of the cup he's carrying about; false: he has none */
  sip: () => boolean;
  /** the hand to the mouth with it; false if he can't just now */
  taste: (what: "water" | "snack") => boolean;
}
export interface BodyNow {
  /** his head, for whether the sun's on it */
  head: THREE.Vector3;
  /** m/s over the ground */
  speed: number;
  sprinting: boolean;
  running: boolean;
  swimming: boolean;
  sitting: boolean;
  /** at the wheel, or carried in something */
  carried: boolean;
  indoors: boolean;
  /** on his feet with the game's controls: the pockets can be reached */
  free: boolean;
}

/** how much each is good for: water, food, coolness */
const GOOD: Record<Food, [water: number, food: number, cold: number]> = { drink: [40, 4, 12], snack: [6, 30, 0], meal: [20, 75, 0] };
/** what each kind of shop sells of it, and for how much, fils */
const SOLD: Record<string, readonly PocketId[]> = { baqala: ["water", "snack"], coop: ["water", "snack", "plaster"], pharmacy: ["water", "plaster"], cafe: ["water", "snack"], bakery: ["snack"], restaurant: ["water"] };
const PRICE: Record<PocketId, number> = { water: 100, snack: 250, plaster: 500, cap: 2000 };
/** held this long, the button opens the wheel, s */
const HOLD = 0.22;
/** how often the shade's looked for, s */
const LOOK = 0.25;

export class BodyLife {
  readonly vitals: Vitals;
  readonly pocket: Pocket;
  readonly hud: BodyHud;
  private held = -1;
  private wheel: number | null = null;
  private waits = false;
  private shade = 0;
  private lookIn = 0;
  private saveIn = 5;
  private wanted: string | null = null;

  constructor(private readonly o: BodyWorld) {
    this.vitals = new Vitals(o.save.part<VitalsState>({
      name: "body", fresh: () => ({ ...FRESH }),
      mend: raw => { const b = obj(raw), of = (k: keyof VitalsState, max = 100) => num(b[k], FRESH[k], 0, max); return { health: of("health"), breath: of("breath"), water: of("water"), food: of("food"), heat: of("heat"), fed: of("fed", 900), stride: of("stride", 400) }; },
    }));
    this.pocket = new Pocket(o.save.part<PocketState>({
      name: "pockets", fresh: POCKETS_FRESH,
      mend: raw => {
        const b = obj(raw), n = obj(b.n), f = POCKETS_FRESH();
        for (const k of POCKETS) f.n[k] = Math.floor(num(n[k], f.n[k], 0, ROOM[k]));
        return { n: f.n, hand: POCKETS.find(k => k === b.hand) ?? "water", shaded: b.shaded === true };
      },
    }));
    this.hud = new BodyHud(o.stage, id => { this.choose(id); this.close(); });
  }

  /** the wheel's up: the right stick is its, not the camera's */
  get picking(): boolean { return this.wheel !== null; }

  /** Something eaten or drunk, wherever it came from (energy.ts tells it). */
  had(what: Food): void { const [w, f, c] = GOOD[what]; this.vitals.drink(w, c); this.vitals.eat(f, what === "meal"); }

  /** What a till sells that he's short of, and what it comes to (fils); null: nothing. */
  short(shop: string | null): { n: Partial<Record<PocketId, number>>; fils: number } | null {
    const n: Partial<Record<PocketId, number>> = {};
    let fils = 0;
    for (const k of SOLD[shop ?? ""] ?? []) { const m = ROOM[k] - this.pocket.has(k); if (m > 0) { n[k] = m; fils += m * PRICE[k]; } }
    return fils ? { n, fils } : null;
  }
  fill(n: Partial<Record<PocketId, number>>): void { for (const k of POCKETS) if (n[k]) this.pocket.put(k, n[k]); this.o.save.touch(); }

  /** What he can't do just now is taken out of what's asked; before the player's told. */
  hold(ctl: Controls): void {
    if (!this.vitals.canSprint) ctl.dash = false;
    if (this.picking) ctl.lookX = ctl.lookY = 0;
  }

  /** `dt`: the game's time, 0 while it waits; `real`: the clock's. */
  update(dt: number, real: number, n: BodyNow, show: boolean): void {
    this.reach(real, n.free);
    if (dt > 0) {
      if ((this.lookIn -= dt) <= 0) { this.lookIn = LOOK; this.shade = this.sunOn(n); }
      const effort: Effort = n.carried || n.sitting ? "sit" : n.swimming ? (n.sprinting || n.running ? "crawl" : "swim")
        : n.speed < 0.3 ? "still" : n.sprinting && n.speed > 3 ? "sprint" : n.running && n.speed > 2 ? "run" : "walk", gone = n.speed * dt;
      this.vitals.step(dt, {
        effort, temp: this.o.temp(), sun: this.shade * (this.pocket.s.shaded ? 0.6 : 1), cool: n.indoors || n.carried, wet: n.swimming,
        ran: effort === "sprint" || effort === "run" ? gone : 0, swam: n.swimming ? gone : 0,
      });
      if ((this.saveIn -= dt) <= 0) { this.saveIn = 5; this.o.save.touch(); }
      const want = this.vitals.want;
      if (want !== this.wanted) {
        this.wanted = want;
        if (want && show) this.o.toast(want === "water" ? "You're thirsty: a drink, and you'll last longer" : want === "shade" ? "It's too hot out here: find some shade or a cool room" : "You're hungry: something to eat would help");
      }
    }
    this.hud.draw(this.vitals, this.pocket, show, this.wheel === null ? null : POCKETS[this.wheel]!);
  }

  /** 0 … 1: how much of the sun is on him */
  private sunOn(n: BodyNow): number {
    const d = this.o.sun();
    if (n.indoors || n.carried || d.y < 0.05) return 0;
    return this.o.cast(n.head, d, 60) === null ? Math.min(1, d.y * 2.5) * this.o.open() : 0;
  }

  /** The button, tapped or held; and the wheel while it's up. */
  private reach(real: number, free: boolean): void {
    const { input } = this.o, down = input.padHeld("Left") || input.keyHeld("KeyX");
    if (!free) { this.held = -1; this.close(); return; }
    for (let i = 0; i < POCKETS.length; i++) if (input.tapped(`Digit${i + 1}`) && !input.tappedShift(`Digit${i + 1}`)) { this.choose(POCKETS[i]!); this.use(); }
    if (down) {
      if (this.held < 0) { if (input.padTapped("Left") || input.tapped("KeyX")) this.held = 0; else return; } else this.held += real;
      if (this.held > HOLD && this.wheel === null) this.wheel = POCKETS.indexOf(this.pocket.s.hand);
      if (this.wheel !== null) { const s = input.padStick("R"), at = onWheel(s.x, s.y, POCKETS.length); if (at !== null) this.wheel = at; }
      return;
    }
    if (this.held < 0) return;
    this.held = -1;
    if (this.wheel === null) this.use();
    // (a thumb lets go of the button to pick: the wheel waits for it, or for the button again)
    else if (input.lastDevice === "touch" && !this.waits) this.waits = true;
    else { this.choose(POCKETS[this.wheel]!); this.close(); }
  }
  private choose(id: PocketId): void { this.pocket.pick(id); this.o.save.touch(); }
  private close(): void { this.wheel = null; this.waits = false; }

  private use(): void {
    // (a cup in his hand already: a sip of that)
    if (this.o.sip()) return;
    const { pocket, vitals } = this, id = pocket.s.hand;
    if (id === "plaster" && vitals.s.health >= 100) { this.o.toast("You're not hurt"); return; }
    if (id === "water" && vitals.s.water >= 98 && vitals.s.heat < 5) { this.o.toast("You're not thirsty"); return; }
    // (first a hand free for it: nothing's gone from the pocket till then)
    if ((id === "water" || id === "snack") && pocket.has(id) > 0 && !this.o.taste(id)) return;
    if (!pocket.use()) { this.o.toast({ water: "No water left: the co-op has some", snack: "Nothing to eat left", plaster: "No bandages left", cap: "No cap" }[id]); return; }
    if (id === "water") this.had("drink"); else if (id === "snack") this.had("snack"); else if (id === "plaster") vitals.heal(45);
    else this.o.toast(pocket.s.shaded ? "Cap on: the sun's easier to bear" : "Cap off");
    this.o.save.touch();
  }
}

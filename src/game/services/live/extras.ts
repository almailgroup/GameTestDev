import { SEAT } from "../../../engine/character/seat";
import type { CityLife, Hall, Task } from "../../../playground/crowd/CityLife";
import type { Crowd } from "../../../playground/crowd/Crowd";
import type { FootMap } from "../../../playground/crowd/footmap";
import { airside } from "../../../world/real/airfield/airside";
import type { Spot } from "../world";

/**
 * People with a part to play for a while: a rider with a bag, friends round a fire, a concert's crowd.
 * They're the crowd's own, borrowed from those who aren't out just now (CityLife leaves whoever has a
 * task of ours be, as it does someone behind a counter), and given back as they're done with. The
 * city's own life may still take one back (you've gone a long way at once): they're simply gone then.
 */
/** dressed as people are where? (without it, as they are about the place itself: hard hats, out by the works) */
type Dress = Parameters<Crowd["place"]>[5];
type Walker = Crowd["people"][number];
/** the clip a seat's sat in with */

export class Extra {
  constructor(readonly w: Walker, private readonly task: object, private readonly crowd: Crowd) {}
  /** still ours, and on their feet */
  get here(): boolean { return this.w.task === this.task && !this.w.away; }
  get busy(): boolean { return this.crowd.busy(this.w); }
  get x(): number { return this.w.c.root.position.x; }
  get z(): number { return this.w.c.root.position.z; }

  /** Walk there, round what's in the way; false: there's no way. They stand there after, facing `face`. (Briskly: somebody's waiting.) */
  walk(to: Spot, foot: Pick<FootMap, "path">, face = this.w.heading): boolean {
    const way = foot.path(this.x, this.z, to.x, to.z, { r: 0.27, reach: 12 });
    Object.assign(this.task, { slot: [to.x, to.z], face });
    if (!way) return false;
    this.crowd.go(this.w, way, 0.5, 1.25);
    return true;
  }
  stand(face?: number): void { this.crowd.stay(this.w, 1e8, face, [this.x, this.z], 0.6); }
  sit(face: number): void { if (!this.crowd.sit(this.w, 1e8, face, SEAT)) this.stand(face); }
  /** Through a building's rooms by the points of `way`, one after another, on its real floor; then `done`. */
  through(way: readonly (readonly [number, number])[], hall: Hall, done: () => void): void {
    const t = this.task as Task, w = this.w;
    let k = 0;
    t.hall = hall;
    t.next = () => {
      const q = way[k++];
      if (q) { t.slot = [q[0], q[1]]; this.crowd.through(w, q[0], q[1], true); return true; }
      t.next = undefined;
      this.crowd.stay(w, 1e8, undefined, undefined);
      w.floored = true;
      done();
      return true;
    };
    t.next();
  }
  /** Along a way on the street, then `done`. */
  along(way: readonly (readonly [number, number])[], near: number, ease: number, done: () => void): void {
    const t = this.task as Task;
    t.hall = undefined;
    t.next = () => { t.next = undefined; this.crowd.stay(this.w, 1e8); done(); return true; };
    this.crowd.go(this.w, way, near, ease);
  }
  /** On whatever floor's under them there: out of the city's own ways. */
  within(hall: Hall | undefined, next?: () => boolean): void { const t = this.task as Task; t.hall = hall; t.next = next; if (hall) this.w.floored = true; }
  /** holding something out, or taking it */
  give(): void { this.crowd.mannersOf(this.w).start("give", 1.3); }
  /** Done with, where they are: they're the city's again, and go about their own affairs from there. */
  release(): void { if (this.w.task === this.task) this.w.task = undefined; }
  /** They're gone. */
  leave(): void { if (this.w.task === this.task) { this.w.task = undefined; this.w.carry = null; if (!this.w.away) this.crowd.park(this.w); } }
}

export class Extras {
  constructor(private readonly crowd: Crowd, private readonly floorAt: (x: number, z: number) => number, private readonly lend: CityLife["lend"] = () => null) {}

  /** Somebody to stand at a place (null: there's nobody to be had; ask again). `men`, `women`: only a man will do, or only a woman. */
  come(at: Spot, face: number, o: { carry?: "bag" | null; men?: boolean; women?: boolean; as?: Dress } = {}): Extra | null {
    const { crowd } = this;
    // (nobody comes in at the airfield's fence: they wait till you're out of it)
    if (airside(at.x, at.z)) return null;
    const fits = (p: Walker) => p.persona.kind !== "jogger" && (!o.men || p.c.params.sex !== "female") && (!o.women || p.c.params.sex === "female");
    // (of those at home; in a busy street nobody is: then somebody from round the corner)
    const w = crowd.people.find(p => p.away && !p.task && p.mode !== "held" && p.mode !== "lineup" && fits(p)) ?? this.lend(fits);
    if (!w) return null;
    const floor = this.floorAt(at.x, at.z), y = crowd.ground?.(at.x, at.z, floor + 1.2, 2.5)?.y ?? floor;
    crowd.place(w, at.x, at.z, face, y, o.as);
    // (as somebody behind a counter's kept: at a place of no one's, which has them on its list so that nobody takes them for spare)
    const place = { h: { kind: "chat", x: at.x, y: 0, z: at.z, heading: face, r: 1, room: 1 }, what: "chat", who: [w], checked: true, ok: true, x: at.x, z: at.z, let: -99, inside: 0, turnAt: 0, failed: 0, later: 0 };
    const task = { kind: "serve", at: place, until: Infinity, slot: [at.x, at.z], face };
    w.task = task as never;
    w.carry = o.carry ?? null;
    // (what they carry is their manners' to hold: a stranger who has greeted nobody yet has none)
    if (o.carry) { w.bagHue = 0.1; crowd.mannersOf(w); }
    const e = new Extra(w, task, crowd);
    e.stand(face);
    return e;
  }
}

/**
 * What somebody driving does besides steering, for the seated pose to show (DriverBody.ts `Driving`):
 * where they look (into the turn; at the mirrors now and then, the careful more often; at the mirror
 * and over the shoulder on the side they've signalled to, before they move; round over the shoulder
 * reversing), how the body goes with the car (thrown forward braking, pressed back pulling away,
 * out of a bend: from the car's own accelerations), and what the right hand leaves the wheel for
 * (the horn; the lever between the seats, pulling away from rest and stopping for a while).
 *
 * Whose wheel it is shows (`Sitter`, from persona.ts): the hurried and the timid sit forward over
 * it, the proud and the easy lie back against the door or the armrest; only some put the car out of
 * gear at a light; the careful check their mirrors more.
 *
 * The same for the traffic's drivers (TrafficCabs.ts) and the player (Drive.ts). Plain numbers in
 * and out, eased so nothing about it is sudden; nothing is made per call.
 */

export interface WheelNow {
  /** the steering, −1 … 1 (+ left) */
  steer: number;
  /** m/s; and going backwards */
  speed: number;
  reverse?: boolean;
  /** how it's speeding up (+) or slowing, and pulled toward its left in a bend, m/s² */
  accel: number;
  side: number;
  /** the indicator: 1 left, −1 right, 0 off (hazards: 0) */
  indicator?: number;
  /** the horn's sounding; the headlamps are being flashed; the lever's in the hand (the handbrake on, a gear being chosen) */
  horn?: boolean;
  flash?: boolean;
  lever?: boolean;
  /** somebody in the car is talking to them: where that is (radians, + left), or null */
  talker?: number | null;
}

/** Who's at the wheel, as much of them as shows in how they sit (persona.ts's numbers, 0 … 1). */
export interface Sitter { careful: number; bold: number; hurry: number; heavy: number }

/** a value going to where it's wanted as a damped spring does: no jump in it or in its speed */
class Eased {
  x = 0; v = 0;
  to(want: number, w: number, dt: number): number {
    // (critically damped, worked forwards from where it's going: steady at any frame time)
    const k = 1 / (1 + 2 * w * dt + w * w * dt * dt);
    this.v = (this.v + w * w * (want - this.x) * dt) * k;
    return (this.x += this.v * dt);
  }
  set(x: number): void { this.x = x; this.v = 0; }
}

export class AtTheWheel {
  /** the head's turn (radians, + left) and how far it's tipped down; the shoulders' turn with it */
  look = 0;
  nod = 0;
  twist = 0;
  /** the upper body's lean, radians: toward the car's left, and forward */
  leanX = 0;
  leanY = 0;
  /** the right hand on the horn, on the lever; the left's fingers out to the stalk; 0 … 1 each */
  horn = 0;
  shift = 0;
  flash = 0;
  private readonly head = new Eased();
  private readonly chin = new Eased();
  private readonly turn = new Eased();
  private readonly sway = new Eased();
  private readonly pitch = new Eased();
  private readonly hub = new Eased();
  private readonly stick = new Eased();
  private readonly stalk = new Eased();
  /** how they sit with nothing happening: toward the car's left, and forward, radians */
  private sitX = 0;
  private sitY = 0;
  /** they take the lever standing at a light and pulling away again (not everybody does) */
  private levers = true;
  /** how smartly the hand goes to the horn */
  private smart = 22;
  private careful = 0.5;
  /** a glance: where, how long it's got left, and when the next one is due */
  private glance = 0;
  private glanceNod = 0;
  private glanceT = 0;
  private next = 4;
  private signalled = 0;
  private moved = true;
  private leverT = 0;
  private stood = 0;
  private dice: number;

  /**
   * `who`: the person (persona.ts), or only how careful they are, 0 … 1 (how often they check their
   * mirrors): then they sit straight and use the lever, as the player does.
   */
  constructor(seed = 1, who: number | Sitter = 0.5) { this.dice = 0; this.reset(seed, who); }

  /** Somebody else at this wheel now. */
  reset(seed: number, who: number | Sitter): void {
    this.dice = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
    if (typeof who === "number") { this.careful = who; this.sitX = this.sitY = 0; this.levers = true; this.smart = 22; }
    else {
      this.careful = who.careful;
      // (forward over the wheel: in a hurry, or not sure of themselves; back and to one side: at their ease.
      // Never back past upright: the seat's there)
      const fwd = 0.075 * who.hurry + 0.06 * (1 - who.bold) * who.careful - 0.03, ease = (1 - who.hurry) * (0.35 + 0.5 * who.bold + 0.25 * who.heavy);
      this.sitY = Math.max(0, fwd + 0.025 * (this.luck() - 0.5));
      this.sitX = ease > 0.45 ? (this.luck() < 0.6 ? 1 : -1) * 0.07 * Math.min(1, (ease - 0.45) / 0.35) : 0;
      this.levers = this.luck() < 0.15 + 0.55 * who.careful;
      this.smart = 12 + 6 * who.hurry;
    }
    for (const e of [this.head, this.chin, this.turn, this.hub, this.stick, this.stalk]) e.set(0);
    this.sway.set(this.sitX); this.pitch.set(this.sitY);
    this.look = this.nod = this.twist = this.horn = this.shift = this.flash = 0;
    this.leanX = this.sitX; this.leanY = this.sitY;
    this.glanceT = 0; this.signalled = 0; this.moved = true; this.leverT = 0; this.stood = 0;
    this.next = 2 + this.luck() * 8;
  }

  private luck(): number {
    let t = (this.dice = (this.dice + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  update(dt: number, n: WheelNow): void {
    if (!(dt > 0)) return;
    if (dt > 0.1) dt = 0.1;
    const ind = n.indicator ?? 0;
    // a glance: at the side they've just signalled to (the mirror, the shoulder), else at a mirror now and then
    if (ind !== this.signalled) {
      this.signalled = ind;
      if (ind && !n.reverse) { this.glance = ind > 0 ? 0.62 + this.luck() * 0.3 : -(0.72 + this.luck() * 0.3); this.glanceNod = 0; this.glanceT = 0.55 + this.luck() * 0.35; }
    }
    if (this.glanceT > 0) this.glanceT -= dt;
    else if ((this.next -= dt) <= 0) {
      // (the careful every few seconds, the careless hardly at all; not in the middle of a turn)
      this.next = (4 + this.luck() * 9) * (1.7 - 1.2 * this.careful);
      if (Math.abs(n.steer) < 0.25 && n.speed > 2) {
        const r = this.luck();
        // (the one in the middle, up and to the right; the door's; the far door's)
        if (r < 0.5) { this.glance = -0.38; this.glanceNod = -0.1; } else if (r < 0.8) { this.glance = 0.6; this.glanceNod = 0.05; } else { this.glance = -0.78; this.glanceNod = 0.05; }
        this.glanceT = 0.45 + this.luck() * 0.4;
      }
    }
    // where the head's wanted: into the turn; round over the right shoulder going backwards; at whoever's talking, a moment
    let want = n.steer * (n.speed > 1 ? 0.34 : 0.2), nod = 0, twist = 0;
    if (n.reverse && n.speed > 0.3) { want = -1.05; twist = -0.4; }
    else if (this.glanceT > 0) { want = this.glance; nod = this.glanceNod; twist = this.glance * 0.12; }
    else if (n.talker != null && Math.abs(n.steer) < 0.3) want += Math.max(-0.4, Math.min(0.4, n.talker * 0.45));
    this.look = this.head.to(want, 7.5, dt);
    this.nod = this.chin.to(nod, 7.5, dt);
    this.twist = this.turn.to(twist, 5, dt);
    // the body with the car: out of the bend, forward under the brakes, back into the seat pulling away
    const side = n.side > 6 ? 6 : n.side < -6 ? -6 : n.side, acc = n.accel > 5 ? 5 : n.accel < -9 ? -9 : n.accel;
    // (sat as they sit, the further over the less the car moves them; looking round to back up, off the seat's side)
    const sat = n.reverse && n.speed > 0.3 ? 0.3 : 1;
    this.leanX = this.sway.to(this.sitX * sat - side * 0.013, 6, dt);
    this.leanY = this.pitch.to(this.sitY * sat + (acc < 0 ? -acc * 0.012 : -acc * 0.006), 6, dt);
    // the horn: the hand's there smartly, and back after (a hand's weight in it: it sets off and arrives, no
    // faster in its first frame than its second. It went 9 cm in one, for the traffic's drivers)
    this.horn = this.hub.to(n.horn ? 1 : 0, n.horn ? this.smart : 10, dt);
    this.flash = this.stalk.to(n.flash ? 1 : 0, 16, dt);
    // the lever: held; pulling away from rest; standing a good while (into neutral, the handbrake), who does that
    if (n.speed < 0.3) { this.stood += dt; if (this.moved && this.stood > 2.5 + 3 * this.careful) { this.moved = false; if (this.levers) this.leverT = 0.9; } }
    else { if (!this.moved && this.stood > 1.5 && this.levers) this.leverT = 0.8; this.moved = true; this.stood = 0; }
    if (this.leverT > 0) this.leverT -= dt;
    const lever = n.lever || this.leverT > 0 ? 1 : 0;
    this.shift = this.stick.to(lever, 9, dt);
    if (this.shift < 0.002 && !lever) { this.stick.set(0); this.shift = 0; }
    if (this.horn < 0.002 && !n.horn) { this.hub.set(0); this.horn = 0; }
    if (this.flash < 0.002 && !n.flash) { this.stalk.set(0); this.flash = 0; }
    if (this.horn > 1) this.horn = 1; if (this.shift > 1) this.shift = 1; if (this.flash > 1) this.flash = 1;
  }
}

import type { GroundProbe } from "../../engine/animation/FootIK";
import * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import type { Character } from "../../engine/character/Character";
import { playerStyle, playerWears } from "../../engine/character/people/player";
import { lookOf } from "./look";
import { Others, type HelmOf } from "./others";
import { PlayersHud, playersCard, type Listed } from "./PlayersHud";
import { OnlineSession } from "./session";
import { play, theAccount } from "./shared";
import { MODE, nameHash, type Told } from "./wire";

export interface PlayingOptions {
  scene: THREE.Scene; stage: HTMLElement; assets: CharacterAssets; phone: boolean; say: (t: string) => void;
  body: () => Character; /** the ground under somebody's feet or wheels */ ground: GroundProbe;
  car: () => { name: string; variant: number; pos: THREE.Vector3; rot: THREE.Quaternion; steer: number; lamps: number } | null;
  /** in a plane or a boat: where, and as what (`as`: what the others see it by) */
  away: () => { x: number; y: number; z: number; as?: Partial<Told> | null } | null;
  /** the boat a mate's at the helm of */ helm?: HelmOf; /** a mate's horn, there */ horn?: (x: number, z: number) => void;
}

/** Playing online, if that's what was chosen (null: solo): the session, the others as they're seen, and who they are. */
export function startPlaying(o: PlayingOptions): Playing | null { return play.online && play.address ? new Playing(o) : null; }

export class Playing {
  readonly session: OnlineSession; readonly others: Others; readonly hud: PlayersHud;
  private readonly was = new THREE.Vector3(NaN, 0, 0); private readonly v = new THREE.Vector3(); private readonly at = new THREE.Vector3();
  constructor(private readonly o: PlayingOptions) {
    const { account } = theAccount();
    this.session = new OnlineSession({ address: play.address, pass: async () => play.pass ?? account.pass(), look: () => lookOf(playerWears(), playerStyle()), say: o.say });
    this.others = new Others({ ...o, session: this.session, driving: () => !!o.car() }); this.hud = new PlayersHud(o.stage, this.session, () => this.listed());
    addEventListener("pagehide", () => this.session.leave());
  }
  private get name(): string { return theAccount().account.name || "You"; }
  private listed(): Listed[] {
    const at = new Map(this.others.places.map(p => [p.id, p]));
    return [{ name: this.name, ping: this.session.ping, far: 0, you: true }, ...[...this.session.mates.values()].map(m => { const p = at.get(m.id); return { name: m.name, ping: m.ping, far: p ? Math.hypot(p.x - this.at.x, p.z - this.at.z) : null }; }).sort((a, b) => (a.far ?? 1e9) - (b.far ?? 1e9))];
  }
  card(): HTMLElement | null { return this.session.where === "in" ? playersCard(this.listed(), this.session.most) : null; }

  /** Once a frame, after everything's moved. `hidden`: something's over the picture. */
  update(dt: number, camera: THREE.PerspectiveCamera, hidden: boolean): void {
    const c = this.o.body(), car = this.o.car(), away = car ? null : this.o.away(), as = away?.as ?? null, p = car?.pos ?? away ?? c.root.position;
    this.at.set(p.x, p.y, p.z);
    if (dt > 0) { const k = 1 - Math.exp(-dt * 14); if (Number.isNaN(this.was.x) || this.was.distanceTo(this.at) > 20) this.v.set(0, 0, 0); else { this.v.x += ((this.at.x - this.was.x) / dt - this.v.x) * k; this.v.y += ((this.at.y - this.was.y) / dt - this.v.y) * k; this.v.z += ((this.at.z - this.was.z) / dt - this.v.z) * k; } this.was.copy(this.at); }
    this.session.update((): Told => { const q = car?.rot ?? c.root.quaternion; return { mode: car ? MODE.car : away ? MODE.away : MODE.foot, lamps: car?.lamps ?? 0, steer: car?.steer ?? 0, variant: car?.variant ?? 0, x: this.at.x, y: this.at.y, z: this.at.z, q: [q.x, q.y, q.z, q.w], v: [this.v.x, this.v.y, this.v.z], at: car ? 0 : c.playingAt, what: nameHash(car?.name ?? c.playing), clock: 0, ...as }; });
    this.others.update(dt, camera, hidden); this.hud.update(hidden);
  }
}

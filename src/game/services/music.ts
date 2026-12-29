import { obj, str } from "./save";
import { Service, type Shared } from "./service";
import { T, type Text } from "./text";

/**
 * The radio: three stations of our own, playing on whether anybody listens or not, so that turning
 * one on is joining it part-way, and turning it off and on again an hour later finds it an hour on.
 * It plays out of the phone in your hand, or the car's speakers once you're in one, and goes quiet
 * while somebody's talking to you. The pieces are all CC0; public/assets/audio/CREDITS.md has where
 * each is from.
 */
export interface Track { file: string; title: Text; by: string; secs: number }
export interface Station { id: string; name: Text; line: Text; accent: string; tracks: readonly Track[] }

const K = (file: string, secs: number, en: string, ar: string, by: string): Track => ({ file, secs, title: T(en, ar), by });
export const STATIONS: readonly Station[] = [
  { id: "sea", name: T("Hawa Al-Bahar", "هوا البحر"), line: T("Easy, by the water", "رايقة، على البحر"), accent: "#2F9BC1", tracks: [
    K("radio-fire", 64.0, "A Small Fire Will Do", "نار صغيرة تكفي", "Trex0n"), K("radio-barque", 168.0, "Boat on the Lake", "قارب بالبحيرة", "Komiku"), K("radio-cider", 168.0, "Apple Cider", "عصير تفاح", "Zane Little Music"),
  ] },
  { id: "desert", name: T("Darb Al-Barr", "درب البر"), line: T("For the long road out", "للطريج الطويل"), accent: "#D08A3A", tracks: [
    K("radio-darbuka", 168.0, "Darbuka Delight", "طبلة", "Adiutorium"), K("radio-desert", 168.0, "A Desert", "صحراء", "Komiku"), K("radio-plains", 168.0, "Caught in the Desert Plains", "بوسط البر", "Tozan"), K("radio-loop", 64.0, "Desert Loop", "لفة بالبر", "iamoneabe"),
  ] },
  { id: "night", name: T("Layl Al-Deera", "ليل الديرة"), line: T("Late, with the lights on", "آخر الليل والأنوار مفتوحة"), accent: "#7A6BD8", tracks: [
    K("radio-lofi", 86.9, "Lofi Again", "لوفاي", "omfgdude"), K("radio-lights", 168.0, "Lights at Night", "أنوار الليل", "Tsorthan Grove"), K("radio-chill", 125.0, "Chill", "رواق", "omfgdude"),
  ] },
];
/** a game minute's this many real seconds (a day's 48 real minutes) */
const REAL = 2;
/** a break between pieces, s; and how loud it is while somebody's talking (of the phone's own volume, which is the game's) */
const GAP = 2, UNDER = 0.22;

export class Music extends Service {
  private readonly saved: { station: string; on: boolean };
  private told = "";

  constructor(s: Shared, /** is somebody talking to them? */ private readonly talking: () => boolean) {
    super(s);
    // (a new visit begins quiet, on the station last heard)
    this.saved = s.save.part({ name: "music", fresh: () => ({ station: STATIONS[0]!.id, on: false }), mend: raw => { const o = obj(raw); const id = str(o.station, ""); return { station: STATIONS.some(x => x.id === id) ? id : STATIONS[0]!.id, on: false }; } });
  }

  get on(): boolean { return this.saved.on; }
  get station(): Station { return STATIONS.find(x => x.id === this.saved.station)!; }

  /** What a station's playing now, and how far into it, s. */
  playing(id = this.saved.station): { track: Track; at: number } {
    const { tracks } = STATIONS.find(x => x.id === id)!, all = tracks.reduce((n, t) => n + t.secs + GAP, 0);
    let t = (((this.s.clock.now * REAL + this.drift) % all) + all) % all;
    for (const k of tracks) { if (t < k.secs + GAP) return { track: k, at: Math.min(t, k.secs) }; t -= k.secs + GAP; }
    return { track: tracks[0]!, at: 0 };
  }

  play(id: string = this.saved.station): void { if (!STATIONS.some(x => x.id === id)) return; this.saved.station = id; this.saved.on = true; this.changed(); this.tick(); }
  stop(): void { this.saved.on = false; this.changed(); this.tick(); }
  toggle(id: string = this.saved.station): void { if (this.saved.on && id === this.saved.station) this.stop(); else this.play(id); }
  next(by: 1 | -1 = 1): void { const i = STATIONS.indexOf(this.station); this.play(STATIONS[(i + by + STATIONS.length) % STATIONS.length]!.id); }

  /** A song's as long as it is, however long a day of the game's is set to last, and whatever hour is chosen meanwhile. */
  private drift = 0;
  private last = NaN;
  override tick(dt = 0): void {
    const c = this.s.clock.now * REAL;
    if (dt > 0 && this.last === this.last) this.drift += dt - (c - this.last);
    if (dt > 0) this.last = c;
    const { world } = this.s;
    if (!this.saved.on) { if (this.told) { this.told = ""; world.music(null); } return; }
    const { track, at } = this.playing(), through = world.you().driving || world.aboard ? "car" as const : "hand" as const;
    const volume = this.talking() ? UNDER : 1, say = `${track.file}|${through}|${volume}`;
    if (say === this.told) return;
    this.told = say;
    world.music({ file: track.file, at, volume, through });
    this.version++;
  }
}

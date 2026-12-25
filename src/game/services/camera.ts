import type { Place } from "./places";
import { num, obj } from "./save";
import { Service, type Shared } from "./service";
import { T, type Text } from "./text";
import type { Spot } from "./world";

/** The camera's looks (the photo mode's own, playground/photo/filters.ts, in its order) and shapes, as they were left, and what's in front of it. */
export const LOOK_NAMES: readonly Text[] = [T("Natural", "طبيعي"), T("Vivid", "زاهي"), T("Golden", "ذهبي"), T("Vintage", "قديم"), T("Mono", "أبيض وأسود"), T("Noir", "نوار")];
export const SHAPES: readonly { name: Text; ratio: number }[] = [{ name: T("4:3", "4:3"), ratio: 4 / 3 }, { name: T("Wide", "عريض"), ratio: 16 / 9 }, { name: T("Square", "مربع"), ratio: 1 }];

/** how far off a landmark can be and still be what the picture's of, m: by what it is; and how far off the middle, radians */
const FAR: Partial<Record<Place["kind"], number>> = { tower: 3500, landmark: 1100, heritage: 300, sport: 900, park: 260, coast: 350, desert: 400, island: 500, oil: 900 };
const TALL: Record<string, number> = { towers: 4500, liberation: 4500, mosque: 1200 };
const WIDE = 0.42;

export class Camera extends Service {
  private readonly saved: { look: number; shape: number };
  constructor(s: Shared) {
    super(s);
    this.saved = s.save.part({ name: "camera", fresh: () => ({ look: 0, shape: 0 }), mend: raw => { const o = obj(raw); return { look: Math.floor(num(o.look, 0, 0, LOOK_NAMES.length - 1)), shape: Math.floor(num(o.shape, 0, 0, SHAPES.length - 1)) }; } });
  }
  get look(): number { return this.saved.look; }
  get shape(): number { return this.saved.shape; }
  get lookName(): Text { return LOOK_NAMES[this.saved.look]!; }
  nextLook(by = 1): void { const n = LOOK_NAMES.length; this.saved.look = (this.saved.look + by + n) % n; this.changed(); }
  nextShape(by = 1): void { const n = SHAPES.length; this.saved.shape = (this.saved.shape + by + n) % n; this.changed(); }

  /** The landmark in the picture, taken from `at` looking along `yaw` (0 is +z); null: none to speak of. */
  inView(at: Spot = this.s.world.you(), yaw = this.s.world.you().yaw): Place | null {
    let best: Place | null = null, score = 0;
    for (const p of this.s.places.landmarks) {
      const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz), far = TALL[p.id] ?? FAR[p.kind] ?? 300;
      if (d > far) continue;
      const off = d < 40 ? 0 : Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw)));
      if (off > WIDE) continue;
      const s = (1 - off / WIDE * 0.6) * (1 - d / far * 0.8) * (p.kind === "tower" || TALL[p.id] ? 1.3 : 1);
      if (s > score) { score = s; best = p; }
    }
    return best;
  }
}

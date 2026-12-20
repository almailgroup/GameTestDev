import * as THREE from "three";
import { Kit, rng, type KitSolid } from "../kit/Kit";
import * as desert from "../kit/lib/desert";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { KuwaitMap } from "./KuwaitMap";
import { W } from "./country/layout";

/**
 * What stands in the desert, on the country's own map: winter camps, the farms of Wafra and
 * Abdali, camel and sheep pens, the oil fields with their wells, pipelines, gathering centres and
 * flares, the power lines' pylons marching across, and the beach chalets of the southern coast.
 */

type Site = [x: number, z: number, radius: number];
/** (places are given on the survey, and laid in the world) */
const at = (list: [number, number, number][], r: number): Site[] => list.map(([x, z]) => [...W(x, z), r] as Site);
export const CAMPS: Site[] = at([[-250, -655, 44], [-560, -230, 44], [-720, 120, 44], [-40, 60, 44], [170, 240, 44], [420, 1010, 44], [880, 830, 44], [240, -920, 44], [-380, -1300, 44], [-900, -600, 44], [640, 1380, 44], [-150, 760, 44]], 62);
export const PENS: Site[] = at([[60, 330, 40], [130, 395, 40], [-120, -120, 40], [230, 1280, 40], [-460, 420, 40], [520, 150, 40]], 56);
const WAFRA = W(300, 1680), ABDALI = W(-175, -2075);
/** the oil fields: a gathering centre each, wells round it */
export const FIELDS: { name: string; at: [number, number]; wells: number }[] = [
  { name: "Burgan", at: W(520, 560), wells: 9 }, { name: "Magwa", at: W(560, 330), wells: 5 }, { name: "Minagish", at: W(-640, 560), wells: 5 },
  { name: "Raudhatain", at: W(40, -1680), wells: 6 }, { name: "Sabriya", at: W(330, -1420), wells: 5 },
];
/** the pylons' ways across the country */
const LINES: [number, number][][] = [
  [[-290, -250], [-60, 130], [370, 880], [370, 1520]],
  [[-330, -420], [-230, -1000], [-150, -2020]],
  [[575, 300], [300, 260], [-60, 130]],
].map(l => l.map(([x, z]) => W(x!, z!)));
/** the pipelines: from the fields to the refinery coast at Ahmadi */
const PIPES: [number, number][][] = [[[530, 590], [600, 500], [632, 452]], [[40, -1650], [160, -1100], [240, -960]], [[-610, 560], [-100, 520], [500, 548]]].map(l => l.map(([x, z]) => W(x!, z!)));

function farmSites(c: [number, number], n: number, seed: number): Site[] {
  const out: Site[] = [], cols = Math.ceil(Math.sqrt(n));
  for (let i = 0; i < n; i++) out.push([c[0] + ((i % cols) - (cols - 1) / 2) * 150 + (seed % 7), c[1] + (Math.floor(i / cols) - (cols - 1) / 2) * 118, 90]);
  return out;
}
const FARMS = [...farmSites(WAFRA, 9, 3), ...farmSites(ABDALI, 6, 5)];

/** Ground the map keeps level under all this (call before the map loads). */
export function levelOutskirts(): void {
  const lv = KuwaitMap.level, pads = KuwaitMap.pads;
  for (const s of [...CAMPS, ...PENS, ...FARMS]) pads.push(s);
  for (const f of FIELDS) pads.push([f.at[0], f.at[1], 130]);
  for (const line of [...LINES, ...PIPES]) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 220);
    for (let j = 0; j <= n; j++) lv.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n, 120]);
  }
}
/** everywhere out here a track should lead to: x, z, and how far from the middle its gate is */
export const SITES: { name: string; x: number; z: number; r: number }[] = [
  ...CAMPS.map(([x, z], i) => ({ name: `camp ${i + 1}`, x, z, r: 36 })), ...PENS.map(([x, z], i) => ({ name: `pens ${i + 1}`, x, z, r: 32 })),
  ...FIELDS.map(f => ({ name: `${f.name} oil field`, x: f.at[0], z: f.at[1], r: 100 })),
];

export class Outskirts {
  readonly kit: Kit;
  readonly spots: { name: string; x: number; z: number; heading: number }[] = [];
  /** somewhere on the road side of the first row of chalets */
  chalets: [number, number] | null = null;

  /**
   * `blocked`: whether anything within r of a point is on a road (nothing's put there). Given a site's
   * name (one of SITES), it leaves out that site's own track: the track runs from the site's gate, so
   * counting it, every camp, pen and oil field would stand in its own way.
   */
  constructor(scene: THREE.Scene, map: KuwaitMap, world: PhysicsWorld, blocked: (x: number, z: number, r: number, site?: string) => boolean = () => false) {
    const solids = new Map<string, KitSolid[]>();
    const k = this.kit = new Kit("outskirts", s => {
      const key = `${Math.floor(s.x / 128)},${Math.floor(s.z / 128)}`;
      (solids.get(key) ?? solids.set(key, []).get(key)!).push(s);
    });
    const land = (x: number, z: number, m = 30) => map.contains(x, z) && map.coastAt(x, z) > m && !map.abroadAt(x, z) && !KuwaitMap.inset?.contains(x, z);
    const put = (x: number, z: number, yaw: number, build: () => void, r = 4, site?: string) => { if (land(x, z) && !blocked(x, z, r, site)) k.place(x, map.heightAt(x, z), z, yaw, build); };
    const rnd = rng(9650);

    CAMPS.forEach(([x, z], i) => {
      const site = `camp ${i + 1}`;
      if (blocked(x, z, 40, site)) return;
      put(x, z, rnd() * 6, () => desert.camp(k, 50, 40, 100 + i), 34, site);
      // quads and buggies left outside, and a water tanker now and then
      for (let j = 0; j < 3; j++) put(x + 34 + j * 3, z + (rnd() - 0.5) * 30, rnd() * 6, () => (rnd() < 0.5 ? desert.quadBike(k, ["#c8102e", "#f2c62a", "#1d6fb8", "#2f8f4e"][j % 4]!) : desert.buggy(k, ["#f28c28", "#1d6fb8", "#c8102e"][j % 3]!)));
      if (i % 3 === 0) put(x - 36, z + 8, rnd() * 6, () => desert.waterTanker(k));
    });
    PENS.forEach(([x, z], i) => {
      const site = `pens ${i + 1}`;
      if (blocked(x, z, 36, site)) return;
      put(x, z, rnd() * 6, () => desert.ezba(k, 45, 35, 200 + i), 30, site);
      // a few camels loose on the sand outside
      for (let j = 0; j < 4; j++) put(x + (rnd() - 0.5) * 120, z + 40 + rnd() * 60, rnd() * 6, () => { k.lod(1); desert.camel(k, i * 10 + j); });
    });
    FARMS.forEach(([x, z], i) => put(x, z, i % 2 ? 0 : Math.PI, () => desert.farm(k, 120, 90, 300 + i), 76));
    for (const f of FIELDS) {
      const [x, z] = f.at;
      put(x, z, rnd() * 6, () => desert.gatheringCentre(k, 160, 110, 400 + f.wells), 98, `${f.name} oil field`);
      for (let i = 0; i < f.wells; i++) {
        const a = i / f.wells * Math.PI * 2 + rnd(), r = 170 + rnd() * 260, wx = x + Math.sin(a) * r, wz = z + Math.cos(a) * r;
        put(wx, wz, rnd() * 6, () => (i % 3 === 0 ? desert.pumpjack(k, i) : desert.wellhead(k, i)), 12);
        if (i % 4 === 1) put(wx + 60, wz + 30, 0, () => desert.flareStack(k, 44 + rnd() * 26), 14);
      }
      this.spots.push({ name: `${f.name} oil field`, x: x + 95, z: z + 70, heading: Math.atan2(-95, -70) });
    }
    // pylons and pipes, piece by piece along their ways (each piece runs along its own x)
    // (`posts`: the piece stands only on that many points along it, so only those need be off the roads)
    const run = (line: [number, number][], piece: number, build: (len: number, i: number) => void, posts = 0) => {
      let n = 0;
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, len = Math.hypot(bx - ax, bz - az), parts = Math.max(1, Math.round(len / piece));
        const yaw = Math.atan2(-(bz - az), bx - ax);
        for (let j = 0; j < parts; j++) {
          const t = (j + 0.5) / parts, l = len / parts;
          // (where a road crosses the way the piece is left out: the pipe goes under the road, the wires over it)
          let clear = true;
          if (posts) for (let q = 0; q < posts && clear; q++) { const f = t + (-0.5 + (q + 0.5) / posts) * l / len; clear = !blocked(ax + (bx - ax) * f, az + (bz - az) * f, 10); }
          else for (let q = -0.5; q <= 0.5 + 1e-6 && clear; q += 12 / l) clear = !blocked(ax + (bx - ax) * (t + q * l / len), az + (bz - az) * (t + q * l / len), 6);
          if (clear) put(ax + (bx - ax) * t, az + (bz - az) * t, yaw, () => build(l, n++), 0);
          else n++;
        }
      }
    };
    for (const line of LINES) run(line, 340, len => desert.powerLine(k, len, 3, 34), 3);
    for (const line of PIPES) run(line, 160, (len, i) => desert.pipeline(k, len, 500 + i));
    // the chalets: along the southern shore, each with its back to the road and its face to the sea
    let chalets = 0;
    const [, zA] = W(0, 930), [xE, zB] = W(1520, 1780), [xW] = W(400, 0);
    for (let z = zA; z < zB && chalets < 96; z += 260) {
      // (walk in from the east until there's land)
      let x = xE;
      while (x > xW && map.coastAt(x, z) < 40) x -= 8;
      if (x <= xW || !land(x, z, 20)) continue;
      const e = 80, gx = map.coastAt(x + e, z) - map.coastAt(x - e, z), gz = map.coastAt(x, z + e) - map.coastAt(x, z - e), g = Math.hypot(gx, gz) || 1;
      // a row of them along the shore; each lot's own +z points inland (to the road), −z to the sea
      for (let q = -2; q <= 1; q++) {
        const cx = x - gz / g * (q + 0.5) * 24, cz = z + gx / g * (q + 0.5) * 24;
        if (!land(cx, cz, 12) || blocked(cx, cz, 21)) continue;
        k.place(cx, Math.max(map.heightAt(cx, cz), map.info.sea + 0.6), cz, Math.atan2(gx / g, gz / g), () => desert.chalet(k, 22, 40, 700 + chalets));
        chalets++;
      }
      if (!this.chalets) this.chalets = [x + gx / g * 46, z + gz / g * 46];
      if (chalets >= 12 && !this.spots.some(s => s.name === "Beach chalets")) this.spots.push({ name: "Beach chalets", x: x + gx / g * 30, z: z + gz / g * 30, heading: Math.atan2(-gx, -gz) });
    }
    // arfaj and stones: round the camps, the pens and the wells, where you'd be near enough to see them
    const near = [...CAMPS, ...PENS, ...FIELDS.map(f => [f.at[0], f.at[1], 0] as Site)];
    for (let i = 0; i < 2400; i++) {
      const s = near[Math.floor(rnd() * near.length)]!, a = rnd() * 6.283, r = s[2] + 12 + rnd() * rnd() * 520;
      const x = s[0] + Math.sin(a) * r, z = s[1] + Math.cos(a) * r;
      if (!land(x, z, 60)) continue;
      const n = 1 + Math.floor(rnd() * 4);
      for (let j = 0; j < n; j++) put(x + (rnd() - 0.5) * 26, z + (rnd() - 0.5) * 26, rnd() * 6, () => { k.lod(1); (rnd() < 0.86 ? desert.scrub : desert.rocks)(k, i * 7 + j); });
    }
    // and a lone Bedouin tent or two pitched out on the sand off each camp, the way families do each winter
    const lone = rng(9651);
    CAMPS.forEach(([x, z]) => {
      for (let j = 0; j < 2; j++) {
        const a = lone() * 6.283, r = 90 + lone() * 160;
        put(x + Math.sin(a) * r, z + Math.cos(a) * r, lone() * 6, () => desert.bedouinTent(k), 14);
      }
    });
    this.spots.push({ name: "Desert camp (Mutla Ridge)", x: CAMPS[0]![0] + 30, z: CAMPS[0]![1] + 34, heading: Math.atan2(-30, -34) });
    this.spots.push({ name: "Wafra farms", x: WAFRA[0] + 75, z: WAFRA[1] + 59, heading: 0 });
    this.spots.push({ name: "Camel pens (Kabd)", x: PENS[0]![0] + 30, z: PENS[0]![1] + 30, heading: Math.atan2(-30, -30) });
    scene.add(k.build());
    for (const list of solids.values()) world.addBoxes(list.filter(b => b.w > 0.02 && b.d > 0.02 && b.y1 - b.y0 > 0.02).map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw })), { friction: 0.8 });
  }

  update(eye: THREE.Vector3): void { this.kit.update(eye); }
}

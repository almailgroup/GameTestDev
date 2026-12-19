import * as THREE from "three";
import { Kit, rng, type KitSolid } from "../kit/Kit";
import * as desert from "../kit/lib/desert";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { KuwaitMap } from "./KuwaitMap";

/**
 * What stands in the desert, on the country's own map: winter camps, the farms of Wafra and
 * Abdali, camel and sheep pens, the oil fields with their wells, pipelines, gathering centres and
 * flares, the power lines' pylons marching across, and the beach chalets of the southern coast.
 */

type Site = [x: number, z: number, radius: number];
const CAMPS: Site[] = [[-250, -655, 44], [-560, -230, 44], [-720, 120, 44], [-40, 60, 44], [170, 240, 44], [420, 1010, 44], [880, 830, 44], [300, -880, 44], [-380, -1300, 44], [-900, -600, 44], [640, 1380, 44], [-150, 760, 44]];
const PENS: Site[] = [[60, 330, 40], [130, 395, 40], [-120, -120, 40], [230, 1280, 40], [-460, 420, 40], [520, 150, 40]];
const WAFRA: [number, number] = [316, 1604], ABDALI: [number, number] = [-121, -2101];
/** the oil fields: a gathering centre each, wells round it */
const FIELDS: { name: string; at: [number, number]; wells: number }[] = [
  { name: "Burgan", at: [520, 560], wells: 9 }, { name: "Magwa", at: [600, 330], wells: 5 }, { name: "Minagish", at: [-640, 560], wells: 5 },
  { name: "Raudhatain", at: [40, -1680], wells: 6 }, { name: "Sabriya", at: [330, -1420], wells: 5 },
];
/** the pylons' ways across the country */
const LINES: [number, number][][] = [
  [[-290, -300], [-60, 130], [330, 880], [330, 1520]],
  [[-300, -340], [-190, -1000], [-110, -2020]],
  [[660, 300], [300, 260], [-60, 130]],
];
/** the pipelines: from the fields to the refinery coast at Ahmadi */
const PIPES: [number, number][][] = [[[520, 590], [640, 470], [700, 410]], [[40, -1650], [200, -1100], [330, -960]], [[-610, 560], [-100, 520], [500, 520]]];

function farmSites(c: [number, number], n: number, seed: number): Site[] {
  const out: Site[] = [], cols = Math.ceil(Math.sqrt(n));
  for (let i = 0; i < n; i++) out.push([c[0] + ((i % cols) - (cols - 1) / 2) * 150 + (seed % 7), c[1] + (Math.floor(i / cols) - (cols - 1) / 2) * 118, 84]);
  return out;
}
const FARMS = [...farmSites(WAFRA, 9, 3), ...farmSites(ABDALI, 6, 5)];

/** Ground the map keeps level under all this (call before the map loads). */
export function levelOutskirts(): void {
  const lv = KuwaitMap.level;
  for (const s of [...CAMPS, ...PENS, ...FARMS]) lv.push(s);
  for (const f of FIELDS) lv.push([f.at[0], f.at[1], 110]);
  for (const line of [...LINES, ...PIPES]) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 60);
    for (let j = 0; j <= n; j++) lv.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n, 26]);
  }
}

export class Outskirts {
  readonly kit: Kit;
  readonly spots: { name: string; x: number; z: number; heading: number }[] = [];

  constructor(scene: THREE.Scene, map: KuwaitMap, world: PhysicsWorld) {
    const solids = new Map<string, KitSolid[]>();
    const k = this.kit = new Kit("outskirts", s => {
      const key = `${Math.floor(s.x / 128)},${Math.floor(s.z / 128)}`;
      (solids.get(key) ?? solids.set(key, []).get(key)!).push(s);
    });
    const land = (x: number, z: number, m = 30) => map.contains(x, z) && map.coastAt(x, z) > m && !map.abroadAt(x, z);
    const put = (x: number, z: number, yaw: number, build: () => void) => { if (land(x, z)) k.place(x, map.heightAt(x, z), z, yaw, build); };
    const rnd = rng(9650);

    CAMPS.forEach(([x, z], i) => {
      put(x, z, rnd() * 6, () => desert.camp(k, 50, 40, 100 + i));
      // quads and buggies left outside, and a water tanker now and then
      for (let j = 0; j < 3; j++) put(x + 34 + j * 3, z + (rnd() - 0.5) * 30, rnd() * 6, () => (rnd() < 0.5 ? desert.quadBike(k, ["#c8102e", "#f2c62a", "#1d6fb8", "#2f8f4e"][j % 4]!) : desert.buggy(k, ["#f28c28", "#1d6fb8", "#c8102e"][j % 3]!)));
      if (i % 3 === 0) put(x - 36, z + 8, rnd() * 6, () => desert.waterTanker(k));
    });
    PENS.forEach(([x, z], i) => {
      put(x, z, rnd() * 6, () => desert.ezba(k, 45, 35, 200 + i));
      // a few camels loose on the sand outside
      for (let j = 0; j < 4; j++) put(x + (rnd() - 0.5) * 120, z + 40 + rnd() * 60, rnd() * 6, () => { k.lod(1); desert.camel(k, i * 10 + j); });
    });
    FARMS.forEach(([x, z], i) => put(x, z, i % 2 ? 0 : Math.PI, () => desert.farm(k, 120, 90, 300 + i)));
    for (const f of FIELDS) {
      const [x, z] = f.at;
      put(x, z, rnd() * 6, () => desert.gatheringCentre(k, 160, 110, 400 + f.wells));
      for (let i = 0; i < f.wells; i++) {
        const a = i / f.wells * Math.PI * 2 + rnd(), r = 170 + rnd() * 260, wx = x + Math.sin(a) * r, wz = z + Math.cos(a) * r;
        put(wx, wz, rnd() * 6, () => (i % 3 === 0 ? desert.pumpjack(k, i) : desert.wellhead(k, i)));
        if (i % 4 === 1) put(wx + 60, wz + 30, 0, () => desert.flareStack(k, 44 + rnd() * 26));
      }
      this.spots.push({ name: `${f.name} oil field`, x: x + 95, z: z + 70, heading: Math.atan2(-95, -70) });
    }
    // pylons and pipes, piece by piece along their ways (each piece runs along its own x)
    const run = (line: [number, number][], piece: number, build: (len: number, i: number) => void) => {
      let n = 0;
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, len = Math.hypot(bx - ax, bz - az), parts = Math.max(1, Math.round(len / piece));
        const yaw = Math.atan2(-(bz - az), bx - ax);
        for (let j = 0; j < parts; j++) {
          const t = (j + 0.5) / parts;
          put(ax + (bx - ax) * t, az + (bz - az) * t, yaw, () => build(len / parts, n++));
        }
      }
    };
    for (const line of LINES) run(line, 330, len => desert.powerLine(k, len, 3, 34));
    for (const line of PIPES) run(line, 160, (len, i) => desert.pipeline(k, len, 500 + i));
    // the chalets: along the southern shore, each with its back to the road and its face to the sea
    let chalets = 0;
    for (let z = 930; z < 1780 && chalets < 60; z += 25) {
      // (walk in from the east until there's land)
      let x = map.info.x0 + map.size - 30;
      while (x > 400 && map.coastAt(x, z) < 26) x -= 4;
      if (x <= 400 || !land(x, z, 20)) continue;
      const e = 12, gx = map.coastAt(x + e, z) - map.coastAt(x - e, z), gz = map.coastAt(x, z + e) - map.coastAt(x, z - e), g = Math.hypot(gx, gz) || 1;
      // the lot's own +z points inland (to the road), −z to the sea
      k.place(x, Math.max(map.heightAt(x, z), map.info.sea + 0.6), z, Math.atan2(gx / g, gz / g), () => desert.chalet(k, 22, 40, 700 + chalets));
      if (chalets === 12) this.spots.push({ name: "Beach chalets", x: x + gx / g * 30, z: z + gz / g * 30, heading: Math.atan2(-gx, -gz) });
      chalets++;
    }
    // arfaj and stones, thinly over the open desert
    for (let i = 0; i < 2600; i++) {
      const x = map.info.x0 + rnd() * map.size, z = map.info.z0 + rnd() * map.size;
      if (!land(x, z, 60)) continue;
      const n = 1 + Math.floor(rnd() * 5);
      for (let j = 0; j < n; j++) put(x + (rnd() - 0.5) * 26, z + (rnd() - 0.5) * 26, rnd() * 6, () => { k.lod(1); (rnd() < 0.86 ? desert.scrub : desert.rocks)(k, i * 7 + j); });
    }
    this.spots.push({ name: "Desert camp (Mutla Ridge)", x: CAMPS[0]![0] + 30, z: CAMPS[0]![1] + 34, heading: Math.atan2(-30, -34) });
    this.spots.push({ name: "Wafra farms", x: WAFRA[0] + 75, z: WAFRA[1] + 59, heading: 0 });
    this.spots.push({ name: "Camel pens (Kabd)", x: PENS[0]![0] + 30, z: PENS[0]![1] + 30, heading: Math.atan2(-30, -30) });
    scene.add(k.build());
    for (const list of solids.values()) world.addBoxes(list.filter(b => b.w > 0.02 && b.d > 0.02 && b.y1 - b.y0 > 0.02).map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw })), { friction: 0.8 });
  }

  update(eye: THREE.Vector3): void { this.kit.update(eye); }
}

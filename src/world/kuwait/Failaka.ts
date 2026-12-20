import * as THREE from "three";
import { Kit, rng, type KitSolid } from "../kit/Kit";
import * as places from "../kit/lib/places";
import * as props from "../kit/lib/props";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { KuwaitMap } from "./KuwaitMap";
import type { PierSpot } from "./metro/places";

/**
 * Failaka Island, out in the Gulf off Kuwait City (on the country's map, 40 times smaller than
 * real and laid 10 times larger: the island is about 3 by 1.5 km here, 20 km of sea in life and
 * 5.5 km here from the Salmiya shore). At Az-Zour, its old town on the south-west shore facing the
 * mainland: the ferry pier, the heritage village of mud-brick courtyard houses with its mosque and
 * diwaniya, the Hellenistic temple of Ikaros in its ruined fort, the Bronze Age (Dilmun) footings
 * further west, houses left broken since 1990, and the sandy beaches along the shore.
 */

/** where things go (world x, z) and how much ground each keeps flat */
export const FAILAKA = {
  /** the pier leaves the shore here, out to sea due south */
  pier: [22200, -1560] as [number, number],
  village: [22330, -1600, 66] as [number, number, number],
  temple: [22740, -1615, 42] as [number, number, number],
  dilmun: [22030, -1630, 28] as [number, number, number],
  broken: [[22560, -1730], [22610, -1712], [22520, -1760]] as [number, number][],
  /** the beach: along the shore between these x */
  beach: [22820, 23380] as [number, number],
};

/** Ground the map keeps flat under the village and the sites (call before the map loads). */
export function levelFailaka(): void {
  const { village, temple, dilmun } = FAILAKA;
  KuwaitMap.pads.push([village[0], village[1], village[2]], [temple[0], temple[1], temple[2]], [dilmun[0], dilmun[1], dilmun[2]]);
}

export class Failaka {
  readonly kit: Kit;
  readonly spots: { name: string; x: number; z: number; heading: number }[] = [];
  readonly lamps: [number, number, number][] = [];
  readonly life = places.newLife();
  /** the ferry's pier here */
  pier: PierSpot | null = null;
  /** solids, if asked to keep them (for the layout checker) */
  readonly kept: KitSolid[] = [];

  constructor(scene: THREE.Scene, map: KuwaitMap, world: PhysicsWorld, keep = false) {
    const solids: KitSolid[] = [];
    const k = this.kit = new Kit("failaka", s => { solids.push(s); if (keep) this.kept.push(s); });
    this.life.lamps = this.lamps;
    const sea = map.info.sea, rnd = rng(1990);
    const dry = (x: number, z: number, m = 6) => map.coastAt(x, z) > m && map.heightAt(x, z) > sea + 0.35;
    const at = (x: number, z: number, yaw: number, build: () => void) => k.place(x, map.heightAt(x, z), z, yaw, build);

    // the pier: from where the ground goes under the water, out until it's deep enough for the ferry
    {
      const [px] = FAILAKA.pier;
      let pz = FAILAKA.pier[1];
      while (pz < -1300 && dry(px, pz + 4, 0)) pz += 2;
      const y = Math.max(map.heightAt(px, pz), sea + 0.3);
      let len = 40;
      while (len < 120 && map.coastAt(px, pz + len) > -40) len += 4;
      k.place(px, y, pz, 0, () => places.ferryPier(k, len, 7, sea + 2.4 - y, this.life, { ar: "عبارة الكويت", en: "Ferry to Kuwait City" }));
      this.pier = { x: px, z: pz, dir: [0, 1], len, top: sea + 2.4, name: "Failaka" };
      // the terminal just inland of it
      at(px + 14, pz - 16, 0, () => places.ferryTerminal(k, this.life, rnd));
      this.spots.push({ name: "Failaka ferry pier", x: px - 6, z: pz - 10, heading: Math.PI });
    }

    // the heritage village: lanes of courtyard houses round a small square with its mosque
    {
      const [vx, vz, vr] = FAILAKA.village, y = map.heightAt(vx, vz);
      k.place(vx, y, vz, 0, () => {
        k.lod(0);
        // the square: packed earth, the mosque on its north side, the diwaniya's shade, a well
        k.quad([-14, 0.03, 12], [14, 0.03, 12], [14, 0.03, -12], [-14, 0.03, -12], "#d9c19a");
        k.place(0, 0, -19, 0, () => places.mudMosque(k, this.life));
        k.place(-8, 0, 4, 0.3, () => places.diwaniyaShade(k, this.life));
        k.place(8, 0, 6, 0, () => {
          k.lod(1);
          k.cyl(0, 0, 0, 1.3, 0.9, "#b8946a", { seg: 10 });
          k.solid(0, 0, 2.4, 2.4, 0, 0.9);
          for (const s of [-1, 1]) k.beam(s * 1.1, 0.9, 0, s * 1.1, 2.6, 0, 0.14, "#6b4a30");
          k.beam(-1.2, 2.6, 0, 1.2, 2.6, 0, 0.14, "#6b4a30");
        });
        for (const [x, z] of [[-12, -8], [12, -9], [11, 10], [-12, 10]] as const) k.place(x, 0, z, 0, () => props.datePalm(k, 6 + rnd() * 2, Math.floor(rnd() * 1e6)));
        k.place(0, 0, 0, 0, () => {
          const p = k.toWorld(0, 0, 0);
          this.life.hangouts.push({ kind: "stroll", x: p.x, y: p.y, z: p.z, heading: 0, r: 10, room: 6 });
        });
        // the houses, in rows either side of the lanes that lead off the square
        let n = 0;
        for (let row = -2; row <= 2; row++) for (let col = -3; col <= 3; col++) {
          if (Math.abs(row) <= 1 && Math.abs(col) <= 1) continue;
          const w = 11 + rnd() * 5, d = 10 + rnd() * 4, x = col * 19 + (rnd() - 0.5) * 2, z = row * 20 + (rnd() - 0.5) * 2;
          if (Math.hypot(x, z) > vr - 8) continue;
          const wx = vx + x, wz = vz + z;
          if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => dry(wx + a! * w / 2, wz + b! * d / 2, 10))) continue;
          // (each house's door faces the lane between its row and the square)
          k.place(x, map.heightAt(wx, wz) - y, z, row > 0 ? Math.PI : row < 0 ? 0 : col > 0 ? -Math.PI / 2 : Math.PI / 2, () => places.mudHouse(k, w, d, 4000 + n++, this.life));
        }
        // lamps along the lanes (old lanterns on posts)
        for (const [x, z] of [[-10, -12], [10, -12], [-10, 12], [10, 12], [0, 30], [0, -30], [-30, 0], [30, 0]] as const) {
          if (!dry(vx + x, vz + z, 8)) continue;
          k.lod(1);
          k.beam(x, 0, z, x, 3.4, z, 0.12, "#3b3e42");
          k.box(x, 3.2, z, 0.45, 0.55, 0.45, "#ffd27a", { night: 1 });
          const p = k.toWorld(x, 3.5, z);
          this.lamps.push([p.x, p.y, p.z]);
        }
        k.lod(0);
        k.place(0, 0, 14, 0, () => k.sign(0, 0.4, 0, 6, 1, { ar: "قرية فيلكا التراثية", en: "Failaka Heritage Village", style: "plate", bg: "#6b4a30", fg: "#f4ead8" }, { double: true }));
      });
      this.spots.push({ name: "Failaka Heritage Village", x: vx, z: vz + 10, heading: Math.PI });
    }

    // the temple of Ikaros in its fort, and the Bronze Age footings
    {
      const [tx, tz] = FAILAKA.temple;
      at(tx, tz, 0.1, () => { places.fortRuins(k, 62, 77); places.greekTemple(k, 78, this.life); });
      this.spots.push({ name: "Ikaros temple ruins (Failaka)", x: tx, z: tz + 40, heading: Math.PI });
      const [dx, dz] = FAILAKA.dilmun;
      at(dx, dz, -0.2, () => places.dilmunFootings(k, 30, 24, 79, this.life));
    }

    // houses broken since 1990
    FAILAKA.broken.forEach(([x, z], i) => { if (dry(x, z, 10)) at(x, z, rnd() * 6, () => places.brokenHouse(k, 10 + rnd() * 4, 8 + rnd() * 3, 80 + i)); });

    // the beach: umbrellas, chairs and a few boats along the shore
    {
      const [x0, x1] = FAILAKA.beach;
      for (let x = x0; x < x1; x += 18 + rnd() * 10) {
        // (the beach: where the ground's just above the water, walking out from inland)
        let z = -1800;
        while (z < -1200 && dry(x, z + 6, 0)) z += 3;
        if (z >= -1200 || !dry(x, z - 8, 0)) continue;
        const bz = z - 7;
        at(x, bz, rnd() * 0.4 - 0.2, () => {
          k.lod(1);
          props.beachUmbrella(k, rnd() < 0.5 ? "wood" : "plastic", ["#2f7fb8", "#c8102e", "#f2c62a", "#2f8f4e"][Math.floor(rnd() * 4)]);
          for (const s of [-1, 1]) k.place(s * 1.2, 0, 0.4, 0, () => props.plasticChair(k, "#f4f1ea"));
          const p = k.toWorld(0, 0, 0.4);
          this.life.hangouts.push({ kind: "sit", x: p.x, y: p.y, z: p.z, heading: k.yaw, r: 1.5, room: 3 });
        });
        if (rnd() < 0.25) at(x + 6, z + 2, rnd() * 6, () => { k.lod(1); props.fishingBoat(k, Math.floor(x)); });
      }
      this.spots.push({ name: "Failaka beach", x: (x0 + x1) / 2, z: -1560, heading: Math.PI });
    }

    scene.add(k.build());
    world.addBoxes(solids.filter(b => b.w > 0.02 && b.d > 0.02 && b.y1 - b.y0 > 0.02).map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw })), { friction: 0.8 });
  }

  get triangles(): number { return this.kit.triangles; }
  update(eye: THREE.Vector3): void { this.kit.update(eye); }
}

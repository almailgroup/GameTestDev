import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type HandShape, LEAST, MOST, shapesOf } from "../src/engine/animation/HandShape";
import { type Hold, holdRim, rimFrame, Touching } from "../src/engine/animation/Grasp";
import { Character } from "../src/engine/character/Character";
import { playerBody } from "../src/engine/character/people/player";
import { MODELS } from "../src/world/traffic/catalog";
import { rimOfWheel } from "../src/world/traffic/rimShape";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { kitAssets } from "./helpers/kitPerson";
import { useModelCars } from "./helpers/modelCars";

/** Hands that hold what they hold: the player's own skin against every car's wheel, within what a hand can do. */
vi.setConfig({ testTimeout: 120000 });

let me: Character, hands: [HandShape, HandShape];
beforeAll(async () => {
  await useModelCars(MODELS.filter(m => m.format === "model").map(m => m.id));
  me = new Character(await kitAssets(), playerBody("dishdasha", 1459, true));
  me.showDetail(0);
  hands = shapesOf(me)!;
}, 240000);

const within = (h: Hold) => { h.angles.forEach((a, i) => { expect(a, `joint ${i}`).toBeGreaterThanOrEqual(LEAST[i]! - 1e-4); expect(a, `joint ${i}`).toBeLessThanOrEqual(MOST[i]! + 1e-4); }); };

describe("a hand on a steering wheel", () => {
  it.each(MODELS.map(m => m.id))("%s: every finger touches the rim, none of it's in it, no joint past what it can do", id => {
    const rig = buildRig(vehicleKind(id), 0), rim = rimOfWheel(rig.steering.pivot.children[0]!, rig.steering.radius);
    const at = new THREE.Vector3(), turn = new THREE.Quaternion(), worst = { off: 0, deep: 0, palm: 0 };
    for (const side of [0, 1] as const) for (const up of [-0.6, 0, 0.5, 1.2]) {
      const hand = hands[side], angle = side ? Math.PI + up : -up, h = holdRim(hand, me.scale, rim, angle, 0.96, 0.26);
      within(h);
      hand.pose(h.angles);
      rimFrame(rim, angle, at, turn);
      const t = new Touching(hand, me.scale, rim);
      t.turn.copy(turn).multiply(h.turn); t.at.copy(h.at).applyQuaternion(turn).add(at);
      for (let f = 0; f < 5; f++) {
        const near = Math.min(...[0, 1, 2].map(j => t.least(hand.all[f * 3 + j]!)));
        worst.off = Math.max(worst.off, near); worst.deep = Math.max(worst.deep, -near);
        if (process.env.SAY && (near > 0.002 || near < -0.0015)) console.log(id, side, up, f, (near * 1000).toFixed(1));
      }
      if (process.env.SAY) { const p = t.least(hand.palm) * 1000, r = t.least(hand.all[12]!) * 1000; if (Math.min(p, r) > 1.9 || Math.min(p, r) < -1.5) console.log(id, side, up, "palm", p.toFixed(1), "root", r.toFixed(1)); }
      worst.palm = Math.max(worst.palm, Math.abs(t.least([...hand.palm, ...hand.all[12]!])));
    }
    if (process.env.SAY) console.log(id, Object.entries(worst).map(([k, v]) => `${k} ${(v * 1000).toFixed(1)}`).join(" "));
    expect(worst.off).toBeLessThan(0.002);
    expect(worst.deep).toBeLessThan(0.0015);
    // (the palm: flesh, it gives more)
    expect(worst.palm).toBeLessThan(0.004);
  });
});

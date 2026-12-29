import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { newSample, seatedScript } from "../src/engine/animation/Boarding";
import { Character } from "../src/engine/character/Character";
import { personFor } from "../src/engine/character/people/look";
import { playerBody } from "../src/engine/character/people/player";
import { SteeringHands } from "../src/engine/animation/Seated";
import { backSeat, sitUp } from "../src/game/services/live/ride";
import { cabinOf, DriverBody, personOf } from "../src/playground/drive/DriverBody";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { kitAssets } from "./helpers/kitPerson";
import { useModelCars } from "./helpers/modelCars";

/* A hand resting on the thigh of somebody sitting in a robe lies on the cloth: not in under it, nor over it in the air. */

const WHO = { player: () => playerBody("dishdasha", 1459, true), abaya: () => personFor(3, { dress: "abaya" }), kameez: () => personFor(5, { dress: "kameez" }) };

describe("a hand on a robe's lap", () => {
  it.each(["camry", "lc300", "mini-jcw"])("%s: driving and in the back, whoever it is", async id => {
    await useModelCars([id]);
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const assets = await kitAssets(), kind = vehicleKind(id), rig = buildRig(kind, 0), car = cabinOf(rig, kind.category);
    for (const [who, made] of Object.entries(WHO)) for (const back of [false, true]) {
      if (back && !car.cabin.seats?.some(s => s.row === 1)) continue;
      const c = new Character(assets, made());
      c.finest = 0; c.showDetail(0);
      const body = new DriverBody(c), parts = back ? backSeat(car) : car, s = seatedScript(parts.cabin, personOf(c)).sample(1, newSample());
      body.calibrate();
      const hands = { hand: (i: 0 | 1) => ({ angle: i ? 0 : 0.9, lift: 0, grip: 1, rest: i }) } as unknown as SteeringHands;
      const drive = back ? { wheel: 0, throttle: 0, brake: 0, look: 0, free: true } : { wheel: 0, hands, throttle: 0, brake: 0, look: 0 };
      rig.root.updateMatrixWorld(true);
      if (back) s.tilt.set(0, sitUp(car, c, rig, (l, dt) => { s.tilt.set(0, l); body.pose(dt, rig, parts, s, drive); c.root.updateMatrixWorld(true); }));
      for (let i = 0; i < 240; i++) { clock += 1000 / 60; body.pose(1 / 60, rig, parts, s, drive); c.root.updateMatrixWorld(true); c.drawnAs!.skeleton.update(); }
      const net = (c as unknown as { person: { cloak: { p: Float64Array } } }).person.cloak.p, o = c.root.position;
      for (const side of back ? ["l", "r"] : ["r"]) {
        const place = (b: string, y = 0) => c.bone(`${b}_${side}`)!.localToWorld(new THREE.Vector3(0, y, 0));
        const h = place("hand"), up = place("thigh").sub(place("calf")).normalize(); up.set(0, 1, 0).addScaledVector(up, 0);
        const over: string[] = []; let low = Infinity, high = 0, n = 0;
        for (const f of ["index", "middle", "ring", "pinky", "thumb"]) for (const j of f === "thumb" ? [2, 3] : [1, 2, 3]) {
          const b = place(`${f}_0${j}`, j === 3 ? 0.012 : 0);
          // (how high the cloth is under the joint: by the points of the net round it)
          let w = 0, y = 0;
          for (let i = 0; i < net.length; i += 3) {
            const d = Math.hypot(net[i]! + o.x - b.x, net[i + 2]! + o.z - b.z), t = net[i + 1]! + o.y;
            if (d > 0.06 || t < h.y - 0.12) continue;
            const k = 1 / (0.0004 + d * d); w += k; y += k * t;
          }
          if (!w) { over.push("-"); continue; }
          const g = b.y - y / w; n++; low = Math.min(low, g); high += g; over.push((g * 1000).toFixed(0));
        }
        if (process.env.SAY) console.log("LAP", id, who, back ? "back" : "driver", side, over.join(" "));
        expect(n).toBeGreaterThan(6);
        expect(low, `${who} ${back} ${side}`).toBeGreaterThan(-0.002); expect(high / n, `${who} ${back} ${side}`).toBeLessThan(0.045);
      }
      c.dispose?.();
    }
  }, 120000);
});

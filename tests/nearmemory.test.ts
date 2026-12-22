import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { MODELS } from "../src/world/traffic/catalog";
import { modelMade, nearCame, NEAR_KEPT, nearsHeld, setNearSource } from "../src/world/traffic/modelCars";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { readNear, useModelCars } from "./helpers/modelCars";

/** The full models of the cars: fetched when one's wanted close by, a few kept, the rest given back. */
const MODEL = MODELS.filter(m => m.format === "model");
beforeAll(async () => { await useModelCars(); }, 120000);

describe("the near files' memory", () => {
  it("keeps the last few models used, gives the rest back (shapes, materials and pictures), and never one that's on show", async () => {
    const ids = MODEL.map(m => m.id), first = ids[0]!, kept = nearsHeld();
    for (const id of kept) setNearSource(id, null);
    try {
      const gone = new Set<string>();
      const put = async (id: string) => {
        const src = await readNear(id);
        src.body.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.addEventListener("dispose", () => gone.add(id)); });
        setNearSource(id, src, true);
      };
      await put(first);
      const rig = buildRig(vehicleKind(first), 0);
      for (const id of ids.slice(1, NEAR_KEPT.desktop + 3)) await put(id);
      expect(nearsHeld().length).toBe(NEAR_KEPT.desktop);
      // (the first is the longest out of use, but it's on show; the ones after it went, oldest first)
      expect(nearsHeld()).toContain(first);
      expect(gone).toEqual(new Set(ids.slice(1, 4)));
      rig.dispose();
      await put(ids[1]!);
      expect(nearsHeld().length).toBe(NEAR_KEPT.desktop);
      expect(nearsHeld()).toContain(ids[1]);
      // (one that's gone is simply asked for again)
      expect(modelMade(ids[2]!)).toBeNull();
    } finally {
      for (const id of nearsHeld()) setNearSource(id, null);
      for (const id of kept) setNearSource(id, await readNear(id));
    }
  }, 240000);

  it("leaves the car you're getting into its cabin with every place taken by the traffic's, and gives it back if nobody takes it", async () => {
    const ids = MODEL.map(m => m.id), kept = nearsHeld(), full = ids.slice(0, NEAR_KEPT.desktop), mine = ids[NEAR_KEPT.desktop]!, other = ids[NEAR_KEPT.desktop + 1]!;
    for (const id of kept) setNearSource(id, null);
    const src = new Map<string, Awaited<ReturnType<typeof readNear>>>();
    for (const id of [...full, mine, other]) src.set(id, await readNear(id));
    vi.useFakeTimers();
    const rigs: ReturnType<typeof buildRig>[] = [];
    try {
      for (const id of full) { nearCame(id, src.get(id)!); rigs.push(buildRig(vehicleKind(id), 0)); }
      vi.advanceTimersByTime(60000);
      expect(nearsHeld().sort()).toEqual([...full].sort());
      // yours comes in, and another for the traffic just after: yours is still there when its rig's made
      nearCame(mine, src.get(mine)!);
      nearCame(other, src.get(other)!);
      vi.advanceTimersByTime(1500);
      expect(nearsHeld()).toContain(mine);
      rigs.push(buildRig(vehicleKind(mine), 0));
      // (the one nobody took goes; yours stays as long as you're in it)
      vi.advanceTimersByTime(60000);
      expect(nearsHeld()).toContain(mine);
      expect(nearsHeld()).not.toContain(other);
    } finally {
      vi.useRealTimers();
      for (const r of rigs) r.dispose();
      for (const id of nearsHeld()) setNearSource(id, null);
      for (const id of kept) setNearSource(id, await readNear(id));
    }
  }, 240000);

  it("works out where a car's lamps, door and plates are quickly enough to do in play", async () => {
    const id = MODEL[0]!.id;
    setNearSource(id, await readNear(id));
    const t0 = performance.now();
    modelMade(id);
    // (some 200,000 faces: 300 ms and more before, when a thing was made for each)
    console.info(`${id}'s rig parts in ${(performance.now() - t0).toFixed(0)} ms`);
    expect(performance.now() - t0).toBeLessThan(2000);
    setNearSource(id, null);
  }, 60000);
});

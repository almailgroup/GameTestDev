import type * as THREE from "three";
import { AT_REST, Jet, loadJet } from "../../world/real/military/jetModel";
import { JET_IDS, type JetId } from "../../world/real/military/types";
import type { JetStand, StoodJet } from "./hangar";

/** While making them: a few warplanes stood in a row (`?jet=f16,b52`), to try the flying with, till the air base has its own. */
export function standIn(scene: THREE.Scene, which: string, at: { x: number; z: number; yaw: number }, heightAt: (x: number, z: number) => number): JetStand & { all: StoodJet[] } {
  const all: StoodJet[] = [], taken = new Set<StoodJet>(); let along = 0;
  for (const id of which.split(",").filter((s): s is JetId => (JET_IDS as string[]).includes(s))) {
    const big = id === "b52" || id === "e767", off = along + (big ? 32 : 0); along += big ? 64 : 20;
    void loadJet(id).then(m => { const jet = new Jet(m), x = at.x + Math.cos(at.yaw) * off, z = at.z - Math.sin(at.yaw) * off, y = heightAt(x, z); jet.root.position.set(x, y, z); jet.root.rotation.y = at.yaw; jet.level("near"); jet.pose(AT_REST); scene.add(jet.root); all.push({ id, jet, x, y, z, yaw: at.yaw }); });
  }
  return {
    all, nearest: (x, z) => all.find(j => !taken.has(j) && Math.hypot(j.x + Math.sin(j.yaw) * 5 - x, j.z + Math.cos(j.yaw) * 5 - z) < (j.id === "b52" || j.id === "e767" ? 24 : 7)) ?? null,
    take: j => { taken.add(j); }, give: (j, gone) => { taken.delete(j); if (gone) { j.jet.root.removeFromParent(); all.splice(all.indexOf(j), 1); } },
  };
}

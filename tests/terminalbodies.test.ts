import * as THREE from "three";
import { expect, it } from "vitest";
import { Bodies } from "../src/world/real/airport/Bodies";
import { looksOf } from "../src/world/real/airport/cast";
import { ACROSS } from "../src/world/real/airport/pose";
import { playerAssets } from "./helpers/character";
import { withPeople } from "./helpers/robe";

it("Terminal 2's people are drawn together, each with their own colours, from one shader that has every piece put in", { timeout: 60000 }, async () => {
  const b = new Bodies(await withPeople(await playerAssets()), { mobile: false }), who = (id: number) => ({ id, nth: 0, seed: id * 77, role: "leaves", sort: "tourist", woman: id % 2 === 0, child: false, party: { all: [], sort: "tourist", seed: 1 } }) as never;
  let n = 0; for (const g = b.make(id => looksOf(who(id)), [false, false, false, false, false, true]); !g.next().done;) if (n++ % 50 === 0) await new Promise(r => setTimeout(r, 0));
  expect(b.ready).toBe(true); expect(b.batches.length).toBeLessThanOrEqual(2); expect(b.batches.reduce((s, q) => s + q.people.length, 0)).toBe(6);
  const p = b.poses.picture!.image; expect(p.width).toBe(ACROSS); for (const v of p.data as Uint16Array) if ((v & 0x7c00) === 0x7c00) throw new Error("a pose that isn't a number");
  const lib = THREE.ShaderLib.physical;
  for (const q of b.batches) {
    const sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; q.mat.onBeforeCompile(sh as never, null as never);
    for (const t of [sh.vertexShader, sh.fragmentShader]) { expect(t).toContain("texelFetch(uWho"); expect(t).not.toMatch(/uniform \w+ (uTintA|uTintB|uHair|uTiles|uLips)\b/); expect(t.match(/uniform highp sampler2D uWho;/g)).toHaveLength(1); }
    expect(sh.vertexShader).toContain("getIndirectIndex(gl_DrawID)"); expect(sh.vertexShader).not.toContain("#include <skinning_pars_vertex>"); expect(sh.fragmentShader).toContain("hallLight(transform"); expect(sh.fragmentShader).toContain("discard; }"); expect(sh.fragmentShader).toContain("directLight.color *= vAir.x");
    const w = q.who.image.width * 4, a = q.who.image.data as Float32Array, rows = new Set(q.people.map(d => a.slice(d.at * w, d.at * w + w).join())); expect(rows.size).toBe(q.people.length);
  }
  // one who sat when last seen, and stands when seen again (or somewhere else at once), stands: a change of stance in sight goes gently
  const d = b.people[0]!, a = d.batch!.now.image.data as Float32Array, mix = (): number => a[d.at * 8 + 2]!, at = (x: number, way: string, sat: number): void => b.place(0, x, 0, 0, 0, way, sat, 1, 1 / 60, 0, 0, 1);
  at(0, "sit0", 1); expect(mix()).toBe(0); at(0, "easy0", 0); expect(mix()).toBeGreaterThan(0.9);
  at(0, "sit0", 1); b.hide(0); at(0, "easy0", 0); expect(mix()).toBe(0); at(0, "sit0", 1); at(30, "easy0", 0); expect(mix()).toBe(0);
  b.dispose();
});

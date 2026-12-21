import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { acesTone, FOG, hazeAmount, hazeDepth, injectFog, onScreen } from "../src/world/env/fog3d";
import { FogSetting, loadFog, saveFog, type FogStore } from "../src/world/env/fogSetting";

/** the haze's optical depth summed in small steps along the ray (the density e^(−k·rise) from the eye's σ) */
function numeric(sigma: number, k: number, d: number, dy: number, n = 20000): number {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n;
    sum += sigma * Math.exp(-k * dy * s);
  }
  return sum * d / n;
}

const memory = (): FogStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
};

describe("the 3D haze", () => {
  it("integrates the height fog along a ray as a numeric sum does", () => {
    const k = 1 / 650;
    for (const [d, dy] of [[3000, 0], [3000, 0.2], [3000, -0.2], [2500, 300], [4000, -1500], [800, 600], [5000, -40], [1200, 1200]] as const) {
      const a = hazeDepth(4e-4, k, d, dy), b = numeric(4e-4, k, d, dy);
      expect(Math.abs(a - b) / b).toBeLessThan(1e-4);
    }
  });

  it("is dense low down and thin up high: a tower's top shows through more than its foot", () => {
    const k = 1 / 650, sigma = 4e-4;
    const foot = hazeAmount(sigma, k, 3000, 0), top = hazeAmount(sigma, k, 3000, 400);
    expect(top).toBeLessThan(foot);
    // from 1500 m up the same slant distance down to the ground hides less than along the ground
    const fromAir = hazeAmount(sigma * Math.exp(-k * 1500), k, 3000, -1500);
    expect(fromAir).toBeLessThan(foot);
    // and the same air both ways: looking up or down the same ray loses the same
    expect(hazeDepth(sigma, k, 3000, 400)).toBeCloseTo(hazeDepth(sigma * Math.exp(-k * 400), k, 3000, -400), 10);
  });

  it("reads 'kilometres' on a clear day: a little at a kilometre, most at the reach", () => {
    const reach = 9000, sigma = 3.9 / reach;
    expect(hazeAmount(sigma, 1 / 650, 1000, 0)).toBeLessThan(0.4);
    expect(hazeAmount(sigma, 1 / 650, reach, 0)).toBeGreaterThan(0.97);
    // (and the first few hundred metres stay crisp)
    expect(hazeAmount(sigma, 1 / 650, 300, 0)).toBeLessThan(0.05);
    expect(hazeAmount(sigma, 1 / 650, 300, 0)).toBeLessThan(0.5 * (1 - Math.exp(-hazeDepth(sigma, 1 / 650, 300, 0))));
  });

  it("tone maps as three.js's ACES does, and stays in range", () => {
    const c = acesTone(new THREE.Color(0, 0, 0), 1.05);
    expect(c.r).toBeCloseTo(0, 2);
    const w = acesTone(new THREE.Color(100, 100, 100), 1.05);
    expect(w.r).toBe(1);
    // (monotonic in brightness)
    let last = -1;
    for (let v = 0.01; v < 4; v *= 1.5) { const g = acesTone(new THREE.Color(v, v, v), 1.05).g; expect(g).toBeGreaterThan(last); last = g; }
    const s = onScreen(new THREE.Color(0.5, 0.5, 0.5), THREE.NoToneMapping, 1);
    expect(s.r).toBeCloseTo(0.7354, 3);
  });

  it("puts its shared uniforms into every material's program, through any onBeforeCompile of its own", () => {
    const plain = new THREE.MeshStandardMaterial();
    const sh = { uniforms: {} as Record<string, THREE.IUniform> };
    plain.onBeforeCompile(sh as never, null as never);
    expect(sh.uniforms.fogHeight).toBe(FOG.fogHeight);
    expect(sh.uniforms.fogSunCol).toBe(FOG.fogSunCol);

    const own = new THREE.MeshLambertMaterial();
    let ran = 0;
    const mine = (s: { uniforms: Record<string, THREE.IUniform> }) => { ran++; s.uniforms.mine = { value: 1 }; };
    own.onBeforeCompile = mine as never;
    const sh2 = { uniforms: {} as Record<string, THREE.IUniform> };
    own.onBeforeCompile(sh2 as never, null as never);
    expect(ran).toBe(1);
    expect(sh2.uniforms.mine).toBeDefined();
    expect(sh2.uniforms.fogEdge).toBe(FOG.fogEdge);
    // (three.js's program cache key still comes from the material's own function)
    expect(own.customProgramCacheKey()).toBe(mine.toString());
    expect(plain.customProgramCacheKey()).toBe(new THREE.MeshBasicMaterial().customProgramCacheKey());
    expect(plain.customProgramCacheKey()).not.toBe(own.customProgramCacheKey());

    // a chain (a material's hook calling the one before it) still injects, once each
    const before = own.onBeforeCompile;
    own.onBeforeCompile = (s, r) => { before.call(own, s, r); };
    const sh3 = { uniforms: {} as Record<string, THREE.IUniform> };
    own.onBeforeCompile(sh3 as never, null as never);
    expect(ran).toBe(2);
    expect(sh3.uniforms.fogTone).toBe(FOG.fogTone);

    // a ShaderMaterial's uniforms are its own: injected into them
    const sm = new THREE.ShaderMaterial({ uniforms: { a: { value: 1 } } });
    injectFog(sm);
    expect(sm.uniforms.fogHeight).toBe(FOG.fogHeight);
  });

  it("replaces three.js's fog chunks with ones that keep vFogDepth for the shaders that read it", () => {
    expect(THREE.ShaderChunk.fog_pars_vertex).toContain("vFogRay");
    expect(THREE.ShaderChunk.fog_pars_vertex).toContain("vFogDepth");
    expect(THREE.ShaderChunk.fog_vertex).toContain("vFogDepth = - mvPosition.z");
    expect(THREE.ShaderChunk.fog_pars_fragment).toContain("float fogAmount()");
    // (with the shared uniforms missing, 0, it's three.js's own fog)
    expect(THREE.ShaderChunk.fog_pars_fragment).toContain("fogHeight.z < 0.5");
    expect(THREE.ShaderChunk.fog_fragment).toContain("fogAmount()");
    // (the shader eases the haze in as hazeAmount does)
    expect(THREE.ShaderChunk.fog_pars_fragment).toContain("tau * tau / ( tau + 0.25 )");
  });
});

describe("the fog setting", () => {
  it("is on unless kept off, and is kept between visits", () => {
    const store = memory();
    expect(loadFog(store)).toBe(true);
    const env = { fogOn: true };
    const a = new FogSetting(env, store, "");
    expect(a.on).toBe(true);
    let told: boolean | null = null;
    a.onChange = on => { told = on; };
    a.toggle();
    expect(a.on).toBe(false);
    expect(env.fogOn).toBe(false);
    expect(told).toBe(false);
    // (the next visit)
    const env2 = { fogOn: true };
    const b = new FogSetting(env2, store, "");
    expect(b.on).toBe(false);
    expect(env2.fogOn).toBe(false);
    b.set(true);
    expect(new FogSetting({ fogOn: false }, store, "").on).toBe(true);
  });

  it("takes ?fog=0 / ?fog=1 over what's kept, and ignores what isn't its own", () => {
    const store = memory();
    saveFog(store, true);
    expect(loadFog(store, "?fog=0")).toBe(false);
    saveFog(store, false);
    expect(loadFog(store, "?world=real&fog=1")).toBe(true);
    expect(loadFog(store, "?fog=maybe")).toBe(false);
    store.data.set("nation965.fog.v1", "{not json");
    expect(loadFog(store)).toBe(true);
    store.data.set("nation965.fog.v1", JSON.stringify({ on: "no" }));
    expect(loadFog(store)).toBe(true);
    expect(loadFog(null)).toBe(true);
  });

  it("tells what shows it when it changes, and not when it doesn't", () => {
    const s = new FogSetting({ fogOn: true }, memory(), "");
    const seen: boolean[] = [];
    s.watch(on => seen.push(on));
    s.set(true);
    s.set(false);
    s.set(false);
    s.toggle();
    expect(seen).toEqual([false, true]);
  });
});

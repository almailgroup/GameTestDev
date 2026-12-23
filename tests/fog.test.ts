import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { acesTone, FOG, hazeAmount, hazeDepth, injectFog, onScreen } from "../src/world/env/fog3d";
import { Options } from "../src/engine/core/options";
import { CLOUD_QUALITY } from "../src/world/env/Clouds";
import { WEATHER } from "../src/world/env/Environment";
import { SkySetting } from "../src/world/env/skySetting";
import { FogSetting } from "../src/world/env/fogSetting";

/** the haze's optical depth summed in small steps along the ray (the density e^(−k·rise) from the eye's σ) */
function numeric(sigma: number, k: number, d: number, dy: number, n = 20000): number {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n;
    sum += sigma * Math.exp(-k * dy * s);
  }
  return sum * d / n;
}

const memory = (): { getItem(k: string): string | null; setItem(k: string, v: string): void; data: Map<string, string> } => {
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

describe("the haze setting", () => {
  const kept = (store = memory(), query = "") => new Options(store, { query, calm: false, working: true });

  it("is on unless kept off, and is kept between visits", () => {
    const store = memory(), env = { fogOn: false };
    const a = new FogSetting(env, kept(store));
    expect(a.on).toBe(true);
    expect(env.fogOn).toBe(true);
    a.toggle();
    expect(a.on).toBe(false);
    expect(env.fogOn).toBe(false);
    // (the next visit)
    const env2 = { fogOn: true }, b = new FogSetting(env2, kept(store));
    expect(b.on).toBe(false);
    expect(env2.fogOn).toBe(false);
    b.set(true);
    expect(new FogSetting({ fogOn: false }, kept(store)).on).toBe(true);
  });

  it("follows the settings menu, and the address for a visit", () => {
    const o = kept(), env = { fogOn: false };
    new FogSetting(env, o);
    o.set("graphics.fog", false);
    expect(env.fogOn).toBe(false);
    o.reset("graphics");
    expect(env.fogOn).toBe(true);
    expect(new FogSetting({ fogOn: true }, kept(memory(), "?world=real&fog=0")).on).toBe(false);
  });

  it("tells what shows it when it changes, and not when it doesn't", () => {
    const s = new FogSetting({ fogOn: true }, kept());
    const seen: boolean[] = [];
    s.watch(on => seen.push(on));
    s.set(true);
    s.set(false);
    s.set(false);
    s.toggle();
    expect(seen).toEqual([false, true]);
  });
});

describe("the hour, the day, the weather and the clouds as set", () => {
  const sky = () => ({ timeOfDay: 13.5, dayMinutes: 48, weather: "clear" as const, now: { ...WEATHER.clear }, clouds: { picked: null } }) as unknown as ConstructorParameters<typeof SkySetting>[0];

  it("follow the menu, are there on the next visit, and go back", () => {
    const store = memory(), o = new Options(store, { query: "", calm: false }), env = sky(), s = new SkySetting(env, o);
    s.setTime(22);
    o.set("world.day", 120);
    o.set("world.weather", "winter");
    o.set("graphics.clouds", "high");
    expect([env.timeOfDay, env.dayMinutes, env.weather, env.clouds.picked]).toEqual([22, 120, "winter", CLOUD_QUALITY.high]);
    env.timeOfDay = 23.5;
    s.leave();
    const next = sky();
    new SkySetting(next, new Options(store, { query: "", calm: false }));
    expect([next.timeOfDay, next.dayMinutes, next.weather, next.clouds.picked]).toEqual([23.5, 120, "winter", CLOUD_QUALITY.high]);
    o.reset("graphics");
    expect(env.clouds.picked).toBeNull();
  });

  it("an hour nobody chose isn't kept, and the weather comes over while the game's paused", () => {
    const store = memory(), o = new Options(store, { query: "", calm: false }), env = sky(), s = new SkySetting(env, o);
    env.timeOfDay = 20;
    s.leave();
    expect(o.has("world.time")).toBe(false);
    o.set("world.weather", "winter");
    for (let i = 0; i < 600; i++) s.comeOver(1 / 60);
    for (const k of Object.keys(WEATHER.winter) as (keyof typeof WEATHER.winter)[]) expect(env.now[k]).toBeCloseTo(WEATHER.winter[k], 1);
  });
});

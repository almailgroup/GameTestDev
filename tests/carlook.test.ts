import { describe, expect, it } from "vitest";
import { noDots, wearOf } from "../src/world/traffic/carLook";

describe("how every car's drawn", () => {
  it("what's carried across a face is read inside it, or there'd be rows of dots along its lines", () => {
    const sh = { vertexShader: "#include <uv_pars_vertex>\n#include <normal_pars_vertex>\nvarying vec3 vA; varying float b;\nflat varying vec4 vC;", fragmentShader: "#include <uv_pars_fragment>\n#include <normal_pars_fragment>\nvarying vec3 vA; varying float b;\nflat varying vec4 vC;" };
    noDots(sh);
    noDots(sh);
    for (const s of [sh.vertexShader, sh.fragmentShader]) {
      expect(s).toContain("centroid varying vec3 vA; centroid varying float b;");
      expect(s).toContain("\nflat varying vec4 vC;");
      expect(s).toMatch(/centroid varying vec3 vNormal/);
      expect(s).not.toMatch(/centroid centroid|flat centroid/);
      expect(s).not.toContain("#include <");
    }
  });

  it("most cars clean, some dusty, a few old ones faded; each the same every time", () => {
    const all = Array.from({ length: 4000 }, (_, i) => wearOf(i * 7 + 3));
    expect(wearOf(12345)).toBe(wearOf(12345));
    expect(all.every(w => w >= 0 && w <= 1)).toBe(true);
    const share = (f: (w: number) => boolean) => all.filter(f).length / all.length;
    expect(share(w => w > 0.93)).toBeGreaterThan(0.02);
    expect(share(w => w > 0.93)).toBeLessThan(0.08);
    expect(share(w => w < 0.51)).toBeGreaterThan(0.6);
  });
});

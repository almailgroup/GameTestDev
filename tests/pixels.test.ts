import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CLEAR, CLOUD_QUALITY, cloudSize } from "../src/world/env/Clouds";
import { skipDarkLights } from "../src/world/env/lightLoop";
import { makeWeatherMap, NEARBY } from "../src/world/env/noise";

describe("every light worked out only where it shines", () => {
  const src = THREE.ShaderChunk.lights_fragment_begin;

  it("is written into three.js's own light loop: lamps, beams and the sun", () => {
    // (if three.js rewords its loop the picture's still right, but every switched-off lamp costs again)
    expect(src).toContain("if ( pointLight.color != vec3( 0.0 ) ) {");
    expect(src).toContain("if ( spotLight.color != vec3( 0.0 ) ) {");
    expect(src).toContain("if ( directionalLight.color != vec3( 0.0 ) ) {");
    expect(src.match(/if \( directLight\.visible \) \{/g)).toHaveLength(2);
    expect(src.split("{").length).toBe(src.split("}").length);
  });

  it("leaves each loop as three.js unrolls it, with every light's own work in it", () => {
    // (three.js's own pattern: src/renderers/webgl/WebGLProgram.js)
    const loops = [...src.matchAll(/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*([A-Z_]+|\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g)];
    expect(loops.map(l => l[2])).toEqual(expect.arrayContaining(["NUM_POINT_LIGHTS", "NUM_SPOT_LIGHTS", "NUM_DIR_LIGHTS"]));
    for (const l of loops) {
      const body = l[3]!;
      expect(body.split("{").length, l[2]).toBe(body.split("}").length);
      if (/DIR|POINT|SPOT/.test(l[2]!)) expect(body).toContain("RE_Direct( directLight");
    }
  });

  it("changes nothing it doesn't know", () => {
    expect(skipDarkLights("void main() {}")).toBe("void main() {}");
  });
});

describe("the clouds step over clear sky", () => {
  const size = 128, map = makeWeatherMap(size), d = map.image.data as Uint8Array;

  it("the weather map tells the most cloud there is near each point", () => {
    const at = (x: number, y: number, c: number) => d[((((y % size) + size) % size) * size + (((x % size) + size) % size)) * 4 + c]!;
    NEARBY.forEach((r, k) => {
      const R = Math.round(r * size / 256);
      for (const [x, y] of [[0, 0], [17, 90], [64, 64], [127, 3], [100, 121]] as const) {
        let most = 0;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) most = Math.max(most, at(x + i, y + j, 0));
        expect(at(x, y, 2 + k)).toBe(most);
      }
    });
  });

  it("never steps further than the map vouches for, smoothed as it's read", () => {
    // (read up to 3 levels down: each texel there is 8 wide, and a read blends two of them)
    NEARBY.forEach((r, k) => { expect(CLEAR[k]!).toBeGreaterThan(0); expect(CLEAR[k]! + 12).toBeLessThanOrEqual(r); });
  });

  it("their picture never has more rays than its quality allows, whatever the window", () => {
    for (const q of Object.values(CLOUD_QUALITY)) for (const [w, h] of [[390, 844], [1920, 1080], [3024, 1964], [5120, 2880]] as const) {
      const [cw, ch] = cloudSize(w, h, q);
      expect(cw * ch).toBeLessThanOrEqual(q.most * 1.01);
      expect(cw).toBeLessThanOrEqual(Math.ceil(w * q.scale));
      expect(cw / ch).toBeCloseTo(w / h, 1);
    }
    expect(cloudSize(1920, 1080, CLOUD_QUALITY.medium)).toEqual([960, 540]);
  });
});

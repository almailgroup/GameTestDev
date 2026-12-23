import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { lit, type LitOptions } from "../src/world/env/shared";
import { facadeMaterial } from "../src/world/real/blocks/material";

/** the fragment shader a material's drawn with, three's own with ours put into it */
const fragment = (m: THREE.Material): string => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(sh, null as unknown as THREE.WebGLRenderer);
  return sh.fragmentShader;
};
const of = (o: LitOptions): string => fragment(lit(new THREE.MeshStandardMaterial(), o));

/** The scene has no picture of its surroundings for glass to mirror: without a mirror of our own it's black by day. */
describe("the Kit's glass and undersides", () => {
  it("mirrors the sky and the street in glass, and lights what looks down", () => {
    const f = of({ kit: true });
    // (three's own line is where they go in: a new three that words it otherwise would drop them without a word)
    expect(f).toContain("mix(outgoingLight, envMirror(reflect(gv, gn)), F)");
    expect(f).toMatch(/outgoingLight \+= diffuseColor\.rgb \* vec3\([^)]*\) \* 0\.9 \* dot\(uEnvSky/);
    expect(of({})).not.toContain("envMirror(reflect(");
  });

  it("gives the town's windows the same mirror", () => {
    const f = fragment(facadeMaterial());
    expect(f).toContain("envMirror(R)");
    expect(f.match(/vec3 envMirror\(/g)).toHaveLength(1);
  });
});

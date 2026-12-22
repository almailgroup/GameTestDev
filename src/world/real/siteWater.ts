/**
 * Standing water you can see into (a Kit `skin`): the Jahra pools', the Heritage Village lake's. A sheet of
 * it is drawn in its own colour, clearer where it's shallow (the Kit's `gloss`: how deep it is, 0 … 1),
 * so the mud, a wading bird's legs and a man's feet show through at its edge; small ripples run over it, and
 * seen low across it's the sky's.
 */
import * as THREE from "three";
import { ENV, lit } from "../env/shared";
import { Kit } from "../kit/Kit";
import { SKY } from "../kuwait/water";

let mat: THREE.MeshStandardMaterial | null = null;
export function pond(): THREE.MeshStandardMaterial {
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.13, metalness: 0, transparent: true, depthWrite: false });
  mat.name = "pond";
  mat.onBeforeCompile = sh => {
    sh.uniforms.pondTime = ENV.time;
    sh.uniforms.pondHaze = { value: SKY.horizon };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aFx;\nvarying vec2 vPond;\nvarying float vDeep;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPond = position.xz; vDeep = aFx.y;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float pondTime;\nuniform vec3 pondHaze;\nvarying vec2 vPond;\nvarying float vDeep;")
      // the sky in it: overhead's blue seen steeply, the horizon's pale haze far across
      .replace("vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;", `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
        { float up = 1.0 - saturate(dot(normalize(vViewPosition), normal)), f = up * up * up;
          outgoingLight = mix(outgoingLight, mix(uEnvSky, pondHaze * 0.82, smoothstep(0.8, 1.0, up) * 0.6), 0.04 + 0.42 * f * f + 0.14 * f); }`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        #include <normal_fragment_maps>
        {
          float pd = length(vViewPosition), near = 1.0 - smoothstep(20.0, 160.0, pd);
          vec2 p = vPond, t = vec2(0.0);
          float bend = sin(p.x * 0.21 + 1.3 * sin(p.y * 0.13)) + sin(p.y * 0.17 + 1.7);
          t += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 3.1 + bend * 1.3 - pondTime * 1.5);
          t += vec2(0.3, -0.95) * cos(dot(p, vec2(0.3, -0.95)) * 4.7 + bend * 2.1 - pondTime * 1.9) * 0.8;
          t += vec2(-0.7, 0.71) * cos(dot(p, vec2(-0.7, 0.71)) * 8.3 - bend * 1.6 - pondTime * 2.7) * 0.6;
          normal = normalize(normal + (viewMatrix * vec4(t.x, 0.0, t.y, 0.0)).xyz * 0.018 * (0.25 + 0.75 * near));
          float up = 1.0 - saturate(dot(normalize(vViewPosition), normal)), sheen = up * up * up * up;
          diffuseColor.a = mix(mix(0.3, 0.88, smoothstep(0.0, 1.0, vDeep)), 0.96, sheen);
        }`);
  };
  mat.customProgramCacheKey = () => "pond";
  return lit(mat);
}
Kit.SKINS.set("pond", { material: pond });

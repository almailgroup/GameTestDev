/**
 * Terminal 2's glass: from far off, or while there's nothing built behind it, as every tower's; near by you see
 * in through it, and from inside, out.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { Kit } from "../../kit/Kit";

/** 0: nothing's drawn behind the glass; 1: the halls are there to be seen */
export const CLEAR = { value: 0 };
let glass: THREE.MeshStandardMaterial | null = null;
/** the terminal's glass where there's a hall behind it (a Kit skin: siteAirport.ts builds it, maybe in a worker) */
export function frontGlass(): THREE.Material {
  if (glass) return glass;
  const m = glass = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }), { kit: true }), was = m.onBeforeCompile;
  m.name = "t2glass";
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r);
    sh.uniforms.uClear = CLEAR;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uClear;")
      .replace("#include <opaque_fragment>", `
        { vec3 gv = normalize(vEnvWP - cameraPosition), gn = transformDirectionByInverseViewMatrix(normal, viewMatrix); float c = abs(dot(gv, gn)), F = 0.05 + 0.95 * pow(1.0 - c, 4.0);
          // (from the street by day the hall's darker than the sky in its glass; at night it's the other way about; from inside it's all but clear)
          float a = gl_FrontFacing ? mix(0.34, 0.1, uEnvNight) : 0.07;
          float A = F * (gl_FrontFacing ? 1.0 : 0.3) + a;
          vec3 R = envMirror(reflect(gv, gn));
          vec3 seen = gl_FrontFacing ? mix(diffuseColor.rgb * 0.3, R, clamp(F / max(A, 0.01), 0.0, 1.0) * 0.9) : R * 0.35;
          outgoingLight = mix(outgoingLight, seen, uClear); diffuseColor.a = mix(1.0, clamp(A, 0.0, 1.0), uClear); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "t2glass1";
  return m;
}
Kit.SKINS.set("t2glass", { material: frontGlass });

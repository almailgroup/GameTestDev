/**
 * The terminals' glass: from far off, or while there's nothing built behind it, as every tower's; near by you see
 * in through it, and from inside, out.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { Kit } from "../../kit/Kit";

/** x 0: nothing's drawn behind the glass; 1: the halls are there to be seen; and which terminal's: its middle, in the world */
export const CLEAR = { value: new THREE.Vector3() };
/** the colour of a pane that shuts a doorway while there's nothing behind it, and isn't there when there is (it's drawn dark) */
export const SHUT = "#ff0000";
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
      .replace("#include <common>", "#include <common>\nuniform vec3 uClear;")
      .replace("#include <opaque_fragment>", `
        { vec3 gv = normalize(vEnvWP - cameraPosition), gn = transformDirectionByInverseViewMatrix(normal, viewMatrix); float c = abs(dot(gv, gn)), F = 0.05 + 0.95 * pow(1.0 - c, 4.0);
          // (from the street by day the hall's darker than the sky in its glass; at night it's the other way about)
          float a = gl_FrontFacing ? mix(0.3, 0.1, uEnvNight) : 0.07;
          float A = F * (gl_FrontFacing ? 1.0 : 0.62) + a; vec3 rr = reflect(gv, gn), R = envMirror(rr), seen;
          if (gl_FrontFacing) seen = mix(diffuseColor.rgb * 0.3, R, clamp(F / max(A, 0.01), 0.0, 1.0) * 0.9);
          else {
            // from inside: a little sea green in it, and the hall over it, soft: a pale floor, a warm band of shopfronts, lamps in rows under a dark roof
            float up = rr.y, side = dot(rr, vec3(gn.z, 0.0, -gn.x)), row = 0.5 + 0.5 * cos(side * 34.0), band = exp(-pow((up - 0.03) * 11.0, 2.0));
            vec3 room = mix(vec3(0.34, 0.3, 0.25), vec3(0.2, 0.17, 0.14), smoothstep(-0.12, 0.05, up)) + vec3(0.5, 0.36, 0.2) * band * (0.55 + 0.45 * cos(side * 13.0 + 1.0));
            room += vec3(0.95, 0.8, 0.56) * 0.5 * smoothstep(0.55, 1.0, row) * exp(-pow((up - 0.3) * 6.0, 2.0));
            seen = mix(vec3(0.05, 0.1, 0.1) * (0.25 + 0.75 * dot(uEnvSky, vec3(0.3, 0.5, 0.2))), room * 0.85, clamp(F * 0.62 / max(A, 0.01), 0.0, 1.0));
          }
          float cl = uClear.x * step(distance(vEnvWP.xz, uClear.yz), 700.0); outgoingLight = mix(outgoingLight, seen, cl); diffuseColor.a = mix(1.0, clamp(A, 0.0, 1.0), cl);
          if (vColor.r > 4.0 * (vColor.g + vColor.b)) { outgoingLight = vec3(0.012, 0.017, 0.02) + envMirror(rr) * 0.06; diffuseColor.a = 1.0 - cl; } }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "t2glass4";
  return m;
}
Kit.SKINS.set("t2glass", { material: frontGlass });

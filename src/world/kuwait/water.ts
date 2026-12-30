import * as THREE from "three";
import { WAVES } from "./waves";

/** The sky's colours (the fog fades to the horizon's). */
export const SKY = {
  top: new THREE.Color("#4f86c6"), horizon: new THREE.Color("#cfdde8"), sun: new THREE.Vector3(0.45, 0.62, 0.38).normalize(),
  /** the sun's (or moon's) light on the sea */
  sunColor: new THREE.Color().setRGB(1, 0.96, 0.88, THREE.SRGBColorSpace).multiplyScalar(1.35),
};

/** 0 … 1: how light the low sky is, for the pale colour the sea has looked at along it (black night has none) */
export const dayOnSea = (): number => Math.min(1, (SKY.horizon.r + SKY.horizon.g + SKY.horizon.b) / 0.9);

/** sRGB 0-1 values (as Unity's material inspector shows them) to a linear colour */
const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

/**
 * The Gulf, after the "ShoreLine" stylized water (HardArtcore, Unity; its "Tropical" preset),
 * rewritten for WebGL:
 * - four Gerstner waves that really move the surface near the camera, calming in the shallows;
 * - two scrolling normal-map samples for the small ripples;
 * - colour by depth (turquoise over the sand, deep blue further out), a pale horizon colour at
 *   a slant, wrapped sun light, a sharp sun glint and the sky's reflection;
 * - foam where the water meets the beach, on the wave crests, and bands rolling in to the shore;
 * - caustics on the seabed (drawn by the ground's shader, see `caustics` below).
 * Depth comes from the ground grid's heights, not a depth buffer.
 */
/**
 * `hole` is a square (x0, z0, x1, z1) the sea's left out of, and `cut` says how it's used: 0 not at
 * all, 1 nothing's drawn inside it (another area's own sea lies there), 2 nothing outside it.
 *
 * `shore` (the real-size world's): a finer field of the shore than the grid, as GLSL defining
 * `vec3 shoreAt(vec2 xz)` (signed distance, + land; the kind of shore 0 sand, 1 rock, 2 wall, 3 quay;
 * known 0/1), `float shoreSwell(vec2 xz)` (how much of the open sea's swell gets there, 0 … 1),
 * `vec4 shoreKinds(float)` (the kinds' weights) and `float shoreBed(e, kinds, floor)` (the
 * sea floor e m out), with its uniforms. Where it's known it gives the water's edge (nothing's drawn
 * over the land), the depth near the shore and where the surf breaks (on the beaches, not at walls).
 */
export interface WaterShore { glsl: string; uniforms: Record<string, THREE.IUniform> }

export function makeWater(height: Float32Array, coast: Float32Array, n: number, x0: number, z0: number, size: number, sea: number, hole = new THREE.Vector4(), cut = { value: 0 }, shore?: WaterShore): THREE.Mesh {
  const tex = (a: Float32Array) => {
    const t = new THREE.DataTexture(a, n, n, THREE.RedFormat, THREE.FloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    time: { value: 0 },
    hole: { value: null }, cut: { value: 0 },
    ground: { value: null }, coast: { value: null }, normalMap: { value: null }, foamTex: { value: null },
    gridMin: { value: new THREE.Vector2(x0, z0) }, gridSize: { value: size }, gridN: { value: n },
    sea: { value: sea },
    sunDir: { value: SKY.sun.clone() }, sunColor: { value: srgb(1, 0.96, 0.88).multiplyScalar(1.35) },
    skyTop: { value: SKY.top.clone() }, skyHorizon: { value: SKY.horizon.clone() },
    // the Tropical preset's deep colour, plus a darker open-sea blue for the Gulf
    deep: { value: srgb(0, 0.36, 0.56) }, ocean: { value: srgb(0.01, 0.17, 0.31) },
    // how fast the water soaks up red, green and blue light, per metre (clear seawater with a
    // little silt: red goes in a few metres, blue lasts longest)
    absorb: { value: new THREE.Vector3(0.36, 0.085, 0.07) },
    horizonColor: { value: srgb(0.7, 0.95, 1) }, foamColor: { value: srgb(1, 1, 1) },
    // seen from high up it's let go of into the far land's own sea (real/far/FarGround.ts): all there … gone, m off
    farOut: { value: new THREE.Vector2(1e8, 1e9) },
    // (and then, past its own charts, land and sea by the far land's pictures; how much of its pale slant there is)
    farLand: { value: null }, farCity: { value: null }, farLandAt: { value: new THREE.Vector4() }, farCityAt: { value: new THREE.Vector4() }, pale: { value: 1 },
    // (waves.ts: what floats goes by them too)
    waves: { value: WAVES.map(w => new THREE.Vector4(...w)) },
  }]);
  // (the sky's colours are shared, so the sea changes with the hour)
  uniforms.sunDir!.value = SKY.sun; uniforms.sunColor!.value = SKY.sunColor;
  uniforms.skyTop!.value = SKY.top; uniforms.skyHorizon!.value = SKY.horizon;
  uniforms.hole!.value = hole;
  uniforms.cut = cut;
  uniforms.ground!.value = tex(height);
  uniforms.coast!.value = tex(coast);
  uniforms.normalMap!.value = waterTexture("water-normal.png");
  uniforms.foamTex!.value = waterTexture("foam-noise.png");
  if (shore) Object.assign(uniforms, shore.uniforms);

  const common = /* glsl */ `
    uniform float time, gridSize, gridN, sea;
    uniform sampler2D ground, coast;
    uniform vec2 gridMin;
    // (the grid's points are the texture's texel centres: the first at half a texel in, the last half a texel from the end)
    vec2 gridUv(vec2 uv) { return uv * ((gridN - 1.0) / gridN) + 0.5 / gridN; }
    float gridDepthAt(vec2 xz) {
      vec2 uv = (xz - gridMin) / gridSize;
      bool inGrid = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
      return inGrid ? max(0.0, sea - texture2D(ground, gridUv(uv)).r) : 20.0;
    }
    // metres out from the coast (the coast grid is negative at sea)
    float gridOffshoreAt(vec2 xz) {
      vec2 uv = (xz - gridMin) / gridSize;
      bool inGrid = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
      return inGrid ? -texture2D(coast, gridUv(uv)).r : 3000.0;
    }
    // the shore there (signed distance, kind, known: see WaterShore), and from it the depth, the
    // distance out, the kinds and whether it's over the land
    #ifdef SHORE
      ${shore?.glsl ?? ""}
      vec3 shoreHere(vec2 xz) { return shoreAt(xz); }
      float depthFrom(vec2 xz, vec3 s) {
        float c = gridDepthAt(xz);
        if (s.z < 0.5) return c;
        if (s.x >= 0.0) return 0.0;
        // (a sea floor at least a metre and a half down near the shore, the depth grid's own far out:
        // the same as where the field isn't known yet, so a tile coming in doesn't show)
        float e = -s.x;
        return max(0.0, -shoreBed(e, shoreKinds(s.y), min(-c, -1.5 * (1.0 - smoothstep(100.0, 145.0, e)))));
      }
      float offshoreFrom(vec2 xz, vec3 s) { return s.z < 0.5 ? gridOffshoreAt(xz) : s.x <= -140.0 ? max(140.0, gridOffshoreAt(xz)) : -s.x; }
      vec4 kindsFrom(vec3 s) { return s.z < 0.5 ? vec4(1.0, 0.0, 0.0, 0.0) : shoreKinds(s.y); }
      // (nothing over the land: kilometres off, a beach a metre over the sea is within a step of the
      // depth buffer, and the water would show through it)
      bool overLand(vec2 xz, vec3 s) { return s.z < 0.5 ? -gridOffshoreAt(xz) > 0.5 : s.x > 0.3; }
      float swellAt(vec2 xz) { return shoreSwell(xz); }
      float riverAt(vec2 xz) { return shoreRiver(xz); }
    #else
      vec3 shoreHere(vec2 xz) { return vec3(0.0); }
      float depthFrom(vec2 xz, vec3 s) { return gridDepthAt(xz); }
      float offshoreFrom(vec2 xz, vec3 s) { return gridOffshoreAt(xz); }
      vec4 kindsFrom(vec3 s) { return vec4(1.0, 0.0, 0.0, 0.0); }
      bool overLand(vec2 xz, vec3 s) { return false; }
      float swellAt(vec2 xz) { return 1.0; }
      float riverAt(vec2 xz) { return 0.0; }
    #endif
    float seaDepthAt(vec2 xz) { return depthFrom(xz, shoreHere(xz)); }`;
  const shader = {
    vertexShader: /* glsl */ `
      invariant gl_Position;
      ${common}
      uniform vec4 waves[4];
      varying vec3 vWorld, vNormalW;
      varying float vCrest;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        float dist = distance(p.xz, cameraPosition.xz);
        // the mesh's spacing here (its rings widen with distance: see waterRings)
        float spacing = max(0.05 * (dist + 6.0), dist * 6.2832 / 384.0);
        // waves fade out far away, and calm down in the shallows so they don't climb the beach
        float d = clamp(seaDepthAt(p.xz) / 2.0, 0.0, 1.0);
        float fade = (1.0 - clamp((dist - 150.0) / 250.0, 0.0, 1.0)) * d * d * (3.0 - 2.0 * d) * swellAt(p.xz);
        float total = 0.0;
        for (int i = 0; i < 4; i++) total += clamp(waves[i].z, 0.0, 1.0);
        float norm = total > 1.0 ? 1.0 / total : 1.0;
        vec3 offset = vec3(0.0), tangent = vec3(1.0, 0.0, 0.0), binormal = vec3(0.0, 0.0, 1.0);
        float maxAmp = 0.0;
        for (int i = 0; i < 4; i++) {
          vec4 w = waves[i];
          vec2 dir = normalize(w.xy);
          float k = 6.28318 / w.w;
          float c = sqrt(9.8 / k);
          // a wave the mesh is too coarse to draw here is left to the ripples
          float weight = fade * (1.0 - smoothstep(w.w / 3.0, w.w / 2.0, spacing));
          float q = clamp(w.z, 0.0, 1.0) * norm;
          float a = q / k;
          maxAmp += a;
          a *= weight; q *= weight;
          float f = k * (dot(dir, p.xz) - c * time);
          float s = sin(f), co = cos(f);
          offset += vec3(dir.x * a * co, a * s, dir.y * a * co);
          tangent += vec3(-dir.x * dir.x * q * s, dir.x * q * co, -dir.x * dir.y * q * s);
          binormal += vec3(-dir.x * dir.y * q * s, dir.y * q * co, -dir.y * dir.y * q * s);
        }
        vec3 nrm = cross(binormal, tangent);
        vNormalW = dot(nrm, nrm) > 1e-8 ? normalize(nrm) : vec3(0.0, 1.0, 0.0);
        vCrest = clamp(offset.y / max(maxAmp, 1e-3), 0.0, 1.0);
        p += offset;
        vWorld = p;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${common}
      uniform sampler2D normalMap, foamTex;
      uniform vec3 sunDir, sunColor, skyTop, skyHorizon, deep, ocean, horizonColor, foamColor, absorb;
      varying vec3 vWorld, vNormalW;
      varying float vCrest;
      #include <fog_pars_fragment>

      // two scrolling normal-map samples on top of the waves' own normal
      vec3 ripples(vec3 p, vec3 n, float strength) {
        vec2 uv = p.xz * 0.15;
        float t = time * 0.05;
        vec3 n1 = texture2D(normalMap, uv + t * vec2(1.0, 0.3)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(normalMap, uv * 0.77 - t * vec2(0.4, 1.0)).xyz * 2.0 - 1.0;
        n1.xy *= strength; n2.xy *= strength;
        vec3 nt = normalize(vec3(n1.xy + n2.xy, n1.z * n2.z));
        vec3 T = normalize(cross(n, vec3(0.0, 0.0, 1.0)));
        vec3 B = cross(T, n);
        return normalize(T * nt.x + B * nt.y + n * nt.z);
      }
      // (read only where there may be foam: inside a branch, so how fast the picture changes across the screen is worked out beforehand)
      vec4 foamD;
      float foamNoise(vec2 uv, float k) { return textureGrad(foamTex, uv, foamD.xy * k, foamD.zw * k).r; }

      uniform vec4 hole;
      uniform float cut;
      uniform vec2 farOut;
      uniform float pale;
      uniform sampler2D farLand, farCity;
      uniform vec4 farLandAt, farCityAt;
      // outside the grid, seen from up high: is it land in the far pictures?
      bool farShore(vec2 xz) {
        vec2 uv = (xz - gridMin) / gridSize;
        if (farOut.y > 2e4 || (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0))))) return false;
        vec2 a = (xz - farCityAt.xy) * farCityAt.zw; bool c = all(greaterThan(a, vec2(0.02))) && all(lessThan(a, vec2(0.98)));
        return (c ? textureLod(farCity, a, 0.0).a : textureLod(farLand, (xz - farLandAt.xy) * farLandAt.zw, 0.0).a) > 0.5;
      }
      void main() {
        if (cut > 0.5) {
          bool inHole = vWorld.x > hole.x && vWorld.x < hole.z && vWorld.z > hole.y && vWorld.z < hole.w;
          if (inHole == (cut < 1.5)) discard;
        }
        vec3 here = shoreHere(vWorld.xz);
        if (overLand(vWorld.xz, here) || farShore(vWorld.xz)) discard;
        #ifdef DEPTH
          gl_FragColor = vec4(0.0);
          return;
        #endif
        float depth = depthFrom(vWorld.xz, here);
        float offshore = offshoreFrom(vWorld.xz, here);
        // the kind of shore: surf on the beaches, a lap of foam at the walls
        vec4 kinds = kindsFrom(here);
        float sandy = kinds.x + 0.5 * kinds.y, hard = kinds.z + kinds.w;
        float dist = length(vWorld - cameraPosition);
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 N = ripples(vWorld, normalize(vNormalW), 0.5);
        float cosV = clamp(dot(N, V), 0.0, 1.0);

        // How much of the seabed's light gets through: sunlight goes down to the bed and back up
        // to the eye, and water soaks up red first, then green, so sand shows turquoise in the
        // shallows and the bed disappears into blue further out.
        float path = depth + depth / max(V.y, 0.12);
        // (a river's silt hides its bed within a metre, and gives the water its own olive brown)
        float river = riverAt(vWorld.xz);
        vec3 through = exp(-(absorb + river * vec3(1.5, 1.7, 2.6)) * path);
        // the light the water itself scatters back (its own colour), where the bed is lost
        vec3 ambient = mix(skyHorizon, skyTop, 0.5 + 0.5 * N.y);
        float wrap = clamp(dot(N, sunDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 light = sunColor * wrap * 0.75 + ambient * 0.5;
        vec3 body = mix(deep, ocean, smoothstep(6.0, 22.0, depth)) * light;
        body = mix(body, vec3(0.2, 0.185, 0.11) * light, river);
        vec3 scatter = body * (1.0 - through) * 0.6;
        // the surface's mirror: the sky and a sharp sun glint (Schlick's Fresnel, with ShoreLine's
        // pale horizon colour at a slant)
        float fres = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
        // (close by, a wave's face turned from the eye isn't one flat mirror of the horizon but a
        // thousand small ones, most tilted up to the darker sky or showing the water)
        fres = mix(0.5 * (1.0 - exp(-fres / 0.5)), fres, smoothstep(60.0, 260.0, dist));
        vec3 R = reflect(-V, N);
        vec3 sky = mix(skyHorizon, skyTop, pow(clamp(R.y, 0.0, 1.0), 0.45));
        sky = mix(sky, horizonColor * pale, pow(1.0 - cosV, 4.0) * 0.3) * 0.75;
        vec3 H = normalize(sunDir + V);
        float nh = clamp(dot(N, H), 0.0, 1.0);
        vec3 glint = sunColor * smoothstep(0.3, 0.7, pow(nh, exp2(10.0 * 0.85 + 1.0)));
        // (from a plane: the waves are too small to see one by one, and their thousand mirrors, each tilted its own way, make one wide
        // soft patch of glitter under the sun, not a disc. Cox and Munk's: slopes spread as the wind makes them)
        float high = smoothstep(90.0, 420.0, cameraPosition.y) * smoothstep(150.0, 700.0, dist);
        if (high > 0.0) {
          vec2 lean = H.xz / max(H.y, 0.05); float spread = exp(-dot(lean, lean) / 0.045);
          float twinkle = 0.75 + 0.5 * (N.x + N.z) * 4.0;
          glint = mix(glint, sunColor * spread * clamp(twinkle, 0.35, 1.4) * 0.55 * (0.35 + 0.65 * clamp(fres * 6.0, 0.0, 1.0)), high);
        }

        // foam: where the water meets the sand, on the crests, and bands rolling in to the shore
        vec2 p = vWorld.xz;
        vec2 scroll = time * 0.05 * vec2(1.0, 0.6);
        float foam = 0.0;
        foamD = vec4(dFdx(p), dFdy(p));
        // (fine foam far away only shimmers: none there)
        float fine = 1.0 - smoothstep(120.0, 500.0, dist);
        if (fine > 0.0) {
          if (depth < 0.06) {
            // (the beaches slope gently, so a thin depth band is already a few metres wide)
            float s = 0.1;
            float th = mix(-s, 1.0 + s, clamp(depth / 0.06, 0.0, 1.0));
            foam = max(foam, 0.75 * (1.0 - 0.8 * hard) * smoothstep(th - s, th + s, foamNoise(p * 0.4 + scroll, 0.4)));
          }
          if (hard > 0.01 && offshore < 1.2) {
            // the wash against a wall's foot: a thin broken line hugging it
            float w = 1.0 - smoothstep(0.15, 1.2, offshore);
            foam = max(foam, hard * w * 0.7 * smoothstep(0.35, 0.75, foamNoise(p * 0.5 - scroll * 1.3, 0.5)));
          }
          // whitecaps only on the tops of the bigger waves
          float th = 1.0 - clamp(vCrest * vCrest * 0.35, 0.0, 1.0);
          if (th < 1.0 - 1e-4) foam = max(foam, smoothstep(th, th + 0.1, foamNoise(p * 0.2 - scroll * 0.7, 0.2)));
          // surf: bands spaced through the last 45 m before the beach, travelling in
          float range = 45.0, d = offshore / range;
          if (d < 1.0 && d > -0.05) {
            float phase = fract(d * 4.0 + time * 0.25);
            float band = 1.0 - clamp(abs(phase - 0.5) / 0.07, 0.0, 1.0);
            if (band > 0.0) foam = max(foam, clamp(band - foamNoise(p * 0.12, 0.12) * 0.5, 0.0, 1.0) * (1.0 - clamp(d, 0.0, 1.0)) * 0.7 * sandy * max(0.0, swellAt(p) * 1.14 - 0.14));
          }
          foam *= fine;
        }
        // soft at the water's edge
        float edge = smoothstep(0.0, 0.3, depth);

        // Drawn in two passes over what's already on screen: the first dims the seabed by what the
        // water lets through (and what the mirror and the foam cover), the second adds the water's
        // own light, the mirror and the foam.
        // (the haze: what's under the water has been laid in it already, so the first pass dims it as
        // it would anyway, and the second adds the water's own light less the haze, and the haze in
        // front of the water that the dimming took away)
        vec3 keep = mix(vec3(1.0), through * (1.0 - fres) * (1.0 - foam), edge);
        #ifdef DIM
          gl_FragColor = vec4(keep, 1.0);
          #include <colorspace_fragment>
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), smoothstep(farOut.x, farOut.y, dist));
        #else
          vec3 col = scatter * (1.0 - fres) * (1.0 - foam) + (sky * fres + glint) * (1.0 - foam) + foamColor * light * 0.85 * foam;
          gl_FragColor = vec4(col * edge, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #ifdef USE_FOG
            float hazed = fogAmount();
            vec3 kept = linearToOutputTexel(vec4(keep, 1.0)).rgb;
            gl_FragColor.rgb = gl_FragColor.rgb * (1.0 - hazed) + fogColourAt(vFogRay) * hazed * (1.0 - kept);
          #endif
          gl_FragColor.rgb *= 1.0 - smoothstep(farOut.x, farOut.y, dist);
        #endif
      }`,
  };
  const defs: Record<string, string> = shore ? { SHORE: "" } : {};
  const dim = new THREE.ShaderMaterial({
    ...shader, uniforms, defines: { DIM: "", ...defs }, fog: true, transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  });
  const add = new THREE.ShaderMaterial({
    ...shader, uniforms, defines: defs, fog: true, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  // before both, the sea's depth alone: a wave behind another isn't seen through it (its light was laid
  // on twice there, in hard white bands along the crests)
  const depths = new THREE.ShaderMaterial({ ...shader, uniforms, defines: { DEPTH: "", ...defs }, fog: true, transparent: true, depthWrite: true, colorWrite: false });
  const rings = waterRings();
  const mesh = new THREE.Mesh(rings, dim);
  const glow = new THREE.Mesh(rings, add);
  glow.frustumCulled = false;
  glow.renderOrder = 2;
  glow.name = "sea light";
  const first = new THREE.Mesh(rings, depths);
  first.frustumCulled = false;
  first.renderOrder = 0.5;
  first.name = "sea depth";
  mesh.add(glow, first);
  mesh.position.set(0, sea, 0);
  mesh.frustumCulled = false;
  mesh.name = "sea";
  mesh.renderOrder = 1;
  // the rings stay round the camera (snapped, so the waves don't swim)
  mesh.onBeforeRender = first.onBeforeRender = (_r, _s, camera) => {
    mesh.position.set(Math.round(camera.position.x * 2) / 2, sea, Math.round(camera.position.z * 2) / 2);
    mesh.updateMatrixWorld();
    // (only the slices of the rings in view, of those with any sea in them)
    const [from, n] = seaSlices(camera, sea, mesh.userData.open as Uint8Array | undefined);
    rings.setDrawRange(from * SLICE, n * SLICE);
  };
  return mesh;
}

/** the rings: how many, and the slices they're cut into, like a cake's; a slice's corners in the index */
const RINGS = 160, SEGS = 384, SLICE = (RINGS * 2 - 1) * 3;
const _way = new THREE.Vector3(), _at = new THREE.Vector3();

/**
 * Which slices of the sea a camera sees: the first, and how many (all of them, looking straight down).
 * `open`: whether there's any sea out that way, for each of so many equal parts of the round (none
 * given: everywhere); the slices at either end with none are left out.
 */
export function seaSlices(camera: THREE.Camera, sea: number, open?: ArrayLike<number>): [from: number, n: number] {
  const turn = Math.PI * 2, all: [number, number] = [0, SEGS], e = camera.matrixWorld.elements;
  // the view's four corners, as ways over the ground, from the middle's
  const mid = Math.atan2(-e[10]!, -e[8]!);
  let lo = 0, hi = 0, steep = 0;
  _at.setFromMatrixPosition(camera.matrixWorld);
  if (Math.hypot(e[8]!, e[10]!) < 0.15) return all;
  for (let k = 0; k < 4; k++) {
    _way.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, 0.5).applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld).sub(_at);
    const flat = Math.hypot(_way.x, _way.z), a = Math.atan2(_way.z, _way.x) - mid, d = a - turn * Math.round(a / turn);
    // (up or down past the upright: every way's in view)
    if (Math.abs(d) > 1.5) return all;
    lo = Math.min(lo, d); hi = Math.max(hi, d);
    steep = Math.max(steep, -_way.y / Math.max(flat, 1e-6));
  }
  // (the rings' middle is up to 40 cm from under the eye: that's more of a turn the nearer the nearest
  // water in view is; and a wave's crest leans over a little)
  const near = Math.max(0, _at.y - sea - 0.5) / Math.max(steep, 1e-6);
  if (near < 0.8) return all;
  const more = Math.asin(0.4 / near) + 0.04, one = turn / SEGS;
  let from = Math.floor((mid + lo - more) / one), to = Math.ceil((mid + hi + more) / one);
  if (open) {
    const m = open.length, at = (s: number) => open[Math.floor((((s % SEGS) + SEGS) % SEGS) * m / SEGS)];
    while (from < to && !at(from)) from++;
    while (to > from && !at(to - 1)) to--;
  }
  return to - from >= SEGS ? all : [((from % SEGS) + SEGS) % SEGS, to - from];
}

/** Rings round the centre, 30 cm apart at the middle and wider with distance, out to about 18 km:
 * fine detail for the waves near the camera, few triangles far away. Filed slice by slice, twice
 * round, so the slices from any one to any other are one run of the index. */
function waterRings(): THREE.BufferGeometry {
  const A = 6, B = 0.05;
  const pos: number[] = [0, 0, 0];
  for (let i = 1; i <= RINGS; i++) {
    const r = A * (Math.exp(B * i) - 1);
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
  }
  const idx: number[] = [];
  const at = (i: number, j: number) => 1 + (i - 1) * SEGS + (j % SEGS);
  for (let j = 0; j < SEGS * 2; j++) {
    idx.push(0, at(1, j + 1), at(1, j));
    for (let i = 1; i < RINGS; i++) {
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function waterTexture(name: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/water/${name}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

let causticsTex: THREE.Texture | null = null;
/** The caustics picture (light the waves focus on the seabed), shared with the ground's shader. */
export function caustics(): THREE.Texture {
  return causticsTex ??= waterTexture("caustics.png");
}

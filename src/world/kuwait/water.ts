import * as THREE from "three";

/** The sky's colours (the fog fades to the horizon's). */
export const SKY = { top: new THREE.Color("#4f86c6"), horizon: new THREE.Color("#cfdde8"), sun: new THREE.Vector3(0.45, 0.62, 0.38).normalize() };

/**
 * The Gulf: a sheet at sea level whose look comes from the satellite picture, the ground under it
 * (the grid's heights) and how far it is from the coast. Clear and turquoise over the sandy shallows, deep blue further out;
 * small waves (several sets of ripples, moving) catch the sky and the sun, more at a slant; and surf
 * rolls in on the beaches and breaks into foam at the water's edge.
 */
export function makeWater(height: Float32Array, coast: Float32Array, n: number, x0: number, z0: number, size: number, sea: number, sat: THREE.Texture): THREE.Mesh {
  const tex = (a: Float32Array) => {
    const t = new THREE.DataTexture(a, n, n, THREE.RedFormat, THREE.FloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    time: { value: 0 },
    ground: { value: null }, coast: { value: null }, sat: { value: null },
    gridMin: { value: new THREE.Vector2(x0, z0) }, gridSize: { value: size },
    sea: { value: sea },
    sunDir: { value: SKY.sun.clone() },
    skyTop: { value: SKY.top.clone() }, skyHorizon: { value: SKY.horizon.clone() },
    deep: { value: new THREE.Color("#0b4a6e") }, mid: { value: new THREE.Color("#127f95") }, shallow: { value: new THREE.Color("#46c9c0") },
  }]);
  uniforms.ground!.value = tex(height);
  uniforms.coast!.value = tex(coast);
  uniforms.sat!.value = sat;
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float time, gridSize, sea;
      uniform sampler2D ground, coast, sat;
      uniform vec2 gridMin;
      uniform vec3 sunDir, skyTop, skyHorizon, deep, mid, shallow;
      varying vec3 vWorld;
      #include <fog_pars_fragment>

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      // a set of ripples travelling along d: its slope (d/dx, d/dz)
      float dist;
      vec2 wave(vec2 p, vec2 d, float len, float amp, float speed) {
        // (waves much smaller than a pixel far away only shimmer: fade them)
        amp *= clamp(1.0 - dist / (len * 45.0), 0.0, 1.0);
        float k = 6.2832 / len;
        float ph = dot(p, d) * k + time * speed * k;
        return d * (amp * k * cos(ph));
      }
      void main() {
        vec2 uv = (vWorld.xz - gridMin) / gridSize;
        bool inGrid = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
        float floorY = inGrid ? texture2D(ground, uv).r : sea - 20.0;
        float shore = inGrid ? texture2D(coast, uv).r : -3000.0;
        float depth = max(0.0, sea - floorY);
        dist = length(vWorld - cameraPosition);
        vec3 V = normalize(cameraPosition - vWorld);

        // the surface's slope: long swells, then shorter chop, then fine ripples (fading with distance)
        vec2 p = vWorld.xz;
        vec2 s = wave(p, normalize(vec2(0.8, 0.6)), 23.0, 0.12, 2.2)
               + wave(p, normalize(vec2(0.3, 0.95)), 13.0, 0.06, 1.7)
               + wave(p, normalize(vec2(-0.6, 0.8)), 7.0, 0.035, 1.3)
               + wave(p, normalize(vec2(0.95, -0.3)), 3.1, 0.014, 0.9);
        float fine = clamp(1.0 - dist / 160.0, 0.0, 1.0);
        vec2 q = p * 0.9 + vec2(time * 0.35, time * 0.2);
        s += fine * 0.22 * (vec2(noise(q), noise(q + 31.7)) - 0.5);
        // calmer in the shallows
        s *= mix(0.35, 1.0, smoothstep(0.0, 3.0, depth));
        vec3 N = normalize(vec3(-s.x, 1.0, -s.y));

        // the water itself: turquoise over sand, darkening with depth
        vec3 body = mix(shallow, mid, smoothstep(0.3, 4.0, depth));
        body = mix(body, deep, smoothstep(4.0, 16.0, depth));
        // the satellite's colour of the water here (the Gulf's real shallows, sediment and depths)
        if (inGrid) {
          vec3 seen = texture2D(sat, vec2(uv.x, 1.0 - uv.y)).rgb;
          body = mix(body, seen, 0.8 * smoothstep(0.15, 1.2, depth));
        }
        // what the sky and sun put on it
        vec3 R = reflect(-V, N);
        vec3 sky = mix(skyHorizon, skyTop, pow(clamp(R.y, 0.0, 1.0), 0.45));
        float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
        float spec = pow(max(dot(R, sunDir), 0.0), 380.0) * 3.0 + pow(max(dot(R, sunDir), 0.0), 40.0) * 0.12;
        vec3 col = mix(body * (0.55 + 0.45 * max(dot(N, sunDir), 0.0)), sky, fres) + vec3(1.0, 0.96, 0.88) * spec;

        // surf: lines of waves rolling in to the beach, breaking into foam where it's shallow
        float rolling = sin(shore * 0.32 + time * 1.5 + noise(p * 0.05) * 6.0);
        float breakers = smoothstep(0.82, 1.0, rolling) * smoothstep(-28.0, -6.0, shore) * smoothstep(0.0, -1.5, shore);
        float edge = smoothstep(0.45, 0.05, depth) * (0.55 + 0.45 * noise(p * 0.7 + time * 0.6));
        float foam = clamp(max(breakers * (0.5 + 0.5 * noise(p * 0.4 - time * 0.3)), edge), 0.0, 1.0);
        col = mix(col, vec3(0.97, 0.98, 0.97), foam * 0.85);

        // see-through over the shallows (the sand shows), solid further out
        float alpha = mix(0.35, 0.97, smoothstep(0.0, 3.5, depth));
        alpha = max(alpha, fres * 0.9);
        alpha = max(alpha, foam * 0.85);
        alpha *= smoothstep(0.0, 0.05, depth + 0.02);
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
  const g = new THREE.PlaneGeometry(16000, 16000, 1, 1);
  g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.set(x0 + size / 2, sea, z0 + size / 2);
  mesh.name = "sea";
  mesh.renderOrder = 1;
  return mesh;
}

/** A sky dome: deep blue overhead fading to a hazy horizon, with a glow round the sun. */
export function makeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: SKY.top }, horizon: { value: SKY.horizon }, sunDir: { value: SKY.sun } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(horizon, top, pow(h, 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        c += vec3(1.0, 0.93, 0.8) * (pow(s, 900.0) * 4.0 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  sky.scale.setScalar(9000);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  sky.name = "sky";
  // follows the camera (see KuwaitMap's users), so it's always round you
  sky.onBeforeRender = (_r, _s, camera) => { sky.position.copy(camera.position); sky.updateMatrixWorld(); };
  return sky;
}

import * as THREE from "three";

/**
 * A blurred picture of the world all round, for glass to reflect: a pale sky, brighter at the
 * horizon, a sunny spot, and the sandy ground below. (Close enough to the playground's own sky and
 * floor that the reflections look like they belong; not a live reflection.)
 */
export function skyEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(10, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { sun: { value: new THREE.Vector3(0.45, 0.6, 0.35).normalize() } },
      vertexShader: "varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        uniform vec3 sun; varying vec3 d;
        void main() {
          vec3 top = vec3(0.42, 0.62, 0.9), horizon = vec3(0.92, 0.94, 0.95), ground = vec3(0.55, 0.5, 0.44);
          float y = d.y;
          vec3 c = y > 0.0 ? mix(horizon, top, pow(y, 0.5)) : mix(horizon * 0.8, ground, pow(-y, 0.35));
          float s = max(dot(normalize(d), sun), 0.0);
          c += vec3(1.0, 0.95, 0.85) * (pow(s, 600.0) * 30.0 + pow(s, 12.0) * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  sky.geometry.dispose();
  (sky.material as THREE.Material).dispose();
  return env;
}

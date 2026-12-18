import * as THREE from "three";

/**
 * The plain test area: a big flat ground with a 1 m grid (bold every 10 m), soft daylight with
 * shadows, and a height ruler to compare people against.
 */
export function buildPlain(scene: THREE.Scene, renderer: THREE.WebGLRenderer): { sun: THREE.DirectionalLight } {
  scene.background = new THREE.Color("#c9d8e6");
  scene.fog = new THREE.Fog("#c9d8e6", 45, 140);

  const hemi = new THREE.HemisphereLight("#e8f1ff", "#8a8470", 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff4e0", 2.4);
  sun.position.set(14, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = sun.shadow.camera;
  s.left = -28; s.right = 28; s.top = 28; s.bottom = -28; s.near = 1; s.far = 70;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  // the ground: one 10 m tile drawn once, repeated
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = "#b9b6ab";
  g.fillRect(0, 0, 1024, 1024);
  // a little texture so it doesn't look like plastic
  for (let i = 0; i < 9000; i++) {
    const v = 160 + Math.random() * 40;
    g.fillStyle = `rgba(${v},${v - 4},${v - 14},0.18)`;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  g.strokeStyle = "rgba(70,70,62,0.32)";
  g.lineWidth = 2;
  for (let i = 0; i <= 10; i++) {
    const x = (i * 1024) / 10;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 1024); g.stroke();
    g.beginPath(); g.moveTo(0, x); g.lineTo(1024, x); g.stroke();
  }
  g.strokeStyle = "rgba(50,50,44,0.55)";
  g.lineWidth = 6;
  g.strokeRect(0, 0, 1024, 1024);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(37, 37);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(
    // (round, inside the map's flat ground round the playground)
    new THREE.CircleGeometry(185, 96),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = "ground";
  scene.add(ground);

  scene.add(heightRuler());
  return { sun };
}

/** A post with marks every 5 cm from 1.50 m to 2.00 m, beside the middle. */
function heightRuler(): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(-1.1, 0, 0);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.05, 0.06), new THREE.MeshStandardMaterial({ color: "#f3f1ea", roughness: 0.6 }));
  post.position.y = 2.05 / 2;
  post.castShadow = true;
  grp.add(post);
  const mark = new THREE.MeshStandardMaterial({ color: "#20242a" });
  for (let cm = 150; cm <= 200; cm += 5) {
    const big = cm % 10 === 0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(big ? 0.2 : 0.12, 0.006, 0.065), mark);
    m.position.set(big ? 0.07 : 0.04, cm / 100, 0);
    grp.add(m);
    if (big) grp.add(label(`${(cm / 100).toFixed(1)} m`, 0.3, cm / 100));
  }
  return grp;
}

function label(text: string, x: number, y: number): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 96;
  const g = c.getContext("2d")!;
  g.font = "600 52px system-ui, sans-serif";
  g.fillStyle = "#20242a";
  g.textBaseline = "middle";
  g.fillText(text, 8, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set(0.32, 0.12, 1);
  s.position.set(x + 0.08, y, 0);
  return s;
}

/** A sign that always faces the camera: dark text on a light card, `height` metres tall. */
export function textSprite(text: string, height: number): THREE.Sprite {
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const font = "600 56px system-ui, sans-serif";
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 40;
  c.width = w;
  c.height = 88;
  g.font = font;
  g.fillStyle = "rgba(255,255,255,0.82)";
  g.beginPath();
  g.roundRect(0, 0, w, 88, 18);
  g.fill();
  g.fillStyle = "#20242a";
  g.textBaseline = "middle";
  g.fillText(text, 20, 46);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(mat);
  s.scale.set((height * w) / 88, height, 1);
  // up close a sign would fill the view (and cover you): it fades out as the camera comes near
  const at = new THREE.Vector3();
  s.onBeforeRender = (_r, _s, cam) => {
    const d = cam.position.distanceTo(s.getWorldPosition(at));
    mat.opacity = THREE.MathUtils.clamp((d - 2.5) / 3, 0, 1);
  };
  return s;
}

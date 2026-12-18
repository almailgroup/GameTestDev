import * as THREE from "three";

/**
 * The phone in the character's hand: a light-coloured slab phone with a white glass front, a
 * bezel above the screen (an earpiece slot and the front camera) and below it (a small slot), a
 * rounded metal frame and a glass back with a camera bump. No maker's logo or name. Sizes in metres.
 *
 * The screen's picture is drawn on the phone itself: the camera app's viewfinder (`show`) under the
 * screen's page (`showPage`), both lit up, and the cover glass over the whole front, which adds
 * only what it reflects (more at a slant, as glass does).
 *
 * Its local frame: x to the right of the screen, y up the screen, z out of the screen (towards the
 * person looking at it).
 */
export const PHONE = {
  w: 0.0716, h: 0.146, d: 0.0086, r: 0.0105,
  /** the bezels round the screen: at the sides, above and below */
  side: 0.0034, top: 0.0128, bottom: 0.0116,
  /** the screen's corners */
  screenR: 0.0016,
};

/** the layer the phone is drawn on: the main camera sees it; its own cameras don't */
export const PHONE_LAYER = 1;

function rounded(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** UVs from 0 to 1 across a flat shape's bounds (ShapeGeometry gives raw positions). */
function fitUV(g: THREE.BufferGeometry): void {
  g.computeBoundingBox();
  const b = g.boundingBox!, p = g.getAttribute("position"), uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x), (p.getY(i) - b.min.y) / (b.max.y - b.min.y));
  uv.needsUpdate = true;
}

export class PhoneModel {
  readonly group = new THREE.Group();
  /** the screen's surface: black, or the viewfinder */
  readonly screen: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  /** the screen's page (apps, the home screen), painted into a texture, over the viewfinder */
  readonly face: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  /** the cover glass over the whole front: it only adds what it reflects */
  readonly cover: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshPhysicalMaterial>;
  readonly screenSize = { w: PHONE.w - 2 * PHONE.side, h: PHONE.h - PHONE.top - PHONE.bottom };
  /** the screen's middle is this far up from the phone's (the bezel above it is a little taller) */
  readonly screenY = (PHONE.bottom - PHONE.top) / 2;
  /** where the lenses are, in the phone's frame: the main one on the back, the selfie one on the front */
  readonly rearLens = new THREE.Vector3(-PHONE.w / 2 + 0.0125, PHONE.h / 2 - 0.0125, -PHONE.d / 2 - 0.002);
  readonly frontLens = new THREE.Vector3(0.0095, PHONE.h / 2 - 0.0064, PHONE.d / 2 + 0.001);
  /** how bright the screen is, 0 (off) … 1 */
  brightness = 1;

  constructor() {
    const { w, h, d, r } = PHONE;
    const frame = new THREE.MeshStandardMaterial({ color: "#d9d6d0", metalness: 0.75, roughness: 0.28 });
    const back = new THREE.MeshPhysicalMaterial({ color: "#eeece7", metalness: 0, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
    // the white front round the screen, under the cover glass
    const bezel = new THREE.MeshStandardMaterial({ color: "#f3f2ee", metalness: 0, roughness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: "#2b2d30", metalness: 0.3, roughness: 0.5 });
    const lensGlass = new THREE.MeshStandardMaterial({ color: "#07080a", metalness: 0.6, roughness: 0.05 });
    const ring = new THREE.MeshStandardMaterial({ color: "#b9b5ae", metalness: 0.9, roughness: 0.25 });

    // the body: a rounded slab with well-rounded edges, as the frame of a phone is
    const bodyGeo = new THREE.ExtrudeGeometry(rounded(w - 0.003, h - 0.003, r - 0.0015), { depth: d - 0.003, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 5, curveSegments: 12 });
    bodyGeo.translate(0, 0, -(d - 0.003) / 2);
    const body = new THREE.Mesh(bodyGeo, frame);
    const faceShape = rounded(w - 0.0026, h - 0.0026, r - 0.0013);
    const backMesh = new THREE.Mesh(new THREE.ShapeGeometry(faceShape, 12), back);
    backMesh.position.z = -d / 2 - 0.00005;
    backMesh.rotation.y = Math.PI;
    const frontGeo = new THREE.ShapeGeometry(faceShape, 12);
    const front = new THREE.Mesh(frontGeo, bezel);
    front.position.z = d / 2 + 0.00005;

    const screenGeo = new THREE.ShapeGeometry(rounded(this.screenSize.w, this.screenSize.h, PHONE.screenR), 6);
    fitUV(screenGeo);
    this.screen = new THREE.Mesh(screenGeo, new THREE.MeshBasicMaterial({ color: "#000000", toneMapped: false }));
    this.screen.position.set(0, this.screenY, d / 2 + 0.0001);
    // (the layers over each other are a fraction of a millimetre apart: drawn in order, not by depth)
    this.screen.renderOrder = 1;
    this.face = new THREE.Mesh(screenGeo, new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, opacity: 0 }));
    this.face.position.set(0, this.screenY, d / 2 + 0.00015);
    this.face.renderOrder = 2;
    this.face.visible = false;

    // above the screen: the earpiece slot and the front camera; below it, a small slot
    const slot = (sw: number, sh: number, x: number, y: number) => {
      const m = new THREE.Mesh(new THREE.ShapeGeometry(rounded(sw, sh, sh / 2), 6), dark);
      m.position.set(x, y, d / 2 + 0.00012);
      m.renderOrder = 1;
      return m;
    };
    const earpiece = slot(0.0105, 0.0016, 0, h / 2 - 0.0064);
    const lower = slot(0.0062, 0.0019, 0, -h / 2 + 0.0058);
    const cam = new THREE.Mesh(new THREE.CircleGeometry(0.0012, 16), lensGlass);
    cam.position.set(this.frontLens.x, this.frontLens.y, d / 2 + 0.00012);
    cam.renderOrder = 1;

    // the glass: black (adds nothing of its own), smooth, reflecting the sky and the sun more at a
    // slant, as glass does, added over the lit screen
    this.cover = new THREE.Mesh(frontGeo, new THREE.MeshPhysicalMaterial({
      color: "#000000", roughness: 0.05, metalness: 0, envMapIntensity: 1.1,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.cover.position.z = d / 2 + 0.0004;
    this.cover.renderOrder = 4;

    // the camera bump on the back, top left (seen from the back): two lenses and a flash
    const bumpGeo = new THREE.ExtrudeGeometry(rounded(0.0215, 0.0215, 0.0062), { depth: 0.001, bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0004, bevelSegments: 2, curveSegments: 8 });
    const bump = new THREE.Mesh(bumpGeo, back);
    bump.position.set(-w / 2 + 0.0145, h / 2 - 0.0145, -d / 2 - 0.001);
    const lens = (x: number, y: number) => {
      const g = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.002, 24), ring);
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.0033, 0.0033, 0.0022, 24), lensGlass);
      outer.rotation.x = inner.rotation.x = Math.PI / 2;
      g.add(outer, inner);
      g.position.set(x, y, -d / 2 - 0.002);
      return g;
    };
    const flash = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.0008, 12), new THREE.MeshStandardMaterial({ color: "#f4efe2", roughness: 0.4 }));
    flash.rotation.x = Math.PI / 2;
    flash.position.set(-w / 2 + 0.021, h / 2 - 0.0085, -d / 2 - 0.0016);
    // side buttons
    const btn = (y: number, len: number, side: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.0012, len, 0.003), frame);
      b.position.set(side * (w / 2 + 0.0003), y, 0);
      return b;
    };
    this.group.add(body, backMesh, front, this.screen, this.face, earpiece, lower, cam, this.cover, bump, lens(this.rearLens.x, this.rearLens.y), flash,
      btn(0.03, 0.016, 1), btn(0.035, 0.01, -1), btn(0.018, 0.009, -1), btn(0.004, 0.009, -1));
    this.group.traverse(o => { o.layers.set(PHONE_LAYER); if ((o as THREE.Mesh).isMesh && o !== this.cover && o !== this.face) o.castShadow = true; });
    this.group.visible = false;
  }

  /** Show `tex` on the screen (null: black, under the page). */
  show(tex: THREE.Texture | null): void {
    const m = this.screen.material;
    if (m.map !== tex) {
      m.map = tex;
      m.needsUpdate = true;
    }
    m.color.setScalar(tex ? this.brightness : 0);
  }

  /** What the glass reflects (an environment map). */
  setEnvironment(env: THREE.Texture): void {
    this.cover.material.envMap = env;
    this.cover.material.needsUpdate = true;
  }

  /** Show the page (`tex`, null: none) over the screen, `brightness` 0 (off) … 1. */
  showPage(tex: THREE.Texture | null, brightness: number): void {
    const m = this.face.material;
    if (m.map !== tex) {
      m.map = tex;
      m.needsUpdate = true;
    }
    this.face.visible = !!tex && brightness > 0;
    m.opacity = brightness;
    m.color.setScalar(brightness);
  }

  /** The screen's corners in the world: top-left, top-right, bottom-right, bottom-left. */
  screenCorners(out: THREE.Vector3[]): THREE.Vector3[] {
    const { w, h } = this.screenSize, z = PHONE.d / 2 + 0.0001, y0 = this.screenY;
    this.group.updateMatrixWorld(true);
    const pts: [number, number][] = [[-w / 2, y0 + h / 2], [w / 2, y0 + h / 2], [w / 2, y0 - h / 2], [-w / 2, y0 - h / 2]];
    pts.forEach(([x, y], i) => (out[i] ??= new THREE.Vector3()).set(x, y, z).applyMatrix4(this.group.matrixWorld));
    return out;
  }

  dispose(): void {
    this.group.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => x.dispose());
    });
  }
}

/**
 * The lit signs on the roofs of the taxis waiting at Terminal 2's rank (the catalog's saloons have none): on each
 * car that's there, gone with it when it's driven off.
 */
import * as THREE from "three";
import type { CarSpot } from "../../env/carSpots";
import { vehicleKind } from "../../traffic/vehicles";
import { kerbSpots } from "./kerb";
import type { Dweller } from "./Terminal";

const MOST = 12;
export class TaxiSigns implements Dweller {
  private readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly at = kerbSpots().filter(s => s.category === "taxi");
  private readonly cars: CarSpot[] = [];
  private readonly mid = { x: 0, z: 0 };
  private wait = 0;
  /** `near`: the cars parked within so far of a place */
  constructor(scene: THREE.Object3D, private readonly near: (x: number, z: number, r: number, into: CarSpot[]) => CarSpot[]) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 72; const x = c.getContext("2d")!;
    x.fillStyle = "#f3c52e"; x.fillRect(0, 0, 256, 72); x.fillStyle = "#17181b"; x.font = "700 42px system-ui, sans-serif"; x.textBaseline = "middle"; x.textAlign = "center"; x.fillText("TAXI", 72, 38); x.fillText("تاكسي", 188, 36);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const g = new THREE.BoxGeometry(0.56, 0.16, 0.13), uv = g.getAttribute("uv") as THREE.BufferAttribute;
    // (the words fore and aft; the ends and the top plain)
    for (let k = 0; k < 16; k++) uv.setXY(k, 0.01, 0.05);
    this.mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 });
    this.mesh = new THREE.InstancedMesh(g, this.mat, MOST); this.mesh.name = "taxi signs"; this.mesh.count = 0; this.mesh.visible = false; this.mesh.frustumCulled = false;
    for (const s of this.at) { this.mid.x += s.x / this.at.length; this.mid.z += s.z / this.at.length; }
    scene.add(this.mesh);
  }
  update(dt: number, now: { at: { x: number; z: number }; night: number }): void {
    this.mat.emissiveIntensity = 0.12 + now.night * 0.9;
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.5;
    const l = this.cars; l.length = 0; if (Math.hypot(now.at.x - this.mid.x, now.at.z - this.mid.z) < 190) this.near(this.mid.x, this.mid.z, 90, l);
    let n = 0;
    for (const s of l) {
      if (n >= MOST || !this.at.some(b => Math.hypot(b.x - s.x, b.z - s.z) < 0.7)) continue;
      M.makeRotationY(s.yaw).setPosition(s.x, s.y + vehicleKind(s.kind).height + 0.075, s.z); this.mesh.setMatrixAt(n++, M);
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.map?.dispose(); this.mat.dispose(); this.mesh.dispose(); }
}
const M = new THREE.Matrix4();

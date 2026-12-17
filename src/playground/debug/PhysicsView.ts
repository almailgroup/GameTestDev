import * as THREE from "three";
import type { Player } from "../../engine/player/Player";
import type { ActiveRagdoll } from "../../engine/ragdoll/ActiveRagdoll";

/**
 * Show the physics (V): the player's capsule (green on the ground, amber on a steep slope, red in
 * the air), the crowd's capsules, how it actually moved (green) and the velocity the movement is pushing for (grey), the
 * ground's normal (blue) and where each foot found the ground (white dots; red when it found none).
 *
 * Bodies that are physics (hit, tripped, falling) show their parts (orange, each capsule's length and
 * width), their centre of mass (yellow, with a line down to the floor), where they'd need to step to
 * stop (red: the capture point), the middle of their feet (green), where a step is going (cyan) and
 * where the hands are reaching to break a fall (white).
 */
export class PhysicsView {
  private readonly group = new THREE.Group();
  private readonly capsule: THREE.LineSegments;
  private capsuleKey = "";
  private readonly vel = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 1, "#2fbf4a", 0.18, 0.1);
  private readonly want = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 1, "#8a929c", 0.18, 0.1);
  private readonly normal = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.6, "#2f7bf2", 0.12, 0.07);
  private readonly feet: THREE.Mesh[] = [];
  private readonly crowd: THREE.LineSegments[] = [];
  private readonly crowdMat = new THREE.LineBasicMaterial({ color: "#7a5cff", transparent: true, opacity: 0.55 });
  private readonly mat = new THREE.LineBasicMaterial({ color: "#2fbf4a", depthTest: false, transparent: true, opacity: 0.9 });
  /** the physical bodies: parts and markers, as coloured line segments rebuilt each frame */
  private readonly ragLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 }));

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    this.group.renderOrder = 10;
    scene.add(this.group);
    this.capsule = new THREE.LineSegments(new THREE.BufferGeometry(), this.mat);
    this.group.add(this.capsule, this.vel, this.want, this.normal, this.ragLines);
    for (const a of [this.vel, this.want, this.normal]) a.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.depthTest = false; });
    for (let i = 0; i < 2; i++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff", depthTest: false }));
      this.feet.push(dot);
      this.group.add(dot);
    }
  }

  get visible(): boolean {
    return this.group.visible;
  }

  set visible(v: boolean) {
    this.group.visible = v;
  }

  private static capsuleLines(radius: number, height: number): THREE.BufferGeometry {
    const g = new THREE.CapsuleGeometry(radius, Math.max(0.01, height - 2 * radius), 6, 12);
    g.translate(0, height / 2, 0);
    const e = new THREE.EdgesGeometry(g, 25);
    g.dispose();
    return e;
  }

  update(p: Player, crowd: { pos: THREE.Vector3; radius: number; height: number }[], bodies: ActiveRagdoll[] = []): void {
    if (!this.group.visible) return;
    this.drawBodies(bodies);
    this.capsule.visible = !p.active;
    const b = p.body, s = b.size;
    const key = `${s.radius.toFixed(3)}|${s.height.toFixed(3)}`;
    if (key !== this.capsuleKey) {
      this.capsule.geometry.dispose();
      this.capsule.geometry = PhysicsView.capsuleLines(s.radius, s.height);
      this.capsuleKey = key;
    }
    this.capsule.position.set(b.position.x, b.position.y, b.position.z);
    this.mat.color.set(b.ground === "ground" ? "#2fbf4a" : b.ground === "steep" ? "#e6a23c" : "#e5484d");

    const at = new THREE.Vector3(b.position.x, b.position.y + 0.05, b.position.z);
    const arrow = (a: THREE.ArrowHelper, x: number, z: number) => {
      const len = Math.hypot(x, z);
      a.visible = len > 0.05;
      if (!a.visible) return;
      a.position.copy(at);
      a.setDirection(new THREE.Vector3(x / len, 0, z / len));
      a.setLength(len * 0.35, 0.16, 0.09);
    };
    arrow(this.vel, b.velocity.x, b.velocity.z);
    arrow(this.want, p.move.vx, p.move.vz);
    this.normal.visible = b.ground !== "air";
    this.normal.position.copy(at);
    this.normal.setDirection(new THREE.Vector3(b.groundNormal.x, b.groundNormal.y, b.groundNormal.z));

    p.ik.contacts.forEach((c, i) => {
      const dot = this.feet[i]!;
      dot.position.copy(c.ground ?? c.foot);
      (dot.material as THREE.MeshBasicMaterial).color.set(c.ground ? "#ffffff" : "#e5484d");
    });

    // the crowd's capsules (pooled)
    while (this.crowd.length < crowd.length) {
      const l = new THREE.LineSegments(new THREE.BufferGeometry(), this.crowdMat);
      l.userData.key = "";
      this.crowd.push(l);
      this.group.add(l);
    }
    this.crowd.forEach((l, i) => {
      const c = crowd[i];
      l.visible = !!c;
      if (!c) return;
      const k = `${c.radius.toFixed(3)}|${c.height.toFixed(3)}`;
      if (l.userData.key !== k) { l.geometry.dispose(); l.geometry = PhysicsView.capsuleLines(c.radius, c.height); l.userData.key = k; }
      l.position.copy(c.pos);
    });
  }

  private drawBodies(bodies: ActiveRagdoll[]): void {
    const pos: number[] = [], col: number[] = [];
    const c = new THREE.Color();
    const line = (a: THREE.Vector3, b: THREE.Vector3, color: string) => {
      c.set(color);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    };
    const cross = (p: THREE.Vector3, size: number, color: string) => {
      line(new THREE.Vector3(p.x - size, p.y, p.z), new THREE.Vector3(p.x + size, p.y, p.z), color);
      line(new THREE.Vector3(p.x, p.y, p.z - size), new THREE.Vector3(p.x, p.y, p.z + size), color);
      line(new THREE.Vector3(p.x, p.y - size, p.z), new THREE.Vector3(p.x, p.y + size, p.z), color);
    };
    const q = new THREE.Quaternion(), m = new THREE.Vector3(), ax = new THREE.Vector3(), side = new THREE.Vector3();
    for (const a of bodies) {
      const r = a.ragdoll;
      for (const part of r.parts) {
        r.where(part.def.name, m);
        r.rotation(part.def.name, q);
        // the capsule: its line, and a cross-bar for its width at each end
        ax.set(0, 1, 0).applyQuaternion(q).multiplyScalar(part.length / 2);
        side.set(1, 0, 0).applyQuaternion(q).multiplyScalar(part.radius);
        const e1 = m.clone().add(ax), e2 = m.clone().sub(ax);
        line(e1, e2, "#ff8a3d");
        line(e1.clone().sub(side), e1.clone().add(side), "#ff8a3d");
        line(e2.clone().sub(side), e2.clone().add(side), "#ff8a3d");
      }
      const d = a.debug;
      cross(d.com, 0.06, "#ffd23d");
      line(d.com, new THREE.Vector3(d.com.x, a.spot(new THREE.Vector3()).y, d.com.z), "#ffd23d");
      if (a.state === "balance") {
        cross(d.capture, 0.05, "#ff4d4d");
        cross(d.support, 0.05, "#2fbf4a");
        line(d.support, d.capture, "#ff4d4d");
        if (d.target) cross(d.target, 0.07, "#3dd6ff");
      }
      for (const h of d.hands) cross(h, 0.05, "#ffffff");
    }
    const g = this.ragLines.geometry;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
    this.ragLines.visible = pos.length > 0;
  }
}

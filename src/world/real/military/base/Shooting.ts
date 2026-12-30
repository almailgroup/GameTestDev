/**
 * The rifle range at work (firing.ts says where and when): a small flash and a wisp of smoke at the muzzle, a hole in the paper, sand
 * jumping off the bank behind it, and the shot heard late by its distance. The men and their rifles are Soldiers.ts's.
 */
import * as THREE from "three";
import { BASE, toWorldUV } from "./layout";
import { CYCLE, FIRE, fireAt, inLine, turnAt, TURN } from "./firing";
import { toUV } from "./layout";

interface Puff { s: THREE.Sprite; t: number; life: number; from: number; to: number; dark: number; vx: number; vy: number; vz: number }
const PUFFS = 10, HOLES = 60;

/** a soft round smudge */
function smudge(): THREE.Texture {
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d")!, a = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  a.addColorStop(0, "rgba(255,255,255,1)"); a.addColorStop(0.45, "rgba(255,255,255,0.45)"); a.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = a; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Shooting {
  /** how far into the cycle, s; is somebody past the line */
  t = 0; stopped = false; shots = 0;
  /** the lane whose rifle's up (-1: none), and how far each lane's rifle has just been knocked back, 1 … 0 */
  up = -1; readonly kick = FIRE.lanes.map(() => 0);
  private calm = 0; private made: { group: THREE.Group; flash: THREE.Mesh; holes: THREE.InstancedMesh; puffs: Puff[] } | null = null; private flashFor = 0; private hole = 0;
  constructor(private readonly scene: THREE.Scene, private readonly o: { sound: (x: number, z: number) => void; day: () => number }) {}

  /** is anybody there who oughtn't to be? */
  static blocked(who: Iterable<{ x: number; z: number }>): boolean { for (const p of who) { const [u, v] = toUV(p.x, p.z); if (inLine(u, v)) return true; } return false; }

  /** each frame there's a man at the line: `muzzle(lane)` where his rifle ends, if he's there and has it up */
  update(dt: number, blocked: boolean, here: (lane: number) => boolean, muzzle: (lane: number, at: THREE.Vector3) => boolean): void {
    for (let i = 0; i < this.kick.length; i++) this.kick[i]! *= Math.exp(-dt * 11);
    if (blocked) { this.stopped = true; this.calm = 5; this.up = -1; this.t = Math.floor(this.t / TURN.long) * TURN.long; }
    else if ((this.calm -= dt) <= 0) {
      this.stopped = false; const was = turnAt(this.t); this.t = (this.t + dt) % CYCLE; const now = turnAt(this.t);
      // (an empty place: the next man's turn)
      if (now.lane >= 0 && !here(now.lane)) { this.up = -1; this.t = (now.lane + 1) * TURN.long; } else {
        this.up = now.up ? now.lane : -1;
        if (now.lane >= 0 && now.lane === was.lane && now.fired > was.fired && muzzle(now.lane, A)) this.fire(now.lane, A);
      }
    }
    this.show(dt);
  }
  hide(): void { if (this.made) this.made.group.visible = false; this.up = -1; this.kick.fill(0); }

  private get(): NonNullable<Shooting["made"]> {
    if (this.made) return this.made;
    const group = new THREE.Group(), map = smudge(), add = new THREE.MeshBasicMaterial({ map, color: "#ffd9a0", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); group.name = "rifle range: shots";
    // (two petals crossed along the barrel, one across it)
    const at: number[] = [], uv: number[] = [], quad = (a: number[], b: number[], c: number[], d: number[]) => { at.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); }, w = 0.05;
    quad([-w, 0, -0.06], [w, 0, -0.06], [w, 0, 0.3], [-w, 0, 0.3]); quad([0, -w, -0.06], [0, w, -0.06], [0, w, 0.3], [0, -w, 0.3]); quad([-0.08, -0.08, 0.03], [0.08, -0.08, 0.03], [0.08, 0.08, 0.03], [-0.08, 0.08, 0.03]);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    const flash = new THREE.Mesh(g, add); flash.visible = false; flash.frustumCulled = false; group.add(flash);
    const holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.011, 8), new THREE.MeshBasicMaterial({ color: "#14100c" }), HOLES); holes.count = 0; holes.frustumCulled = false; group.add(holes);
    const puffs = Array.from({ length: PUFFS }, (): Puff => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; group.add(s); return { s, t: 9, life: 1, from: 0.1, to: 0.6, dark: 1, vx: 0, vy: 0, vz: 0 }; });
    group.traverse(o => { o.raycast = () => {}; }); this.scene.add(group); return this.made = { group, flash, holes, puffs };
  }
  private puff(at: THREE.Vector3, col: string, life: number, from: number, to: number, dark: number, v: readonly [number, number, number]): void {
    const p = this.get().puffs.reduce((a, b) => (b.t / b.life > a.t / a.life ? b : a)); Object.assign(p, { t: 0, life, from, to, dark, vx: v[0], vy: v[1], vz: v[2] }); p.s.position.copy(at); p.s.material.color.set(col); p.s.material.rotation = Math.random() * 6.28;
  }
  private fire(lane: number, at: THREE.Vector3): void {
    const m = this.get(), dir = BASE.yaw + FIRE.turn, fx = Math.sin(dir), fz = Math.cos(dir), rx = Math.cos(dir), rz = -Math.sin(dir); this.shots++; this.kick[lane] = 1; this.flashFor = 0.045;
    m.flash.position.copy(at); m.flash.rotation.set(0, dir, 0); m.flash.scale.setScalar(0.8 + Math.random() * 0.5);
    // (a close group about the middle of his paper)
    const a = Math.random() * 6.283, r = 0.2 * Math.sqrt(Math.random()), [u, v] = fireAt(FIRE.lanes[lane]!, FIRE.far), [px, pz] = toWorldUV(u, v), sx = Math.cos(a) * r, sy = Math.sin(a) * r;
    H.makeRotationY(dir + Math.PI).setPosition(px + rx * sx - fx * 0.022, BASE.y + FIRE.high + sy, pz + rz * sx - fz * 0.022); m.holes.setMatrixAt(this.hole++ % HOLES, H); m.holes.count = Math.min(HOLES, this.hole); m.holes.instanceMatrix.needsUpdate = true;
    this.puff(at, "#cfcac0", 0.9, 0.06, 0.55, 0.3, [fx * 0.9, 0.25, fz * 0.9]);
    const on = FIRE.bank - 5 - FIRE.far; B.set(px + rx * sx * 1.2 + fx * on, BASE.y + 1.5 + sy, pz + rz * sx * 1.2 + fz * on); this.puff(B, "#cdb185", 1.5, 0.15, 1.3, 0.75, [-fx * 0.7, 1.1, -fz * 0.7]);
    this.o.sound(at.x, at.z);
  }
  private show(dt: number): void {
    const m = this.made; if (!m) return; m.group.visible = true; this.flashFor -= dt; m.flash.visible = this.flashFor > 0; const lit = 0.25 + 0.75 * this.o.day();
    for (const p of m.puffs) { p.t += dt; const k = p.t / p.life, s = p.s; if (k >= 1) { s.visible = false; continue; } s.visible = true; s.scale.setScalar(p.from + (p.to - p.from) * Math.sqrt(k)); s.material.opacity = p.dark * (1 - k) ** 1.5 * lit; const e = Math.exp(-dt * 2.2); p.vx *= e; p.vy = p.vy * e; p.vz *= e; s.position.x += p.vx * dt; s.position.y += p.vy * dt; s.position.z += p.vz * dt; }
  }
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), H = new THREE.Matrix4();

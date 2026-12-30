import * as THREE from "three";
import type { Jet } from "../../world/real/military/jetModel";
import { ENV } from "../../world/env/shared";
import type { Cue } from "../../engine/flight/pilot";
import { FULL } from "../../engine/flight/pilot";

/**
 * What a fighter's pilot sees on the glass before them: how fast, how high, which way, how hard it's turning, and over the land
 * itself the horizon, the rungs of its climb and where the plane is really going. It's written far away, as the real ones are: each
 * line lies on the thing outside it's about, wherever the head is, and only the glass shows it.
 *
 * One picture, 24° across round a point 5° under the nose, drawn afresh each frame it's looked through; each bit of the glass shows
 * the part of it that lies behind.
 */
export interface GlassTold {
  /** rad: nose up, right wing down; how far under the nose it's going, and how far to the right of it */
  pitch: number; roll: number; alpha: number; beta: number;
  /** degrees */ heading: number; /** m/s, as the display's */ speed: number; mach: number; g: number; /** m */ height: number; above: number; climb: number;
  burner: number; gear: number; /** degrees */ flaps: number; brake: boolean; /** "" or one word */ warn: string; pilot: string; unit: "kmh" | "mph"; cue: Cue | null; /** its weapons: what's chosen, how many are left, and whether it's safe */ arms: { name: string; left: number; safe: boolean } | null; /** the speed to lift off or come in at, as `speed`'s, or null */ want: number | null;
}
const HALF = Math.tan(12 * Math.PI / 180), DOWN = Math.tan(5 * Math.PI / 180), D = Math.PI / 180;
/** where on the picture (0 … 1, from its lower left) something lies that's `right` and `up` (tangents) of the nose (pure) */
export const onPicture = (right: number, up: number): [number, number] => [0.5 + right / (2 * HALF), 0.5 + (up + DOWN) / (2 * HALF)];
/** a horizon's rungs to draw, degrees, for a nose this far up: every five, near enough to show (pure) */
export function rungs(pitch: number, reach = 13): number[] { const p = pitch / D, out: number[] = []; for (let a = Math.ceil((p - reach) / 5) * 5; a <= p + reach; a += 5) if (Math.abs(a) <= 90) out.push(a); return out; }

export class GlassHud {
  private readonly canvas = document.createElement("canvas"); private readonly g: CanvasRenderingContext2D; private readonly texture: THREE.CanvasTexture;
  private readonly glass: THREE.Mesh[] = []; private readonly material: THREE.ShaderMaterial; private readonly eye = { value: new THREE.Vector3() };
  /** as much of it as the glass shows from the seat: degrees to each side, down and up */
  private wide = 7; private low = -11; private high = 1;
  /** the model's own panes, which darken what's behind them more than a clean canopy does from inside: only drawn from outside */
  private readonly panes: THREE.Object3D[] = []; private readonly own = new THREE.Group();
  private readonly n: number;

  constructor(readonly jet: Jet, eye: THREE.Vector3, mobile: boolean) {
    this.n = this.canvas.width = this.canvas.height = mobile ? 512 : 768; this.g = this.canvas.getContext("2d")!;
    const t = this.texture = new THREE.CanvasTexture(this.canvas); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPic: { value: t }, uEye: this.eye, uGlow: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute vec3 aPlane; varying vec3 vP; void main() { vP = aPlane; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPic; uniform vec3 uEye; uniform float uGlow; varying vec3 vP;
        void main() { vec3 d = vP - uEye; if (d.z < 0.05) discard; vec2 at = vec2(-d.x, d.y) / d.z, uv = vec2(0.5 + at.x / ${(2 * HALF).toFixed(6)}, 0.5 + (at.y + ${DOWN.toFixed(6)}) / ${(2 * HALF).toFixed(6)});
          float a = texture2D(uPic, uv).a;
          gl_FragColor = vec4(vec3(0.0, 1.0, 0.1) * uGlow, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // (over what's behind, as much as there's a line there; and the pane itself, the least bit darker)
          a *= 0.94; gl_FragColor = vec4(gl_FragColor.rgb * a, 0.035 + a * 0.965);
        }`,
    });
    for (const n of ["canopy", "screen", "hud"]) jet.part(n)?.traverse(o => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).transparent) this.panes.push(o); });
    if (jet.model.id === "f16") this.trim();
    const part = jet.part("hud"); if (!part) return;
    // (the F/A-18F's is the whole unit, with no pane of its own: ours stands in it, leant back as they are)
    if (jet.model.id === "f18") {
      this.panes.push(part);
      const [w, y0, z0, y1, z1] = PANE, lean = (y: number) => z0 + (z1 - z0) * (y - y0) / (y1 - y0), ym = y0 + (y1 - y0) * 0.72, pts = [[w, y0], [w, ym], [w * 0.5, y1], [-w * 0.5, y1], [-w, ym], [-w, y0]] as const;
      const at = new THREE.Float32BufferAttribute(pts.flatMap(([x, y]) => [x, y, lean(y)]), 3), geo = new THREE.BufferGeometry(); geo.setAttribute("position", at); geo.setAttribute("aPlane", at); geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
      const m = new THREE.Mesh(geo, this.material); m.renderOrder = 5; m.frustumCulled = false; this.own.add(m); this.glass.push(m);
      // (what holds it: a post up each side, a foot across)
      const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 }), bar = (x: number, y: number, a: number, b: number, h: number, d: number) => { const q = new THREE.Mesh(new THREE.BoxGeometry(a, h, d), dark); q.position.set(x, y, lean(y)); q.rotation.x = Math.atan2(z1 - z0, y1 - y0); q.rotation.z = b; this.own.add(q); };
      for (const s of [1, -1]) bar(s * (w + 0.004), (y0 + ym) / 2 - 0.01, 0.008, 0, ym - y0 + 0.03, 0.03); bar(0, y0 - 0.012, 2 * w + 0.016, 0, 0.022, 0.05);
      jet.root.add(this.own); this.reach(new THREE.Box3(new THREE.Vector3(-w, y0, z1), new THREE.Vector3(w, y1, z0)), eye); return;
    }
    jet.root.updateMatrixWorld(true); const back = jet.root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), V = new THREE.Vector3(), box = new THREE.Box3(), had: THREE.Mesh[] = [];
    part.traverse(o => { if (o instanceof THREE.Mesh && !o.userData.glassHud) had.push(o); });
    for (const o of had) {
      M.multiplyMatrices(back, o.matrixWorld); const from = o.geometry.getAttribute("position"), p = new Float32Array(from.count * 3);
      for (let i = 0; i < from.count; i++) { V.fromBufferAttribute(from, i).applyMatrix4(M).toArray(p, i * 3); box.expandByPoint(V); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", from); geo.setIndex(o.geometry.index); geo.setAttribute("aPlane", new THREE.BufferAttribute(p, 3));
      const m = new THREE.Mesh(geo, this.material); m.renderOrder = 5; m.userData.glassHud = true; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); m.frustumCulled = false; o.parent!.add(m); this.glass.push(m);
    }
    this.reach(box, eye);
  }
  /** what the F-16's canopy frame is made of, and without the display glass's top edge, which is modelled in with it: a centimetre of dark seen all but edge-on, that came out as a row of dots */
  private readonly trimmed: { mesh: THREE.Mesh; whole: THREE.BufferGeometry; less: THREE.BufferGeometry }[] = [];
  private trim(): void {
    const part = this.jet.part("canopy"), V = new THREE.Vector3(), M = new THREE.Matrix4(); if (!part) return; part.updateWorldMatrix(true, true); const back = part.matrixWorld.clone().invert();
    part.traverse(o => {
      if (!(o instanceof THREE.Mesh) || (o.material as THREE.Material).transparent) return; const whole = o.geometry as THREE.BufferGeometry, ix = whole.index, p = whole.getAttribute("position"); if (!ix) return; M.multiplyMatrices(back, o.matrixWorld);
      // (in the canopy's own frame, from its hinge, so it's the same with it up)
      const rim = (i: number) => { V.fromBufferAttribute(p, i).applyMatrix4(M); return V.y > 0.37 && Math.abs(V.x) < 0.06 && V.z > 1.35 && V.z < 1.42; }, keep: number[] = [];
      for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2); if (!rim(a) && !rim(b) && !rim(c)) keep.push(a, b, c); }
      const less = new THREE.BufferGeometry(); for (const k of Object.keys(whole.attributes)) less.setAttribute(k, whole.getAttribute(k)); less.setIndex(keep); this.trimmed.push({ mesh: o, whole, less });
    });
  }
  /** how much of the picture shows on glass this big, from the seat */
  private reach(box: THREE.Box3, eye: THREE.Vector3): void {
    const far = (box.min.z + box.max.z) / 2 - eye.z, deg = (v: number) => Math.atan2(v, far) / D; if (far > 0.1) { this.wide = Math.min(10.5, deg(box.max.x)); this.low = Math.max(-16, deg(box.min.y - eye.y)); this.high = Math.min(6, deg(box.max.y - eye.y)); }
    this.low = Math.max(this.low, HIDDEN[this.jet.model.id] ?? -90);
  }

  /** `eye`: where the camera is, in the plane's own frame */
  update(eye: THREE.Vector3, s: GlassTold, t: number): void {
    const { g, n } = this, k = n / (2 * HALF) * D; /* px a degree, near the middle */ this.eye.value.copy(eye); this.material.uniforms.uGlow!.value = 0.42 + 0.02 * ENV.night.value;
    const cx = n / 2, cy = n * (1 - onPicture(0, 0)[1]), W = this.wide * (CLEAR[this.jet.model.id] ?? 0.96), size = Math.min(1.15, this.wide * 0.155) * k, mid = (this.low + Math.min(this.high, 2)) / 2;
    const X = (deg: number) => cx + deg * k, Y = (deg: number) => cy - deg * k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, n, n); g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = Math.max(1.5, 0.085 * k); g.lineCap = "round"; g.textBaseline = "middle"; g.font = `600 ${size.toFixed(1)}px Inter, "DejaVu Sans Mono", monospace`;
    const say = (w: string, x: number, y: number, align: CanvasTextAlign = "left") => { g.textAlign = align; g.fillText(w, x, y); };
    const line = (...p: number[]) => { g.beginPath(); g.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.stroke(); };
    // ---- on the world: the horizon and the rungs, round the way it's going; clear of the figures at each side ----
    const off = s.beta / D, in_ = W * 0.6;
    g.save(); g.beginPath(); g.rect(X(-in_), this.high > 3 ? Y(this.high - 2.6) : 0, 2 * in_ * k, this.high > 3 ? n : Y(this.low + 2.4)); g.clip();
    g.translate(cx, cy); g.rotate(-s.roll); const sway = clamp(off, -2, 2) * k;
    for (const a of rungs(s.pitch)) {
      const y = -(a - s.pitch / D) * k, r = a === 0 ? W * 1.1 * k : W * 0.3 * k, gap = (a === 0 ? 1.05 : W * 0.17) * k, tick = (a > 0 ? 1 : -1) * 0.35 * k;
      if (a < 0) g.setLineDash([0.42 * k, 0.3 * k]);
      line(sway - r, y, sway - gap, y); line(sway + gap, y, sway + r, y); g.setLineDash([]);
      if (a) { line(sway - r, y, sway - r, y + tick); line(sway + r, y, sway + r, y + tick); g.font = `600 ${(size * 0.72).toFixed(1)}px Inter, monospace`; say(String(Math.abs(a)), sway + r + 0.25 * k, y + tick * 0.6); }
    }
    g.restore(); g.font = `600 ${size.toFixed(1)}px Inter, "DejaVu Sans Mono", monospace`;
    // ---- the nose, and the way it's really going ----
    line(X(-0.7), Y(0), X(-0.35), Y(0), X(-0.18), Y(-0.28), X(0), Y(0), X(0.18), Y(-0.28), X(0.35), Y(0), X(0.7), Y(0));
    const lim = W * 0.55, px = clamp(off, -lim, lim), py = clamp(-s.alpha / D, this.low + 2.6, this.high - 0.5), held = px !== off || py !== -s.alpha / D, fx = X(px), fy = Y(py), r = 0.3 * k;
    g.beginPath(); g.arc(fx, fy, r, 0, Math.PI * 2); g.stroke(); line(fx - r, fy, fx - 0.75 * k, fy); line(fx + r, fy, fx + 0.75 * k, fy); line(fx, fy - r, fx, fy - 0.6 * k); if (held) line(fx - r, fy - r, fx + r, fy + r);
    if (s.cue) { // (down to a runway: two lines, to be flown to till they cross on it)
      const x = clamp(-s.cue.right / FULL.right, -1, 1) * 1.9 * k, y = clamp(s.cue.over / FULL.over, -1, 1) * 1.9 * k, l = 1.5 * k; g.setLineDash([0.2 * k, 0.22 * k]); line(fx + x, fy - l, fx + x, fy + l); line(fx - l, fy + y, fx + l, fy + y); g.setLineDash([]);
    }
    // ---- the figures: speed to the left, height to the right, heading along the bottom ----
    const box = (x: number, y: number, w: string, right: boolean) => { const l = g.measureText(w).width + 0.5 * k, h = size * 1.45, x0 = right ? x - l : x; g.strokeRect(x0, y - h / 2, l, h); say(w, right ? x - 0.25 * k : x + 0.25 * k, y + size * 0.06, right ? "right" : "left"); };
    const L = X(-W * 0.93), R = X(W * 0.93), row = size * 1.35, y0 = Y(mid + 1), small = `600 ${(size * 0.84).toFixed(1)}px Inter, monospace`, v = s.speed * (s.unit === "mph" ? 2.236936 : 3.6);
    box(L, y0, String(Math.round(v)), false); box(R, y0, String(s.above < 300 ? Math.max(0, Math.round(s.above)) : Math.round(s.height / 10) * 10), true);
    g.font = small; say(s.above < 300 ? "R" : "", R, y0 - row, "right"); say(`M ${s.mach.toFixed(2)}`, L, y0 + row); say(`G ${s.g.toFixed(1)}`, L, y0 + 2 * row - size * 0.15); const c = Math.round(s.climb); say(`${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(c)}`, R, y0 + row, "right");
    if (s.want !== null) { const w = Math.round(s.want * (s.unit === "mph" ? 2.236936 : 3.6) / 5) * 5; say(`${v < w - 8 ? "↑" : v > w + 14 ? "↓" : "="} ${w}`, L, y0 - row); }
    if (s.burner > 0.02) say("AB", R, y0 + 2 * row - size * 0.15, "right"); else if (s.brake) say("BRK", R, y0 + 2 * row - size * 0.15, "right");
    const hy = Y(this.high > 3 ? this.high - 1.7 : this.low + 1.25), step = W * 0.052; g.save(); g.beginPath(); g.rect(X(-W * 0.62), hy - 2 * k, W * 1.24 * k, 3.4 * k); g.clip();
    for (let a = Math.ceil((s.heading - 16) / 5) * 5; a <= s.heading + 16; a += 5) { const x = X((a - s.heading) * step), ten = a % 10 === 0; line(x, hy - 0.5 * k, x, hy - (ten ? 0.95 : 0.75) * k); if (ten && Math.abs(a - s.heading) > 4.2) say(String(((a / 10) % 36 + 36) % 36).padStart(2, "0"), x, hy + 0.05 * k, "center"); }
    g.restore(); say(String(Math.round(s.heading) % 360).padStart(3, "0"), X(0), hy + 0.05 * k, "center"); line(X(-0.25), hy - 1.35 * k, X(0), hy - 1.05 * k, X(0.25), hy - 1.35 * k);
    // (at the glass's foot, or under the lines above where that's no lower)
    const foot = (rows: number): number => Math.max(Y(this.low + 2.6), y0 + rows * row - size * 0.3);
    if (s.pilot) say(s.pilot, R, foot(3), "right"); if (s.gear > 0.02 && s.gear < 0.98) say("GEAR", L, foot(3)); else if (s.gear >= 0.98) say(s.flaps > 1 ? `GR F${Math.round(s.flaps)}` : "GR DN", L, foot(3)); else if (s.flaps > 1) say(`F${Math.round(s.flaps)}`, L, foot(s.arms ? 4 : 3));
    if (s.arms && !(s.gear > 0.02)) say(s.arms.safe ? "SAFE" : `${ARM[s.arms.name] ?? ""} ${s.arms.left}`, L, y0 + 3 * row - size * 0.3);
    if (s.warn && t % 0.5 < 0.32) { g.font = `700 ${(size * 1.35).toFixed(1)}px Inter, monospace`; say(s.warn, X(0), Y(mid - 1.6), "center"); }
    this.texture.needsUpdate = true;
  }
  set seen(on: boolean) { for (const m of this.glass) m.visible = on; this.own.visible = on; for (const p of this.panes) p.visible = !on; for (const t of this.trimmed) t.mesh.geometry = on ? t.less : t.whole; }
  /** (the glass's own shapes are the model's: only what's ours goes) */
  dispose(): void { this.seen = false; for (const m of this.glass) m.removeFromParent(); this.own.removeFromParent(); this.own.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); for (const t of this.trimmed) t.less.dispose(); this.texture.dispose(); this.material.dispose(); }
}
const clamp = THREE.MathUtils.clamp;
const ARM: Record<string, string> = { Cannon: "GUN", Missile: "MSL", Bomb: "BMB" };
/** how much of the pane's width there is between what holds it, as the seat sees it */
const CLEAR: Partial<Record<string, number>> = { f16: 0.8, f18: 0.84 };
/** what the board before it hides of the pane's foot from the seat: nothing's written lower than this, degrees */
const HIDDEN: Partial<Record<string, number>> = { f15: -5.4, a10: -10.5 };
/** the F/A-18F's: half its width; its foot, up and ahead; its top */
const PANE = [0.088, 3.265, 6.885, 3.462, 6.735] as const;

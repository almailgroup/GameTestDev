import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Bearing, PLAIN } from "../../engine/animation/Bearing";
import { StandPose } from "../../engine/animation/StandPose";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import type { BodyParams } from "../../engine/character/params";
import type { FramePipeline } from "../../engine/core/pipeline";
import type { Look, Mirror } from "./mirror";

/**
 * The room you see yourself in while you choose what to wear: a plain studio with a second of you in it,
 * standing as you stand in the street, in whatever's picked that moment. Drawn instead of the game while the
 * menu's wardrobe is up (nothing of the game's seen then, so it costs a phone less than the menu's other
 * pages), and gone, with all it took, when the menu is.
 */

/** where the camera looks (a share of your height), how much of you it has in the box (m, of 1.8), and round from the front (radians) */
const VIEWS: Record<Look, { at: number; tall: number; round: number }> = {
  all: { at: 0.5, tall: 2.12, round: 0.32 },
  head: { at: 0.905, tall: 0.62, round: 0.5 },
  face: { at: 0.925, tall: 0.42, round: 0.3 },
  chest: { at: 0.62, tall: 1.05, round: 0.55 },
  feet: { at: 0.07, tall: 0.62, round: 0.6 },
};
const FOV = 24, IDLE = "M_Relaxed_Stand_Idle_Loop";
const ease = (a: number, b: number, k: number) => a + (b - a) * k;

export class Dressing {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
  private readonly scene = new THREE.Scene();
  private readonly key = new THREE.DirectionalLight("#fff1de", 2.5);
  private readonly rim = new THREE.DirectionalLight("#a9c8ff", 0.9);
  private room: THREE.WebGLRenderTarget | null = null;
  private you: { c: Character; stand: StandPose; bearing: Bearing } | null = null;
  private readonly spare: { dispose(): void }[] = [];
  // (as it stands now: it glides to what's asked)
  private at = VIEWS.all.at;
  private tall = VIEWS.all.tall;
  private round = VIEWS.all.round;
  private cut = true;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly assets: CharacterAssets, private readonly mirror: Mirror, small: boolean) {
    const { scene, key, rim } = this, keep = <T extends { dispose(): void }>(t: T): T => { this.spare.push(t); return t; };
    scene.background = new THREE.Color("#2a3138");
    // the floor, run up into the wall behind: no corner to see
    const bend: THREE.Vector2[] = [new THREE.Vector2(0, 0), new THREE.Vector2(3.4, 0)];
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; bend.push(new THREE.Vector2(3.4 + 1.8 * Math.sin(a), 1.8 * (1 - Math.cos(a)))); }
    bend.push(new THREE.Vector2(5.2, 7));
    // (seen from inside only: to have all of you in, the camera's back past the wall, which mustn't be in the way; and the floor goes on out to it)
    const grey = keep(new THREE.MeshStandardMaterial({ color: "#6d7780", roughness: 0.95, side: THREE.BackSide }));
    const floor = new THREE.Mesh(keep(new THREE.LatheGeometry(bend, 64)), grey), out = new THREE.Mesh(keep(new THREE.RingGeometry(3.3, 38, 48).rotateX(Math.PI / 2)), grey);
    out.position.y = -0.002;
    floor.receiveShadow = true;
    key.position.set(1.9, 3.4, 3);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(small ? 1024 : 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 5;
    Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, top: 1.6, bottom: -1.3, near: 1, far: 9 });
    key.target.position.y = 0.95;
    rim.position.set(-2.4, 2.8, -2.6);
    rim.target.position.y = 1.1;
    scene.add(floor, out, key, key.target, rim, rim.target, new THREE.HemisphereLight("#dbe8f7", "#8a7f72", 0.75));
  }

  /** Is there somebody to see (the first moment, there isn't yet)? */
  get ready(): boolean { return !!this.you; }

  /** Put this on. */
  wear(p: BodyParams): void {
    if (!this.room) {
      const made = new THREE.PMREMGenerator(this.renderer), like = new RoomEnvironment();
      this.room = made.fromScene(like, 0.04);
      like.dispose();
      made.dispose();
      this.scene.environment = this.room.texture;
      this.scene.environmentIntensity = 0.38;
    }
    if (this.you) { this.you.c.apply(p); return; }
    const c = new Character(this.assets, p);
    c.playAt(IDLE, 0.4, 0);
    this.scene.add(c.root);
    this.you = { c, stand: new StandPose(c), bearing: new Bearing(c, PLAIN, 0.37) };
    // (settled before it's seen: the stance eases in over a third of a second)
    for (let i = 0; i < 24; i++) this.pose(1 / 30);
    this.cut = true;
  }

  private pose(dt: number): void {
    const { you } = this;
    if (!you) return;
    you.c.play(IDLE, 0.25);
    you.c.update(dt);
    you.c.root.updateMatrixWorld(true);
    you.stand.apply(1, dt);
    you.bearing.apply(dt, { yaw: 0, v: 0, turn: 0, on: 1, arms: false });
  }

  update(dt: number): void {
    const { mirror: m, camera, you } = this;
    this.pose(Math.min(dt, 1 / 15));
    const v = VIEWS[m.look], k = this.cut ? 1 : 1 - Math.exp(-dt * 7);
    this.cut = false;
    const size = (you?.c.params.height ?? 180) / 180;
    // (nearer: towards half of what the view has, and a little up, to the chest and the face, from all of you)
    this.tall = ease(this.tall, v.tall * (1 - 0.6 * m.near), k);
    this.at = ease(this.at, v.at + (m.look === "all" ? 0.26 * m.near : 0), k);
    this.round = ease(this.round, v.round - m.turned, k);
    // your box on the screen: the picture's middle put on its middle, and what's to be seen as high as it is (or as wide)
    const of = this.renderer.domElement, W = of.clientWidth || innerWidth, H = of.clientHeight || innerHeight, b = m.box, wide = m.look === "all" ? 0.95 : this.tall * 0.95;
    const high = Math.max(this.tall / Math.max(b.h, 1), wide / Math.max(b.w, 1)) * H * size;
    const dist = high / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)), y = this.at * 1.8 * size;
    const lift = m.look === "feet" ? 0.3 : m.look === "all" ? 0.06 : 0.02;
    camera.position.set(Math.sin(this.round) * dist * Math.cos(lift), y + dist * Math.sin(lift), Math.cos(this.round) * dist * Math.cos(lift));
    camera.lookAt(0, y, 0);
    camera.aspect = W / H;
    camera.setViewOffset(W, H, W / 2 - (b.x + b.w / 2), H / 2 - (b.y + b.h / 2), W, H);
    // (the lights go round with the camera: whichever way you're turned, it's you who turns)
    for (const [l, x, z] of [[this.key, 1.9, 3], [this.rim, -2.4, -2.6]] as const) {
      const c = Math.cos(this.round), s = Math.sin(this.round);
      l.position.x = x * c + z * s;
      l.position.z = z * c - x * s;
    }
  }

  render(pipeline: FramePipeline): void {
    const r = this.renderer, was = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = true;
    pipeline.render(this.scene, this.camera);
    r.shadowMap.autoUpdate = was;
    // (the game's own shadows are drawn anew when it's back)
    r.shadowMap.needsUpdate = true;
  }

  dispose(): void {
    this.you?.c.root.removeFromParent();
    this.you?.c.dispose();
    this.you = null;
    this.key.dispose();
    this.rim.dispose();
    this.room?.dispose();
    for (const t of this.spare) t.dispose();
  }
}

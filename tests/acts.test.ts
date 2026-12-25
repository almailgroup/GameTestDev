import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EyeCam, sidestep } from "../src/engine/core/EyeCam";
import { EYE_PITCH } from "../src/engine/core/FollowCamera";
import { locomotionClips } from "../src/engine/motion/Matcher";
import { Bearing } from "../src/engine/animation/Bearing";
import { Punch } from "../src/engine/combat/Punch";
import { personaOf, type Persona } from "../src/engine/character/persona";
import { Idles } from "../src/engine/player/idles";
import { findLedge } from "../src/engine/player/Mantle";
import { pickTraversal, traversalClips } from "../src/engine/player/Traversal";
import { staticSense } from "../src/engine/player/senseStatic";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { Crowd } from "../src/playground/crowd/Crowd";
import { actAssets, Bench, STEP } from "./helpers/bench";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/**
 * The player's actions, a frame at a time: nothing pops as one hands over to the next. A pop is a
 * joint whose turning changes by tens of degrees between one frame and the next (a walk's worst is
 * about 6, a sprint's about 23).
 */
let b: Bench;
beforeAll(async () => {
  vi.spyOn(Math, "random").mockImplementation(seeded(3));
  b = await Bench.make(await actAssets());
}, 120000);

const F = { z: 1 };
const said = (f: { snap: number; snapBone: string; t: number; action: string; clip: string }) => `${f.snap.toFixed(1)} ${f.snapBone} @${f.t.toFixed(2)} ${f.action}/${f.clip}`;

describe("leaving the ground", () => {
  it("a standing jump takes off without a leg snapping (the feet let go of the ground at once)", () => {
    b.start(0, 0);
    b.hold(1.0, {}, "settle");
    b.hold(0.5, { jump: true }, "takeoff");
    b.hold(0.45, {}, "air");
    b.hold(1.2, {}, "land");
    // (was 53.6: a thigh, held to the ground by its foot as the body left it)
    expect(b.worst("takeoff").snap, said(b.worst("takeoff"))).toBeLessThan(16);
    expect(b.worst("air").snap, said(b.worst("air"))).toBeLessThan(22);
    expect(b.worst("land").snap, said(b.worst("land"))).toBeLessThan(16);
    // he did leave the ground, and came down on it
    expect(Math.max(...b.frames.map(f => f.y))).toBeGreaterThan(0.4);
    expect(b.p.action).toBe("idle");
  });

  it("a hop on the spot: his legs come down out of their tuck in good time, not all at once as he lands", () => {
    // how far his head is above where he stands, a frame at a time, from the top of the hop to the ground
    const HEAD = new THREE.Vector3(), tick = b.tick.bind(b), rise: number[] = [], clips: string[] = [];
    b.start(0, 0);
    b.hold(1.0, {}, "settle");
    b.tick = intent => { tick(intent); if (b.p.body.ground === "air" && b.p.body.velocity.y < 0) { rise.push(b.p.character.bone("Head")!.getWorldPosition(HEAD).y - b.p.character.root.position.y); clips.push(b.p.character.playing); } };
    try { b.hold(0.5, { jump: true }, "takeoff"); b.hold(0.6, {}, "air", () => b.p.body.ground !== "air"); } finally { b.tick = tick; }
    let most = 0;
    for (let i = 1; i < rise.length; i++) most = Math.max(most, Math.abs(rise[i]! - rise[i - 1]!));
    // (0.142 m in a frame, 8.5 m/s: the landing began a tenth of a second before the ground)
    expect(most).toBeLessThan(0.11);
    expect(clips.filter(c => /Land/.test(c)).length).toBeGreaterThanOrEqual(11);
  });

  it("a running jump: the same, and no slower off the ground than the clip's own push", () => {
    b.start(0, 0);
    b.hold(2.2, { ...F, mode: "sprint" }, "run");
    const n = b.hold(0.4, { ...F, mode: "sprint", jump: true }, "takeoff", () => b.p.body.ground === "air");
    b.hold(0.4, { ...F, mode: "sprint" }, "takeoff");
    b.hold(0.5, { ...F, mode: "sprint" }, "air");
    b.hold(1.2, { ...F, mode: "sprint" }, "land");
    expect(n).toBeLessThanOrEqual(2);
    expect(b.worst("takeoff").snap, said(b.worst("takeoff"))).toBeLessThan(16);
    expect(b.worst("air").snap, said(b.worst("air"))).toBeLessThan(20);
  });

  it("walking off a 1.5 m edge: the leg left behind isn't held to the edge, and the landing has no frame of walking in it", () => {
    b.start(40, -3, 0, 1.52);
    b.hold(0.6, {}, "settle");
    b.hold(2.2, { ...F, mode: "walk" }, "walkoff");
    b.hold(1.2, { ...F, mode: "walk" }, "after");
    // (was 60.7: the knee, in the second frame of the landing clip)
    expect(b.worst("after").snap, said(b.worst("after"))).toBeLessThan(24);
    const fall = b.frames.findIndex(f => f.action === "fall"), land = b.frames.findIndex((f, i) => i > fall && f.action !== "fall");
    expect(fall).toBeGreaterThan(0);
    // from the frame he touches down, the landing clip and nothing else until it's played out
    for (const f of b.frames.slice(land, land + 6)) expect(f.clip, `${f.t.toFixed(3)} ${f.action}`).toMatch(/Jump_F_Land/);
    // and no foot under the floor he lands on
    expect(Math.min(...b.frames.slice(land).map(f => f.foot))).toBeGreaterThan(-0.03);
  });

  it("walking off a 3.2 m edge: no snap as he goes over", () => {
    b.start(50, -1.2, 0, 3.22);
    b.hold(0.6, {}, "settle");
    b.hold(1.5, { ...F, mode: "walk" }, "walkoff");
    // (was 59.9: the knee of the leg left on the edge)
    expect(b.worst("walkoff").snap, said(b.worst("walkoff"))).toBeLessThan(16);
  });
});

describe("from his own eyes", () => {
  // the game's own camera for it, on the body as it's drawn: (x to the right, y ahead of the view)
  const watch = (mx: number, my: number, mode: "walk" | "sprint", secs = 4) => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 500), eye = new EyeCam(cam);
    const V = new THREE.Vector3(), HEAD = new THREE.Vector3(), was = new THREE.Vector3();
    b.start(0, 0);
    let stepping = false, seen = 0, lo = 9, hi = -9, vy = 0, up = 0, n = 0;
    for (let i = 0; i < secs * 60 + 60; i++) {
      const x = i >= 60 ? mx : 0, y = i >= 60 ? my : 0;
      stepping = sidestep(x, y, stepping);
      // (he faces +z, and the view with him: the camera's own turn for that is half a turn)
      b.tick({ x: -x, z: y, mode, face: stepping, aimYaw: 0 });
      const c = b.p.character;
      b.p.fromEyes = true;
      eye.update(STEP, true, c.root.position, c.bone("Head")!.getWorldPosition(HEAD), c.scale, Math.PI, EYE_PITCH.level, Math.hypot(b.p.move.vx, b.p.move.vz));
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      // (settled into it: two and a half seconds after setting off)
      if (i >= 210) {
        for (const bone of ["hand_l", "hand_r", "middle_02_l", "middle_02_r"]) {
          c.bone(bone)!.getWorldPosition(V).project(cam);
          if (V.z < 1 && Math.abs(V.x) < 1 && Math.abs(V.y) < 1) seen++;
        }
        const v = (cam.position.y - was.y) / STEP;
        if (n++ > 0) up = Math.max(up, Math.abs(v - vy) / STEP);
        vy = v;
        lo = Math.min(lo, cam.position.y); hi = Math.max(hi, cam.position.y);
      }
      was.copy(cam.position);
    }
    return { seen, bob: hi - lo, up };
  };

  it("walking, the picture rises and falls a little with each step and no more (it was 5.8 cm, 6.3 m/s²), and no hand is held up in it", () => {
    const walk = watch(0, 1, "walk");
    expect(walk.seen).toBe(0);
    expect(walk.bob).toBeGreaterThan(0.012);
    expect(walk.bob).toBeLessThan(0.035);
    expect(walk.up).toBeLessThan(3.2);
  });

  it("running too (5.9 cm, 8.5 m/s²), and stepping sideways and back", () => {
    const run = watch(0, 1, "sprint");
    expect(run.seen).toBe(0);
    expect(run.bob).toBeLessThan(0.036);
    expect(run.up).toBeLessThan(3.4);
    for (const [x, y] of [[1, 0], [-1, 0], [0, -1]] as const) {
      const step = watch(x, y, "walk");
      expect(step.seen, `${x} ${y}`).toBe(0);
      expect(step.bob, `${x} ${y}`).toBeLessThan(0.04);
      expect(step.up, `${x} ${y}`).toBeLessThan(3.2);
    }
  });
});

describe("from his own eyes, in what throws his head about", () => {
  // the game's camera on him through each: how far it's left from where his eyes are
  const through = (act: () => void) => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 500), eye = new EyeCam(cam);
    const HEAD = new THREE.Vector3();
    const tick = b.tick.bind(b), out = { off: 0, under: 0, behind: 0 };
    b.tick = intent => {
      tick(intent);
      const c = b.p.character, yaw = b.p.move.heading + Math.PI, s = c.scale;
      b.p.fromEyes = true;
      eye.update(STEP, true, c.root.position, c.bone("Head")!.getWorldPosition(HEAD), s, yaw, EYE_PITCH.level, Math.hypot(b.p.move.vx, b.p.move.vz));
      if (eye.share < 1) return;
      // (where the eyes are: the camera's own place for them, with nothing smoothed)
      const dx = cam.position.x - (HEAD.x - Math.sin(yaw) * 0.09 * s), dy = cam.position.y - (HEAD.y + 0.075 * s), dz = cam.position.z - (HEAD.z - Math.cos(yaw) * 0.09 * s);
      out.off = Math.max(out.off, Math.hypot(dx, dy, dz));
      out.under = Math.max(out.under, -dy);
      out.behind = Math.max(out.behind, dx * Math.sin(yaw) + dz * Math.cos(yaw));
    };
    try { act(); } finally { b.tick = tick; }
    return out;
  };
  const acts: Record<string, () => void> = {
    "a vault at a run": () => { b.start(10, -1); b.hold(1.6, { ...F, mode: "sprint" }, "run", () => b.p.action === "mantle"); b.hold(3, { ...F, mode: "sprint" }, "vault", () => b.p.action !== "mantle"); b.hold(1, { ...F, mode: "sprint" }, "after"); },
    "the hand vault": () => { b.start(10, -1.74); b.hold(3, { ...F, mode: "sprint" }, "run", () => b.p.action === "mantle"); b.hold(3, { ...F, mode: "sprint" }, "vault", () => b.p.action !== "mantle"); b.hold(1, { ...F, mode: "sprint" }, "after"); },
    "up onto a block at a run": () => { b.start(20, -1); b.hold(1.6, { ...F, mode: "sprint" }, "run", () => b.p.action === "mantle"); b.hold(3, { ...F, mode: "sprint" }, "mantle", () => b.p.action !== "mantle"); b.hold(1, { ...F, mode: "sprint" }, "after"); },
    "the high climb": () => { b.start(30, 4.4); b.hold(1, {}, "settle"); b.hold(5, { jump: true }, "climb", () => b.p.action !== "mantle" && b.t > 1.3); b.hold(1, {}, "after"); },
    "a crouch and up again": () => { b.start(0, 0); b.hold(1.5, {}, "settle"); b.p.toggleCrouch(); b.hold(1.4, {}, "down"); b.hold(2, F, "sneak"); b.p.toggleCrouch(); b.hold(1.5, {}, "up"); },
    "a slide": () => { b.start(0, 0); b.hold(2.5, { ...F, mode: "dash" }, "run"); b.p.toggleCrouch(); b.hold(4, { ...F, mode: "dash" }, "slide", () => b.p.action !== "slide"); b.hold(1.5, { ...F, mode: "dash" }, "after"); },
    "a running jump": () => { b.start(0, 0); b.hold(2.2, { ...F, mode: "sprint" }, "run"); b.hold(0.4, { ...F, mode: "sprint", jump: true }, "takeoff"); b.hold(1.7, { ...F, mode: "sprint" }, "land"); },
    "a drop off a ledge": () => { b.start(40, -3, 0, 1.52); b.hold(0.6, {}, "settle"); b.hold(3.4, F, "off"); },
  };

  it("the eyes keep with his head: not left under it and behind it, inside his own neck and chest (they were, by up to half a metre)", () => {
    const got = Object.entries(acts).map(([name, act]) => [name, through(act)] as const);
    for (const [name, o] of got) {
      // under them is his collar and chest (0.27 to 0.46 before, but for the first hurdle), behind them his neck (up to 0.21)
      expect(o.under, name).toBeLessThan(0.24);
      expect(o.behind, name).toBeLessThan(0.17);
      // and any way at all, over them and ahead too where there's only air (0.46 to 0.51 before)
      expect(o.off, name).toBeLessThan(0.42);
    }
  });
});

describe("fighting, from his own eyes", () => {
  it("the fists are up at the foot of the picture, one on each side, and a punch goes out where he can see it land", () => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 500), eye = new EyeCam(cam);
    const HEAD = new THREE.Vector3(), L = new THREE.Vector3(), R = new THREE.Vector3();
    // (each punch lands a few centimetres off the last one, by chance: here, none of that)
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    b.start(0, 0);
    b.p.fromEyes = true;
    const punch = (b.p as unknown as { punch: { name: string; ext: number; busy: boolean } }).punch;
    let top = -9, jab = 9, cross = 9, guard = 0;
    for (let i = 0; i < 280; i++) {
      if (i === 90 || i === 105) b.p.attack();
      b.tick();
      const c = b.p.character;
      eye.update(STEP, true, c.root.position, c.bone("Head")!.getWorldPosition(HEAD), c.scale, Math.PI, EYE_PITCH.level, 0);
      cam.updateMatrixWorld();
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      c.bone("middle_01_l")!.getWorldPosition(L).project(cam);
      c.bone("middle_01_r")!.getWorldPosition(R).project(cam);
      if (i < 92) continue;
      // nothing of his arms above the middle of what he's looking at, ever (the old guard filled the picture)
      for (const f of [L, R]) if (f.z < 1 && Math.abs(f.x) < 1 && f.y > -1) top = Math.max(top, f.y);
      // at full stretch the fist is in the middle, below what it's hitting
      if (punch.ext > 0.98) {
        const fist = punch.name === "Jab" ? L : R;
        if (punch.name === "Jab") jab = Math.min(jab, Math.hypot(fist.x, fist.y + 0.3)); else cross = Math.min(cross, Math.hypot(fist.x, fist.y + 0.3));
      }
      // between punches and after: a fist either side, at the foot of the picture
      if (!punch.busy && i > 150 && i < 170) {
        guard++;
        expect(L.x, `left at ${i}`).toBeLessThan(-0.15);
        expect(R.x, `right at ${i}`).toBeGreaterThan(0.15);
        for (const f of [L, R]) { expect(Math.abs(f.x)).toBeLessThan(0.75); expect(f.y).toBeLessThan(-0.55); expect(f.y).toBeGreaterThan(-1.05); }
      }
    }
    vi.spyOn(Math, "random").mockImplementation(seeded(3));
    expect(guard).toBeGreaterThan(10);
    expect(top).toBeLessThan(0);
    expect(jab).toBeLessThan(0.15);
    expect(cross).toBeLessThan(0.15);
  });
});

describe("the sets that movement is matched from", () => {
  it("leave out the lean poses: named like walks and runs, and a third of a second of standing at a lean each", async () => {
    const poses = await actAssets(["poses"]);
    const lean = [...poses.clips.values()].filter(c => (c.userData as { folder?: string }).folder === "Poses");
    expect(lean.length).toBeGreaterThan(20);
    for (const style of ["Neutral", "Relaxed"] as const) for (const mode of ["orient", "strafe"] as const) {
      // (15 and 18 of them were taken, in a set made after they'd loaded)
      expect(locomotionClips(lean, style, mode).map(c => c.name)).toEqual([]);
    }
  });
});

describe("knocked down and getting up", () => {
  const knock = (z: number, part: "head" | "chest") => {
    b.start(0, 0);
    b.hold(1, {}, "settle");
    const c = b.p.character;
    b.p.takeHit(new THREE.Vector3(0, 20, z), c.bone(part === "head" ? "Head" : "spine_03")!.getWorldPosition(new THREE.Vector3()), part);
    b.hold(12, {}, "down", () => b.p.action === "getup" || !b.p.active);
    b.hold(5, {}, "getup", () => b.p.action !== "getup");
    b.hold(1.2, {}, "after");
  };

  it("hit from in front, he goes down and gets up without a leg flicking or a foot through the floor", () => {
    knock(-260, "head");
    expect(b.of("getup").length).toBeGreaterThan(60);
    // (was 64: a leg lying flat, a hair into the floor, was folded knee-up into the air and let go again in one frame)
    expect(b.worst("getup").snap, said(b.worst("getup"))).toBeLessThan(24);
    // (was 0.257 under: a foot deep in the floor was looked for from under it, and not found)
    expect(Math.min(...b.of("getup").map(f => f.foot))).toBeGreaterThan(-0.06);
    expect(b.worst("after").snap, said(b.worst("after"))).toBeLessThan(14);
    expect(b.p.action).toBe("idle");
  });

  it("gets up from where he lies: nothing of him moves in the frame he starts (all of him went 24 cm to one side)", () => {
    const v = new THREE.Vector3(), all = () => ["pelvis", "Head", "foot_l", "hand_r"].map(n => b.p.character.bone(n)!.getWorldPosition(new THREE.Vector3()));
    for (const how of ["hit", "trip"]) {
      b.start(0, 0);
      if (how === "hit") { b.hold(1); b.p.takeHit(new THREE.Vector3(0, 20, -260), b.p.character.bone("Head")!.getWorldPosition(v), "head"); }
      else { b.hold(1.6, { ...F, mode: "sprint" }); b.p.trip(); }
      let was = all(), far = -1;
      b.hold(12, {}, "down", () => {
        const now = all();
        if (b.p.action === "getup") far = Math.max(...now.map((q, i) => q.distanceTo(was[i]!)));
        was = now;
        return far >= 0;
      });
      expect(far, how).toBeGreaterThanOrEqual(0);
      expect(far, how).toBeLessThan(0.02);
    }
  });

  it("knocked down half way from one clip into another, he gets up from the ground, not from where he stood", () => {
    // (hit just as he settled to stand at ease, he was back upright for a frame as he began to get up: 163 degrees)
    for (const after of [1.39, 1.52, 1.65]) {
      b.start(0, 0);
      b.hold(after, {}, "settle");
      b.p.takeHit(new THREE.Vector3(0, 20, -260), b.p.character.bone("Head")!.getWorldPosition(new THREE.Vector3()), "head");
      b.hold(12, {}, "down", () => b.p.action === "getup");
      const low = b.of("down").at(-1)!.hipY;
      b.hold(0.25, {}, "getup");
      expect(Math.max(...b.of("getup").slice(0, 4).map(f => f.hipY)), `${after}`).toBeLessThan(low + 0.08);
      expect(b.worst("getup").snap, `${after} ${said(b.worst("getup"))}`).toBeLessThan(24);
    }
  });

  it("hit from behind: the same", () => {
    knock(260, "chest");
    expect(b.of("getup").length).toBeGreaterThan(60);
    expect(b.worst("getup").snap, said(b.worst("getup"))).toBeLessThan(24);
    expect(Math.min(...b.of("getup").map(f => f.foot))).toBeGreaterThan(-0.06);
    expect(b.p.action).toBe("idle");
  });
});

describe("climbing in a world that only tells how far a ray goes", () => {
  it("finds the same walls and tops as one that tells their faces, and he climbs and vaults by it", () => {
    const probe = new StaticProbe(b.world, true), sense = staticSense((from, dir, far) => probe.cast(from, dir, far), () => 0);
    const DOWN = new THREE.Vector3(0, -1, 0), FWD = new THREE.Vector3(0, 0, 1);
    // straight at each wall, down onto each top and the floor, and past an edge
    for (const [x, y, z, dir] of [[10, 0.5, 3, FWD], [20, 0.6, 3.5, FWD], [30, 1.2, 2, FWD], [20, 1.6, 6, DOWN], [30, 2.6, 7, DOWN], [15, 1, 3, DOWN], [10, 0.5, 3, new THREE.Vector3(0.5, 0, 1).normalize()]] as const) {
      const from = new THREE.Vector3(x, y, z), want = b.sense(from, dir, 6), got = sense(from, dir, 6);
      expect(!!got, `${x} ${y} ${z}`).toBe(!!want);
      expect(got!.distance, `${x} ${y} ${z}`).toBeCloseTo(want!.distance, 2);
      expect(got!.normal.angleTo(want!.normal), `${x} ${y} ${z}`).toBeLessThan(0.02);
    }
    expect(sense(new THREE.Vector3(15, 1, 3), FWD, 6)).toBeNull();
    // (its hits are its own, used again in turn: no new ones made for each ray, several times a second on the run)
    const seen = new Set<unknown>();
    for (let i = 0; i < 200; i++) seen.add(sense(new THREE.Vector3(10, 0.5, 3), FWD, 6));
    expect(seen.size).toBeLessThanOrEqual(32);
    for (const x of [10, 20, 30, 70]) {
      const foot = new THREE.Vector3(x, 0, 4.3), want = findLedge(b.sense, foot, FWD, 1.75, 0.3), got = findLedge(sense, foot, FWD, 1.75, 0.3);
      expect(got?.kind, `${x}`).toBe(want?.kind);
      expect(got!.rise, `${x}`).toBeCloseTo(want!.rise, 2);
      expect(got!.dist, `${x}`).toBeCloseTo(want!.dist, 2);
    }
    // up onto the 1 m block with it, and over the thin wall at a run
    b.start(20, 4.4).sense = sense;
    b.hold(1, {}, "settle");
    b.hold(4, { jump: true }, "climb", () => b.p.action !== "mantle" && b.t > 1.3);
    expect(b.frames.some(f => f.action === "mantle")).toBe(true);
    expect(b.p.character.root.position.y).toBeGreaterThan(0.95);
    b.start(10, -1).sense = sense;
    b.hold(1.6, { ...F, mode: "sprint" }, "run", () => b.p.action === "mantle");
    b.hold(3, { ...F, mode: "sprint" }, "vault", () => b.p.action !== "mantle");
    expect(b.of("vault").length).toBeGreaterThan(10);
    expect(b.p.character.root.position.z).toBeGreaterThan(5.3);
  });

  it("running into something taller than his chest (a parked car's a box that tall) he doesn't go up it by himself: only with the button", () => {
    const probe = new StaticProbe(b.world, true), sense = staticSense((from, dir, far) => probe.cast(from, dir, far), () => 0);
    // the 1.5 m platform's end, at a sprint: he runs into it and stays down
    b.start(40, -17.5).sense = sense;
    b.hold(2.5, { ...F, mode: "sprint" }, "into");
    expect(b.frames.some(f => f.action === "mantle")).toBe(false);
    expect(b.p.character.root.position.y).toBeLessThan(0.1);
    // (the low wall he did go over by himself, above: up to 1.3 m is taken at a run)
    b.hold(0.2, { ...F, mode: "sprint", jump: true }, "asked");
    b.hold(4, { ...F, mode: "sprint" }, "climb", () => b.p.action !== "mantle" && b.of("climb").length > 20);
    expect(b.of("climb").some(f => f.action === "mantle")).toBe(true);
    expect(b.p.character.root.position.y).toBeGreaterThan(1.45);
  });
});

describe("left standing about", () => {
  const all = { has: () => true, easy: true, crouched: false, hands: false, phone: false };

  it("every fidget comes round before any comes again, and never the same one twice running", () => {
    const idles = new Idles(null, seeded(5));
    const seen: string[] = [];
    for (let i = 0; i < 48; i++) { const a = idles.next(all); expect(a?.kind).toBe("clip"); if (a?.kind === "clip") seen.push(a.name); }
    for (let r = 0; r < 4; r++) expect(new Set(seen.slice(r * 12, r * 12 + 12)).size, `round ${r}`).toBe(12);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
    // (and not in the same order each time round)
    expect(seen.slice(12, 24)).not.toEqual(seen.slice(0, 12));
    // only the ones that are there; crouched, the crouching ones
    const few = new Idles(null, seeded(5)), got = new Set<string>();
    for (let i = 0; i < 20; i++) { const a = few.next({ ...all, has: n => /Neutral/.test(n), crouched: i % 2 === 1 }); if (a?.kind === "clip") got.add(a.name); }
    expect([...got].every(n => /^M_Neutral_(Stand|Crouch)_Idle_Break_v0\d$/.test(n))).toBe(true);
    expect(got.size).toBe(11);
  });

  it("who they are says how soon, and what: the restless sooner, the young and sociable on their phone, the careful with their hands", () => {
    const of = (o: Partial<Persona>) => ({ ...personaOf(1), ...o });
    const mean = (p: Persona) => { const i = new Idles(p, seeded(2)); let s = 0; for (let k = 0; k < 200; k++) s += i.wait(); return s / 200; };
    expect(mean(of({ energy: 0.9 }))).toBeLessThan(mean(of({ energy: 0.1 })) * 0.7);
    const share = (p: Persona) => { const i = new Idles(p, seeded(3)), n = { clip: 0, hands: 0, phone: 0 }; for (let k = 0; k < 600; k++) n[i.next({ ...all, hands: true, phone: true })!.kind]++; return n; };
    const young = share(of({ age: 0.05, sociable: 0.9, careful: 0.2 })), old = share(of({ age: 0.9, sociable: 0.2, careful: 0.9 }));
    expect(young.phone).toBeGreaterThan(old.phone * 2.5);
    expect(old.hands).toBeGreaterThan(young.hands * 1.3);
    // everybody fidgets as well, and nobody's on their phone twice running
    for (const n of [young, old]) { expect(n.clip).toBeGreaterThan(200); expect(n.phone).toBeLessThan(300); expect(n.phone).toBeGreaterThan(10); }
  });

  it("the player, three minutes on one spot: no fidget twice, his phone out and put away, nothing popping", () => {
    b.start(0, 0).persona = { ...personaOf(1), age: 0.1, sociable: 0.9, energy: 0.8, careful: 0.1 };
    const clips: string[] = [], hand = b.p.character.bone("hand_l")!, hips = b.p.character.bone("pelvis")!, P = new THREE.Vector3(), Q = new THREE.Vector3();
    let phone = 0, raised = 0, worst = 0, was = "";
    for (let i = 0; i < 180 * 60; i++) {
      b.tick();
      const f = b.frames[b.frames.length - 1]!;
      if (/Idle_Break/.test(f.clip) && f.clip !== was) clips.push(f.clip);
      was = f.clip;
      if (i > 120) worst = Math.max(worst, f.snap);
      if (b.p.onPhone) { phone++; if (hand.getWorldPosition(P).y > hips.getWorldPosition(Q).y + 0.08) raised++; }
      b.frames.length = 1;
    }
    expect(clips.length).toBeGreaterThanOrEqual(3);
    expect(new Set(clips).size).toBe(clips.length);
    expect(phone).toBeGreaterThan(600);
    // (the hand's up with it nearly all that time: a moment to bring it up)
    expect(raised / phone).toBeGreaterThan(0.8);
    expect(worst).toBeLessThan(16);
    // on his phone, and told to walk: it's away at once and he's off as soon as ever
    b.hold(120, {}, "wait", () => b.p.onPhone && hand.getWorldPosition(P).y > hips.getWorldPosition(Q).y + 0.08);
    expect(b.p.onPhone).toBe(true);
    const z = b.p.character.root.position.z;
    b.hold(0.5, F, "go");
    expect(b.p.onPhone).toBe(false);
    expect(b.p.character.root.position.z - z).toBeGreaterThan(0.25);
    expect(b.worst("go").snap, said(b.worst("go"))).toBeLessThan(16);
  });

  type Inside = { phone: THREE.Mesh | null; phoneFor: number; bearing: { doing: string | null } | null };

  it("in a country with the sea round it (the real one has it everywhere) he does all of it in the street; in the water, none", () => {
    // (a sea in the world counted as being in it: no bearing, no phone, and the first habit of the hands never ended, so nothing came after it)
    const young = { ...personaOf(1), age: 0.1, sociable: 0.9, energy: 0.8, careful: 0.5 };
    b.start(0, 0, 0, 0.02, true).persona = young;
    const scene = new THREE.Scene();
    scene.add(b.p.character.root);
    const me = b.p as unknown as Inside, clips = new Set<string>();
    let phone = 0, drawn = 0, hands = 0, habits = 0, was: string | null = null, worst = 0;
    for (let i = 0; i < 300 * 60; i++) {
      b.tick();
      const f = b.frames[b.frames.length - 1]!;
      if (/Idle_Break/.test(f.clip)) clips.add(f.clip);
      if (b.p.onPhone) phone++;
      if (me.phone?.visible) drawn++;
      // (the hand with the phone in it is the bearing's too: that's counted above)
      const at = me.bearing?.doing ?? null, doing = at === "phone" ? null : at;
      if (doing) hands++;
      if (doing && !was) habits++;
      was = doing;
      if (i > 120) worst = Math.max(worst, f.snap);
      b.frames.length = 1;
    }
    expect(clips.size).toBeGreaterThanOrEqual(5);
    expect(phone).toBeGreaterThan(600);
    // the phone's there to see nearly all the time it's out (a moment to bring it up)
    expect(drawn / phone).toBeGreaterThan(0.8);
    // his hands at something now and then: begun and ended more than once, not one that never ends
    expect(habits).toBeGreaterThanOrEqual(2);
    expect(hands).toBeLessThan(150 * 60);
    expect(worst).toBeLessThan(16);

    // stood in the sea to his waist: no phone, and his hands at nothing
    b.start(450, -1, 0, -0.85, true).persona = young;
    let wet = 0, busy = 0;
    for (let i = 0; i < 120 * 60; i++) { b.tick(); if (b.p.onPhone) wet++; if ((b.p as unknown as Inside).bearing?.doing) busy++; b.frames.length = 1; }
    expect(b.p.character.root.position.y).toBeLessThan(-0.5);
    expect(wet).toBe(0);
    expect(busy).toBe(0);
  });

  it("what the hands were at is over when none of it can show: it doesn't wait there for ever, keeping the next thing from starting", () => {
    const bear = new Bearing(b.p.character), now = { yaw: 0, v: 0, turn: 0, on: 1, arms: false };
    bear.hands("hips", 30);
    for (let i = 0; i < 30; i++) bear.apply(STEP, now);
    expect(bear.doing).toBe("hips");
    for (let i = 0; i < 90; i++) bear.apply(STEP, { ...now, on: 0 });
    expect(bear.doing).toBe(null);
  });

  it("knocked down with his phone out, it goes with him: not left in the air where his hand was; and it's hidden when he is", () => {
    b.start(0, 0);
    const scene = new THREE.Scene(), c = b.p.character, me = b.p as unknown as Inside;
    scene.add(c.root);
    b.hold(2, {}, "settle");
    me.phoneFor = 12;
    b.hold(2.5, {}, "phone");
    const ph = me.phone!, hand = c.bone("hand_l")!, P = new THREE.Vector3(), Q = new THREE.Vector3();
    expect(ph.visible).toBe(true);
    // in his hand, its lit side up towards his face
    expect(ph.getWorldPosition(P).distanceTo(hand.getWorldPosition(Q))).toBeLessThan(0.16);
    expect(Q.set(0, 0, 1).transformDirection(ph.matrixWorld).y).toBeGreaterThan(0.3);
    // part of him: hidden with the body (the camera close in on him)
    let up: THREE.Object3D | null = ph;
    while (up && up !== c.root) up = up.parent;
    expect(up).toBe(c.root);
    // knocked flat
    b.p.takeHit(new THREE.Vector3(0, 20, -260), c.bone("Head")!.getWorldPosition(new THREE.Vector3()), "head");
    let shown = 0, down = 0;
    b.hold(12, {}, "down", () => { if (b.p.active) down++; if (ph.visible) shown++; return b.p.action === "getup"; });
    expect(down).toBeGreaterThan(30);
    expect(shown).toBe(0);
    expect(b.p.onPhone).toBe(false);
    // and up again, it isn't back out by itself
    b.hold(6, {}, "up", () => { if (ph.visible) shown++; return false; });
    expect(shown).toBe(0);
    expect(b.p.action).toBe("idle");
  });
});

describe("punching", () => {
  const V = new THREE.Vector3(), W = new THREE.Vector3();
  const at = (bone: string) => b.p.character.bone(bone)!.getWorldPosition(new THREE.Vector3());
  /** how far the fingers' ends are from the wrist, m: a fist is short */
  const span = (side: string) => b.p.character.bone(`middle_03_${side}`)!.getWorldPosition(V).distanceTo(b.p.character.bone(`hand_${side}`)!.getWorldPosition(W));

  it("a jab goes the frame the button's pressed, lands at the shoulder's height, and nothing snaps (an arm did, 170 degrees)", () => {
    b.start(0, 0);
    b.hold(1.5, {}, "settle");
    const rest = at("hand_l"), open = span("l");
    b.p.attack();
    b.hold(STEP, {}, "jab");
    expect(at("hand_l").distanceTo(rest)).toBeGreaterThan(0.03);
    // full stretch, as soon as it ever was: seven frames
    b.hold(6 * STEP, {}, "jab");
    const fist = at("hand_l"), shoulder = at("upperarm_l");
    expect(fist.z - shoulder.z).toBeGreaterThan(0.44);
    expect(Math.abs(fist.y - shoulder.y)).toBeLessThan(0.12);
    expect(span("l")).toBeLessThan(open * 0.8);
    // the other hand's up by the jaw meanwhile, its elbow down
    expect(at("hand_r").y).toBeGreaterThan(at("spine_03").y);
    expect(at("lowerarm_r").y).toBeLessThan(at("hand_r").y - 0.12);
    b.hold(0.5, {}, "jab");
    expect(b.worst("jab").snap, said(b.worst("jab"))).toBeLessThan(26);
    // back in the guard: fists by the chin, close in, elbows under them (they were held out level, like a sleepwalker's)
    for (const s of ["l", "r"]) {
      const hand = at(`hand_${s}`), neck = at("neck_01");
      expect(hand.y, s).toBeGreaterThan(neck.y - 0.1);
      expect(hand.z - neck.z, s).toBeLessThan(0.36);
      expect(at(`lowerarm_${s}`).y, s).toBeLessThan(hand.y - 0.12);
    }
    // and the hands come down again, and he's standing as he was
    b.hold(2.2, {}, "down");
    expect(at("hand_l").distanceTo(rest)).toBeLessThan(0.12);
    expect(b.worst("down").snap, said(b.worst("down"))).toBeLessThan(14);
  });

  it("three in a row are a jab, a cross and a hook: the body turns into each, the feet stay, the elbow's up for the hook", () => {
    b.start(0, 0);
    b.hold(1.5, {}, "settle");
    const hips = at("pelvis"), names: string[] = [];
    let feet = [at("foot_l"), at("foot_r")], out = false;
    // (which way the line of the shoulders lies: + turned to the left)
    const chest = () => { const l = at("upperarm_l").sub(at("upperarm_r")); return Math.atan2(-l.z, l.x); };
    const square = chest();
    let turned = 0, forward = 0, elbow = 9, slid = 0;
    const punch = (b.p as unknown as { punch: { name: string; ext: number } }).punch;
    b.p.attack();
    for (let i = 0; i < 100; i++) {
      if (i === 5 || i === 25 || i === 45) b.p.attack();
      b.hold(STEP, {}, "combo");
      if (names[names.length - 1] !== punch.name) names.push(punch.name);
      if (punch.name === "Cross" && punch.ext > 0.95) { turned = Math.max(turned, chest() - square); forward = Math.max(forward, at("pelvis").z - hips.z); }
      if (punch.name === "Hook" && punch.ext > 0.95) elbow = Math.min(elbow, Math.abs(at("lowerarm_l").y - at("hand_l").y));
      // (the feet, while a fist is out: on the ground they stay where they are. The back heel may come up
      // with a cross, and that foot be put down again a little on)
      if (punch.ext > 0.5) {
        if (!out) feet = [at("foot_l"), at("foot_r")];
        for (const [i, n] of ["foot_l", "foot_r"].entries()) { const f = at(n); if (f.y < feet[i]!.y + 0.015) slid = Math.max(slid, Math.hypot(f.x - feet[i]!.x, f.z - feet[i]!.z)); else feet[i]!.set(f.x, feet[i]!.y, f.z); }
      }
      out = punch.ext > 0.5;
    }
    expect(names.slice(0, 3)).toEqual(["Jab", "Cross", "Hook"]);
    // (the right shoulder comes round and the weight goes forward with the cross)
    expect(turned).toBeGreaterThan(0.3);
    expect(forward).toBeGreaterThan(0.03);
    expect(elbow).toBeLessThan(0.14);
    expect(slid).toBeLessThan(0.03);
    expect(Math.min(...b.of("combo").map(f => f.foot))).toBeGreaterThan(-0.05);
    // (177 before; a hook's forearm is the fastest thing left)
    expect(b.worst("combo").snap, said(b.worst("combo"))).toBeLessThan(40);
  });

  it("aimed at a face, as the crowd's are, the fist gets there", () => {
    b.start(0, 0);
    b.hold(1, {}, "settle");
    const c = b.p.character, punch = new Punch();
    punch.useClips(c, true);
    const aim = at("upperarm_l").add(new THREE.Vector3(-0.08, 0.14, 0.5));
    let near = 9;
    punch.start();
    for (let i = 0; i < 40; i++) {
      punch.undo();
      c.update(STEP);
      punch.update(STEP);
      punch.apply(c, aim, 1);
      near = Math.min(near, punch.fist(c, V).distanceTo(aim));
    }
    punch.undo();
    expect(near).toBeLessThan(0.04);
    // squared up, the fists stay up between punches for as long as the fight's on
    punch.ready = true;
    for (let i = 0; i < 120; i++) { punch.undo(); c.update(STEP); punch.update(STEP); punch.apply(c, null, 1); }
    expect(punch.guard).toBe(1);
    expect(c.bone("hand_r")!.getWorldPosition(V).y).toBeGreaterThan(at("spine_03").y);
    punch.undo();
    // and called off (the fight's over), the fists come down by degrees as it's carried on with: not in one frame
    punch.ready = false;
    punch.cancel();
    const hand = () => c.bone("hand_l")!.getWorldPosition(new THREE.Vector3());
    let was = (punch.apply(c, null, 1), hand()), most = 0, frames = 0;
    for (; frames < 90 && punch.guard > 0; frames++) {
      punch.undo();
      c.update(STEP);
      punch.update(STEP);
      punch.apply(c, null, 1);
      const h = hand();
      most = Math.max(most, h.distanceTo(was));
      was = h;
    }
    punch.undo();
    expect(frames).toBeGreaterThan(20);
    expect(frames).toBeLessThan(90);
    expect(most).toBeLessThan(0.06);
    expect(hand().y).toBeLessThan(at("spine_03").y);
  });
});

describe("people fighting", () => {
  // (the crowd's fighters throw the player's punches: stepped twice a frame, they went at twice the speed
  // and two in three were never checked for a hit)
  it("someone squared up to you throws each punch at its own pace, every one is checked for a hit, and the fists stay up between", async () => {
    vi.spyOn(Math, "random").mockImplementation(seeded(77));
    const crowd = new Crowd(new THREE.Scene(), await playerAssets()), camera = new THREE.PerspectiveCamera(55, 1.6, 0.1, 500);
    crowd.ground = () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) });
    crowd.fill(3, 5);
    const w = crowd.people[0]!, c = w.c, p = c.root.position;
    const headAt = new THREE.Vector3(), foeAt = new THREE.Vector3(), view = new THREE.Frustum(), M = new THREE.Matrix4();
    let checked = 0;
    crowd.foe = { at: foeAt, down: false, head: o => o.copy(headAt), hit: () => { checked++; return true; } };
    (crowd as unknown as { startFight(w: unknown): void }).startFight(w);
    const lasted: number[] = [], kinds: string[] = [];
    let busy = 0, was = false, guardLow = 1, thrown = 0;
    const step = () => {
      // you stand 0.75 m in front of them
      foeAt.set(p.x + Math.sin(w.heading) * 0.75, p.y, p.z + Math.cos(w.heading) * 0.75);
      headAt.set(foeAt.x, p.y + 1.62, foeAt.z);
      camera.position.set(p.x + 4, 1.7, p.z); camera.lookAt(p.x, 1.2, p.z); camera.updateMatrixWorld();
      view.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const o of crowd.people) o.c.cullTo?.(view);
      crowd.update(STEP, camera);
    };
    for (let i = 0; i < 60 * 20; i++) {
      step();
      w.fightTime = 0;
      expect(w.mode).toBe("fight");
      const pn = w.punch!, now = pn.busy;
      if (now && !was) { thrown++; kinds.push(pn.name); }
      if (now) busy++;
      // (one punch run into the next has no frame between them: its kind changes)
      else if (was) { lasted.push(busy); busy = 0; }
      if (i > 30) guardLow = Math.min(guardLow, pn.guard);
      was = now;
    }
    expect(thrown).toBeGreaterThan(8);
    // a punch on its own takes what its timing says (a jab 0.36 s: 22 frames; it was 11)
    const jab = 0.05 + 0.08 + 0.05 + 0.18;
    expect(Math.min(...lasted)).toBeGreaterThanOrEqual(Math.floor(jab / STEP));
    // every punch thrown was checked against you as it landed (7 of 19 were)
    expect(checked).toBeGreaterThanOrEqual(thrown);
    // and the fists never came down between them
    expect(guardLow).toBeGreaterThan(0.99);

    // the fight over: the fists come down by degrees, in about half a second, and all the way
    crowd.foe = null;
    const g: number[] = [];
    for (let i = 0; i < 90; i++) { step(); g.push(w.punch!.guard); }
    expect(w.mode).not.toBe("fight");
    let drop = 0;
    for (let i = 1; i < g.length; i++) drop = Math.max(drop, g[i - 1]! - g[i]!);
    expect(drop).toBeLessThan(0.08);
    expect(g[g.length - 1]).toBe(0);
    vi.spyOn(Math, "random").mockImplementation(seeded(3));
  });
});

describe("climbing a wall higher than he can reach over", () => {
  it("hangs by his hands on the edge and comes up without a jolt (he was lifted a third of a metre in a frame, his legs through the wall)", () => {
    const TOP = 2.0, FACE = 5;
    b.start(30, 4.4);
    b.hold(1, {}, "settle");
    const at = (bone: string) => b.p.character.bone(bone)!.getWorldPosition(new THREE.Vector3());
    let hung = 0, knee = 0, jolt = 0, was = NaN, speed = NaN, took = 0;
    for (let i = 0; i < 300; i++) {
      b.hold(STEP, { jump: true }, "climb");
      if (b.p.action !== "mantle" && i > 30) break;
      took = i * STEP;
      const hips = at("pelvis"), root = b.p.character.root.position.y;
      // (how suddenly the hips' rise changes once he's hanging, m/s in one frame: 18 when he was lifted)
      const v = (hips.y - was) / STEP;
      if (speed === speed && root > 0.5) jolt = Math.max(jolt, Math.abs(v - speed));
      was = hips.y; speed = v;
      for (const s of ["l", "r"]) {
        const k = at(`calf_${s}`);
        if (k.y < TOP - 0.03) knee = Math.max(knee, k.z - FACE);
      }
      // hanging, and hauling himself up: the body well under the top, his hands with his weight on them
      if (root > 0.5 && root < TOP - 0.6) {
        hung++;
        for (const s of ["l", "r"]) {
          const h = at(`hand_${s}`);
          // the wrists on the top, just past its edge (they were a third of a metre above it, in the air)
          expect(h.y - TOP, `hand_${s} at ${b.t.toFixed(2)}`).toBeGreaterThan(0);
          expect(h.y - TOP, `hand_${s} at ${b.t.toFixed(2)}`).toBeLessThan(0.2);
          expect(h.z - FACE, `hand_${s} at ${b.t.toFixed(2)}`).toBeGreaterThan(-0.08);
          expect(h.z - FACE, `hand_${s} at ${b.t.toFixed(2)}`).toBeLessThan(0.25);
        }
      }
    }
    expect(hung).toBeGreaterThan(10);
    expect(b.p.character.root.position.y).toBeCloseTo(TOP, 1);
    expect(knee).toBeLessThan(0.09);
    expect(jolt).toBeLessThan(1.5);
    expect(b.worst("climb").snap, said(b.worst("climb"))).toBeLessThan(20);
    // and he's his own again as soon as he's stood up on it (the clip stands there a second more: 3.35 s in all)
    expect(took).toBeLessThan(2.5);
    b.hold(1.2, { z: 1, mode: "walk" }, "off");
    expect(b.p.character.root.position.z).toBeGreaterThan(FACE + 1.2);
    expect(b.worst("off").snap, said(b.worst("off"))).toBeLessThan(16);
  });
});

describe("out of the sea on his feet", () => {
  it("finds the bottom and stands up out of his swim by degrees (his shins turned 40 degrees in a frame, his head dropped at 180 m/s²)", () => {
    b.start(450, 10, Math.PI, -1.4, true);
    b.hold(1.5, {}, "tread");
    expect(b.p.swimming).toBe(true);
    const head = () => b.p.character.bone("Head")!.getWorldPosition(new THREE.Vector3());
    // swims in till he can stand, then wades on up the beach
    let stood = -1, was = head(), speed = new THREE.Vector3(), jolt = 0;
    for (let i = 0; i < 1100 && b.p.waterDepth > 0.02; i++) {
      b.hold(STEP, { z: -1, mode: "walk" }, "tobeach");
      if (stood < 0 && !b.p.swimming) stood = b.t;
      const h = head(), v = h.clone().sub(was).divideScalar(STEP);
      if (stood >= 0 && b.t < stood + 0.6) jolt = Math.max(jolt, v.distanceTo(speed) / STEP);
      was = h; speed = v;
    }
    expect(stood).toBeGreaterThan(2);
    expect(b.p.waterDepth).toBeLessThanOrEqual(0.02);
    const w = b.worst("tobeach");
    expect(w.snap, said(w)).toBeLessThan(18);
    expect(jolt).toBeLessThan(110);
    // and he's on his feet within half a second of finding the bottom, not trailing them
    const after = b.of("tobeach").filter(f => f.t > stood + 0.5 && f.t < stood + 1.5);
    expect(Math.max(...after.map(f => f.foot))).toBeLessThan(0.2);
  });
});

describe("sliding", () => {
  const hips = () => b.p.character.bone("pelvis")!.getWorldPosition(new THREE.Vector3()).y;
  const knees = () => Math.min(...["calf_l", "calf_r"].map(n => b.p.character.bone(n)!.getWorldPosition(new THREE.Vector3()).y));
  /** sprint, slide at `at` seconds, and on at a sprint: frames till he's down, the highest his hips came once down, the lowest a knee went */
  const slide = (at: number, after: object) => {
    b.start(0, 0);
    b.hold(at, { ...F, mode: "dash" }, "run");
    b.p.toggleCrouch();
    expect(b.p.action).toBe("slide");
    let n = 0, down = -1, high = 0, low = 9;
    b.hold(4, after, "slide", () => {
      n++;
      if (down < 0 && hips() < 0.8) down = n;
      // (sat in it: from half a second in, till he starts to get up)
      if (n > 30 && n < 85) { high = Math.max(high, hips()); low = Math.min(low, knees()); }
      return b.p.action !== "slide";
    });
    return { down, high, low, frames: n };
  };

  it("he's on his way down as the button's pressed, whichever foot he's on (half a second of running came first, and a leg snapped 36 degrees)", () => {
    for (const at of [2.5, 2.58, 2.66, 2.74, 2.82, 2.9]) {
      const s = slide(at, { ...F, mode: "dash" });
      // (it was 30 frames)
      expect(s.down, `pressed at ${at}`).toBeLessThan(14);
      const first = b.of("slide").slice(0, 30).reduce((a, f) => (f.snap > a.snap ? f : a));
      expect(first.snap, `pressed at ${at}: ${said(first)}`).toBeLessThan(14);
    }
  });

  it("sits in it on the ground till he gets up: his knees over it, not under, and he isn't lifted off it (he was, by 0.2 m)", () => {
    const s = slide(2.5, { ...F, mode: "dash" });
    expect(s.frames).toBeGreaterThan(100);
    expect(s.high).toBeLessThan(0.3);
    expect(s.low).toBeGreaterThan(0.25);
    // nor a foot under the ground on the way up (a folded leg wasn't folded further to clear it: 8 cm, a quarter of a second)
    const frames = b.of("slide");
    expect(frames.filter(f => f.foot < -0.035).length).toBeLessThanOrEqual(2);
    expect(Math.max(...frames.slice(30).map(f => f.snap)), said(frames.slice(30).reduce((a, f) => (f.snap > a.snap ? f : a)))).toBeLessThan(18);
    // and up into his run again
    b.hold(1.5, { ...F, mode: "dash" }, "on");
    expect(b.p.action).toBe("sprint");
    // (the leg that pushes off first was held out behind him dead straight, and its knee gave 44 degrees at once)
    expect(b.worst("on").snap, said(b.worst("on"))).toBeLessThan(35);
  });

  it("the next slide is the sample's other one, laid back on a hand with a leg out ahead; then the first again", () => {
    b.start(0, 0);
    const y = (n: string) => b.p.character.bone(n)!.getWorldPosition(new THREE.Vector3()).y;
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      b.hold(2.5, { ...F, mode: "dash" }, "run");
      b.p.toggleCrouch();
      expect(b.p.action).toBe("slide");
      let n = 0, high = 0, kneeLow = 9, kneeHigh = 0, hand = 9;
      const from = b.frames.length;
      b.hold(4, { ...F, mode: "dash" }, `slide${i}`, () => {
        n++;
        if (n > 30 && n < 85) {
          high = Math.max(high, hips());
          kneeLow = Math.min(kneeLow, y("calf_l"), y("calf_r")); kneeHigh = Math.max(kneeHigh, Math.max(y("calf_l"), y("calf_r")));
          hand = Math.min(hand, y("hand_l"), y("hand_r"));
        }
        return b.p.action !== "slide";
      });
      const frames = b.frames.slice(from);
      seen.push(frames[20]!.clip);
      expect(high, seen[i]).toBeLessThan(0.3);
      if (i === 1) {
        // one leg along the ground and the other knee up, a hand down beside him; nothing under the ground
        expect(kneeLow).toBeLessThan(0.2);
        expect(kneeLow).toBeGreaterThan(0.02);
        expect(kneeHigh).toBeGreaterThan(0.35);
        expect(hand).toBeLessThan(0.2);
        expect(hand).toBeGreaterThan(0.02);
      } else expect(kneeLow).toBeGreaterThan(0.25);
      expect(frames.filter(f => f.foot < -0.035).length, seen[i]).toBeLessThanOrEqual(2);
      const w = frames.reduce((a, f) => (f.snap > a.snap ? f : a));
      expect(w.snap, said(w)).toBeLessThan(20);
      // up and running again, his hips up before his legs are a run's
      expect(hips()).toBeGreaterThan(0.75);
    }
    expect(seen[0]).toMatch(/Slide_KneesOut_Into/);
    expect(seen[1]).toMatch(/Slide_FootOut_Into/);
    expect(seen[2]).toMatch(/Slide_KneesOut_Into/);
  });

  it("let go of the stick, he gets up and stands", () => {
    const s = slide(2.5, {});
    expect(s.high).toBeLessThan(0.3);
    b.hold(1.5, {}, "stood");
    expect(b.p.action).toBe("idle");
    expect(hips()).toBeGreaterThan(0.85);
    const w = b.of("slide").slice(30).concat(b.of("stood")).reduce((a, f) => (f.snap > a.snap ? f : a));
    expect(w.snap, said(w)).toBeLessThan(20);
  });
});

describe("over a wall at a run", () => {
  /** the most the hips are pushed about (m/s²) as the move takes him over and as it hands him back (not the clip's own landing between) */
  const jolt = (tag: string) => Math.max(...[...b.of("run").slice(-4), ...b.of(tag).slice(0, 8), ...b.of(tag).slice(-4), ...b.of("after").slice(0, 12)].map(f => f.hipA));

  it("a vault doesn't check him as it starts or as it ends (he stood still for a frame each time: 300 m/s²)", () => {
    for (const z of [-1, -1.4, -1.8]) {
      b.start(10, z);
      b.hold(2, { ...F, mode: "sprint" }, "run", () => b.p.action === "mantle");
      b.hold(3, { ...F, mode: "sprint" }, "vault", () => b.p.action !== "mantle");
      b.hold(1, { ...F, mode: "sprint" }, "after");
      expect(b.of("vault").length).toBeGreaterThan(40);
      expect(jolt("vault"), `from ${z}`).toBeLessThan(200);
      expect(b.p.character.root.position.z).toBeGreaterThan(8);
    }
  });

  it("nor up onto a block", () => {
    b.start(20, -1);
    b.hold(2, { ...F, mode: "sprint" }, "run", () => b.p.action === "mantle");
    b.hold(3, { ...F, mode: "sprint" }, "mantle", () => b.p.action !== "mantle");
    b.hold(0.5, { ...F, mode: "sprint" }, "after");
    expect(b.of("mantle").length).toBeGreaterThan(40);
    expect(jolt("mantle")).toBeLessThan(200);
    expect(b.p.character.root.position.y).toBeGreaterThan(0.9);
  });

  it("he goes off the foot he's on, and not the same way over twice running where the sample has two", () => {
    const clips = traversalClips(b.p.character, b.p.character.clipNames);
    const wall = findLedge(b.sense, new THREE.Vector3(10, 0, 4.3), new THREE.Vector3(0, 0, 1), 1.75, 0.3)!;
    expect(wall.kind).toBe("vault");
    const left = pickTraversal(clips, wall, 5, 1.4, 0)!, right = pickTraversal(clips, wall, 5, 1.4, 1)!;
    expect(left.name).toMatch(/Hurdle_1_0_run_F_Lfoot$/);
    // (off the right foot, the sample's second: its first trails a toe through the top of the wall)
    expect(right.name).toMatch(/Hurdle_1_0_run_F_V2_Rfoot$/);
    expect(pickTraversal(clips, wall, 5, 1.4, 1, right.name)!.name).not.toMatch(/_Rfoot$/);
    // the next one: the sample's second hurdle, off the same foot; and the first again after that
    const next = pickTraversal(clips, wall, 5, 1.4, 0, left.name)!;
    expect(next.name).toMatch(/Hurdle_1_0_run_F_V2_Lfoot$/);
    expect(pickTraversal(clips, wall, 5, 1.4, 0, next.name)!.name).toBe(left.name);
    // walking at it too; and a block has one way up, from either foot
    expect(pickTraversal(clips, wall, 1.4, 1.4, 1, "M_Neutral_Traversal_Hurdle_1_0_walk_F_Rfoot")!.name).toMatch(/Hurdle_1_0_walk_F_V2_Rfoot$/);
    const block = findLedge(b.sense, new THREE.Vector3(20, 0, 4.3), new THREE.Vector3(0, 0, 1), 1.75, 0.3)!;
    expect(pickTraversal(clips, block, 5, 1.4, 1)!.name).toMatch(/Mantle_1_0_run_F_Rfoot$/);
    // in the game: two vaults one after the other aren't the same clip
    const seen: string[] = [];
    b.start(10, -1);
    for (const way of [1, -1, 1, -1]) {
      b.hold(6, { z: way, mode: "sprint" }, "run", () => b.p.action === "mantle");
      b.hold(3, { z: way, mode: "sprint" }, "vault", () => b.p.action !== "mantle");
      seen.push(b.of("vault").at(-5)!.clip);
      b.hold(1.2, { z: way, mode: "sprint" }, "on");
    }
    for (const name of seen) expect(name).toMatch(/Hurdle_1_0_run_F/);
    for (let i = 1; i < seen.length; i++) expect(seen[i], seen.join(" ")).not.toBe(seen[i - 1]);
    expect(seen.some(n => /_V2_/.test(n))).toBe(true);
  });

  it("whichever way over he's given, neither foot goes through the top of the wall, and he isn't thrown up over it", () => {
    const clips = traversalClips(b.p.character, b.p.character.clipNames);
    const wall = findLedge(b.sense, new THREE.Vector3(10, 0, 4.3), new THREE.Vector3(0, 0, 1), 1.75, 0.3)!;
    const v = new THREE.Vector3();
    for (const [speed, mode] of [[5, "sprint"], [1.4, "walk"]] as const) {
      // every clip he can be given at this pace: off either foot, after any other
      const given = new Set<string>();
      for (const foot of [0, 1] as const) for (const last of [undefined, ...clips.map(c => c.name)]) given.add(pickTraversal(clips, wall, speed, 1.4, foot, last)!.name);
      expect(given.size, [...given].join(" ")).toBeGreaterThanOrEqual(3);
      for (const name of given) {
        b.start(10, mode === "sprint" ? -1.5 : 1.5);
        (b.p as unknown as { travClips: unknown[] }).travClips = [clips.find(c => c.name === name)!];
        if (mode === "walk") b.hold(4, { ...F, mode }, "run", () => b.p.character.root.position.z > 3.9);
        b.hold(3, { ...F, mode, jump: mode === "walk" }, "run", () => b.p.action === "mantle");
        let low = 9, n = 0;
        b.hold(4, { ...F, mode }, "over", () => {
          n++;
          // (the wall: 0.3 m thick about z = 5, its top at 0.95)
          for (const bone of ["ball_l", "ball_r", "foot_l", "foot_r"]) {
            b.p.character.bone(bone)!.getWorldPosition(v);
            if (Math.abs(v.z - 5) < 0.17) low = Math.min(low, v.y - 0.95);
          }
          return b.p.action !== "mantle";
        });
        expect(n, name).toBeGreaterThan(40);
        expect(b.p.character.root.position.z, name).toBeGreaterThan(5.5);
        expect(low, name).toBeGreaterThan(-0.03);
        // (the second hurdle off the right foot at a run: 665 m/s², its hips half a metre higher than the clip's)
        expect(Math.max(...b.of("over").map(f => f.hipA)), name).toBeLessThan(200);
      }
    }
  });
});

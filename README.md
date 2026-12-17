# GameTestDev

The test bed for our game engine's character physics and animation. The aim is the weighty,
grounded feel of a modern open-world crime game: real gravity, momentum, feet that stay planted.
Built with three.js, Jolt Physics (WebAssembly), TypeScript and Vite.

Live build: <https://almailgroup.github.io/GameTestDev/> (every push to `main` redeploys it).

The plan and the research behind it are in [`docs/PLAN.md`](docs/PLAN.md) and
[`docs/RESEARCH.md`](docs/RESEARCH.md).

## What's in it

**Milestone 1, the characters.** One skeleton, two bodies. Every person is made from a seed: height
(1.55 to 1.95 m), build, muscle, proportions, skin tone and clothes. Mass comes from height and build.

**Milestone 2, physics and walking around.**

- **Jolt Physics** at a fixed 60 Hz, with Earth gravity (9.81 m/s²). You are a Jolt
  `CharacterVirtual` capsule sized from your body. It walks up stairs and kerbs up to 36 cm, slopes
  up to 45°, is stopped by walls, falls at the speed physics says (an 8 m drop lands at 12.4 m/s), and
  pushes crates and barrels by their mass (a 400 kg crate doesn't move).
- **Movement with weight.** You speed up, slow down and turn by your mass, lean into turns and
  starts, slow down climbing, and stumble after a hard landing. Jumps reach their height from
  `v = √(2gh)`.
- **Feet on the ground.** Two-bone leg IK puts each foot on the ground under it (stairs, kerbs,
  slopes), the hips drop to reach a lower foot, and feet tilt to the slope. **Foot locking** holds a
  planted foot where it landed. A foot counts as planted only when it is low and nearly still, on
  its heel or on its ball. A sprint runs on the balls of the feet, so the heel lifts around the
  planted ball. When you stand or turn on the spot and the body gets too far from a
  locked foot, the foot takes a short step instead of sliding. The readout measures foot slide in
  cm/s, so it can be checked rather than guessed.
- **Animation speed matches movement speed.** Each clip's real speed is measured from how fast its
  planted foot moves, and the clip plays at the rate that matches how fast you're going.
- **Two gaits: walk and run.** Walking is the default (Mixamo's Standard Walk, about 1.6 m/s), and
  holding Shift runs (Mixamo's Running, about 3.4 m/s). The two clips **blend by speed** with their
  steps kept in sync, so speeding up turns a walk into a run gradually. Each step plays at the rate
  that keeps the feet with the ground (about 1 cm/s of slide). The walk and run paces are sliders
  in the panel.
- **Punching and ragdolls.** Click to punch: a jab, then a cross on a quick second click, with the
  shoulders turning into it and the other hand guarding the face. The punch squares up to the
  nearest person in front, aims for the face (or the chest if the face is out of reach) and steps in
  if they're a little too far. A hit pushes them with the punch's momentum (35 N·s jab, 60 N·s cross)
  and costs them balance by that impulse against their mass. Head hits count more, and heavier
  people take more. A light hit makes them stagger. Once their balance runs out they go limp: a
  14-part Jolt ragdoll (jointed capsules sized and weighted from their body, with knees and elbows
  that only bend the right way) falls under gravity. When it comes to rest they get up from the way
  they're lying and run off. Punches also knock crates and barrels about. The panel has "Punch
  strength" and "How tough people are" sliders.
- **Mixamo clips.** `npm run mixamo` moves Mixamo animations onto our skeleton (see below).
- **A test course**: kerbs (8–50 cm), two stair flights, slopes (10–50°), a long flight of steps,
  blocks, an 8 m tower to fall from, and crates and barrels to push. There is also a crowd to walk
  through.
- **Playtest tools** in the side panel: jump to any part of the course, pause, step one frame,
  slow motion, a physics view (capsules, velocity, ground normal, feet), a readout with a speed graph,
  and a slider for every number. Settings are kept in the browser, and you can copy them out or paste
  them back as JSON.

### Controls

| | |
| --- | --- |
| `WASD` / arrows | Walk (a gamepad's left stick works too) |
| Hold `Shift` | Run (RT or a left stick press on a gamepad) |
| `Space` | Jump |
| Click | Punch (X / Square on a gamepad); a quick second click throws a one-two |
| Right-click | Choose someone to edit in the panel |
| Drag, or double-click for mouse look | Look around; the wheel zooms |
| `1`–`7` | Go to a part of the course |
| `R` | Back to the start |
| `V` | Physics view |
| `P` / `.` | Pause / step one frame |
| `H` | Hide the controls help |

## Adding Mixamo animations

Download from mixamo.com with these settings: **FBX Binary, Without Skin, 30 fps, Keyframe
Reduction none, Trim 0 to 100, Mirror off, In Place off.** The clip needs its forward travel, because
that is how its speed is measured. Then:

```bash
npm run mixamo -- <folder with the .fbx files>
```

That writes `public/assets/characters/mixamo.glb`. A clip that loops gets `_Loop` added to its
name. The raw `.fbx` files are git-ignored: Mixamo's terms don't allow sharing them as they are.
The game uses `Standard_Walk_Loop` for walking and `Running_Loop` for running. To use a new clip for a gait,
add it to `MIXAMO_CLIPS` in `src/engine/player/Player.ts`. The "Mixamo clips" box in the panel
switches back to the built-in clips to compare.

## Running it

Needs Node 20.19 or later.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5181>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 5181 |
| `npm test` | Unit tests (Vitest): physics, movement, foot IK, body parameters |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Typecheck and build into `dist/` |
| `npm run check` | Typecheck, tests and build |
| `npm run mixamo -- <folder>` | Move Mixamo `.fbx` clips onto the skeleton |
| `npm run characters -- <folder>` | Rebuild the character files from the Quaternius packs (see [`ASSETS.md`](ASSETS.md)) |

## Layout

| Path | What's in it |
| --- | --- |
| `src/engine/physics/` | `PhysicsWorld` (Jolt setup, bodies) and `CharacterBody` (the player's capsule) |
| `src/engine/player/` | `Player` (physics, movement and animation together) and `locomotion.ts` (the movement maths, no dependencies) |
| `src/engine/animation/FootIK.ts` | Feet on the ground: leg IK, hip drop, foot tilt, foot locking, catch-up steps |
| `src/engine/combat/Punch.ts` | The punch: timing, shoulders, arm IK, the guard |
| `src/engine/ragdoll/Ragdoll.ts` | The limp ragdoll: parts and joints from the skeleton, and the bones following it |
| `src/engine/character/` | Bodies, clips, seeded parameters and mass, clothes, `Character` |
| `src/engine/core/` | Input (keyboard, mouse, gamepad) and the follow camera |
| `src/playground/` | The test course, the crowd, the HUD, the physics view, the panel and its tools, and saved settings |
| `src/main.ts` | Puts the playground together and runs the loop |
| `tests/` | Headless tests (Jolt runs in Node) |
| `tools/` | The character build and the Mixamo import |
| `public/assets/characters/` | Bodies and clips (CC0, see [`ASSETS.md`](ASSETS.md)) and the converted Mixamo clips |

Started from `games/open-world` in [she1bys/J-web](https://github.com/she1bys/J-web).

# Nation 965

An open-world game set in Kuwait, played in the browser. It began as this repo's test bed for
character physics and animation (everything below), and is now in full game development. The aim
is the weighty, grounded feel of a modern open-world crime game: real gravity, momentum, feet that
stay planted. Built with three.js, Jolt Physics (WebAssembly), TypeScript and Vite.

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
- **Fist fighting, from Mixamo clips.** Click to punch: each click throws the next punch of a
  jab → cross → hook combo (Mixamo "Punching", "Cross Punch" and "Hook Punch"), and between punches
  you hold a guard. The punch squares up to the nearest person in front and the fist is pulled onto
  their face (or chest, if the face is out of reach) at the moment the clip lands. A hit pushes them
  with the punch's momentum (35 N·s jab, 60 N·s cross, 55 N·s hook) and costs them balance by that
  impulse against their mass (head hits count more, heavier people take more). A light hit plays a
  reaction clip ("Receive Punch To The Face" for the head, "Hit To Body" lower down); a heavier one,
  or too many, hands the body to physics. Some people fight back with the same punch clips, and you
  react to their hits the same way. Punches also knock crates and barrels about.
- **The crowd uses the same Mixamo clips:** the walk, the run, the punches, the hit reactions and
  the get-ups.
- **Animation quality** (for you and everyone in the crowd):
  - **Smooth transitions** (`Character.transition`): changing clip uses *dead blending*, a form of
    inertialization. The old pose carries on the way it was moving, slowing down, while the new
    clip blends in over it, so nothing snaps or freezes. `PoseBlender` does the same for layers
    drawn over the animation (a punch starting, a hit's flinch).
  - **Feet that stay put:** people near the camera get foot placement and locking too, and they
    speed up and slow down like a person, with their walk or run playing at the rate that matches
    their speed. Foot placement runs last, after punches and hit reactions.
  - **Standing at ease** (`StandPose`): standing still, the idle's wide, knees-bent ready stance is
    turned into a relaxed one, with the feet about hip-width apart and nearly level and the knees nearly
    straight (two-bone IK, the hips raised to suit). When you stop, the feet settle into it with a small
    step or two, one foot at a time, instead of sliding.
  - **Setting off cleanly:** speeding up or slowing down leans the body from the hips, so the legs and
    feet stay where the animation has them (tipping the whole body over pushed the swinging foot into
    the floor). The first step starts with one foot planted under you and the other swinging through,
    and a planted foot is held until the animation lifts it. You reach running speed in about 0.4 s.
  - **Nothing through the floor:** the physics body's capsules are sized from each person's own
    skin, hands are physics parts, and feet start at the heel. `GroundClamp` lifts the body and
    bends an arm or leg off the floor when a clip (a get-up, say) would put it through.
- **Bodies that react with physics** (our own active ragdoll, the same idea as the euphoria
  technology behind GTA's reactions, built from scratch; `src/engine/ragdoll/ActiveRagdoll.ts`).
  Hit, barged into or tripped, a body becomes physics all the way through: a 14-part Jolt ragdoll
  (jointed capsules sized and weighted from that person) whose joints have muscles, motors pulling
  towards a target pose with a strength per body region. On top, behaviours decide the target pose
  and the strength from what's happening to the body:
  - **Balance:** holds a stance with the torso over the hips, tracks the centre of mass and the
    "capture point" (where a foot must go to stop the body) and steps there to catch itself.
  - **Fall:** once balance is lost the legs give, the arms reach for the floor where the body is
    going, and the head is held up.
  - **Flail:** falling from a height, arms wheel and legs pedal until just before landing.
  - **Down:** a hard landing makes the muscles give out at once; then they let go bit by bit until
    the body lies still, then it gets up: Mixamo "Stand Up" from the back, "Standing Up" from face
    down (with the Mixamo clips off, it rolls onto its back and uses the built-in get-up).
  - **Knocked out:** a hard blow to the head switches every muscle off.

  A light punch makes someone stagger a step or two and recover; a few in a row, or one big one,
  puts them down. Running into people at a run barges them. Falling faster than 9 m/s (about a 4 m
  drop) or pressing `G` (trip) does the same to you, and you get control back once you're up. A
  "balance assist" (forces standing reflexes would make: the hips held up, the body drawn over the
  feet) helps it stand; it fades with how stunned the body is, so a big enough hit beats it.
  The panel's "Body reactions" group tunes all of it.
- **Reacting to what's around** (`Awareness`, for you and the crowd): something flying at you is
  noticed after a human reaction time (about 0.2 s) and the head and upper body turn to follow it.
  If it's about to hit the head or chest, the forearms come up in front of the face, the head turns
  away and ducks, and the shoulders hunch.
- **Hit by thrown things:** balls strike the body itself (they pass the movement capsule) and the part
  they hit is worked out from their path. A hit to the head or body plays the face or body hit clip, as
  strongly as the knock was hard (a football is a quick flinch, a harder hit the full recoil), and the
  upper body rocks away and springs back; arms and legs give and come back. People in the crowd react
  the same way. Enough knocks, or a heavy ball, and the body goes down with physics.
- **Your body is always physical.** While you're in control, your ragdoll follows the animation
  every physics step (each part steered to where the animation has its bone), so it pushes things
  and gets pushed. Something that touches a part and changes its speed knocks it: that part (and,
  a little, the ones joined to it) gives, the drawn bone shows it, and it comes back over about
  0.6 s. A knock is measured as the whole body's change of momentum (the joints' pulls between
  parts cancel out in it, so it's only what came from outside). A football makes your head or
  torso flinch; a 6 kg medicine ball (about 1 m/s to the whole body) takes you off your feet and
  your balance reflexes take over. The following body doesn't touch the floor or walls (the
  animation keeps it out of them), only loose objects and other bodies. Press `F` to have a ball
  thrown at you, and see "Knocked" in the readout.
- **Mixamo clips.** `npm run mixamo` moves Mixamo animations onto our skeleton (see below).
- **A flag with cloth physics.** Kuwait's flag flies on a 7 m pole beside the start. The cloth is
  simulated in real time (Verlet particles joined by stretch, shear and bend links, pinned to the
  pole): gravity pulls it and the wind pushes on each small piece of it by how squarely the air
  meets it, so it streams out, ripples and flaps by itself. The wind gusts and has turbulence that
  travels down the flag. Wind speed, gusts and direction are sliders in the panel's "Wind (flag)"
  group (the default is a gentle 3.5 m/s breeze); at 0 m/s it hangs down the pole.
- **A test course**: kerbs (8–50 cm), two stair flights, slopes (10–50°), a long flight of steps,
  blocks, an 8 m tower to fall from, and crates and barrels to push. There is also a crowd to walk
  through.
- **Playtest tools** in the side panel: jump to any part of the course, throw balls, pause, step one frame,
  slow motion, a physics view (capsules, velocity, ground normal, feet, and for bodies that are physics their parts, centre of mass, capture point and where they step and reach), a readout with a speed graph,
  and a slider for every number. Settings are kept in the browser, and you can copy them out or paste
  them back as JSON.

### Controls

| | |
| --- | --- |
| `WASD` / arrows | Walk (a gamepad's left stick works too) |
| Hold `Shift` | Run (RT or a left stick press on a gamepad) |
| `Space` | Jump |
| Click | Punch (X / Square on a gamepad); each click throws the next of jab, cross, hook |
| `G` | Trip: stumble at a walk, go down at a run, a shove from behind when standing |
| `F` / `Shift`+`F` | A football / a medicine ball thrown at you from a random side |
| `T` | Throw a football where the camera looks (`Shift` for the medicine ball) |
| Run into someone | Barge them |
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
add it to `MIXAMO_CLIPS` in `src/engine/player/Player.ts`. (The built-in walk, jog and sprint are
only a fallback for when no Mixamo clips are loaded.)

## Unreal's Game Animation Sample

Epic's Game Animation Sample (about 1,900 motion-capture clips: locomotion, starts, stops, pivots,
crouching, jumps, mantles, vaults and hurdles) is brought in on a Windows PC with Unreal Engine 5.9:

1. Put the sample project in `unreal-sample/` (git-ignored, and skipped by the dev server).
2. Export it (Unreal runs with no window; about 45 minutes for everything):

   ```powershell
   .\tools\unreal\run-export.ps1 -Steps meshes,anims,data
   ```

   That writes `unreal-sample/export/`: the mannequins, every clip as `.fbx` with a `.json` of its
   root motion, foot sync markers, contact curves and notifies, and the motion-matching databases
   and traversal montages (with their warp windows) as `data/*.json`.
3. Convert a group of clips onto the game's skeleton:

   ```bash
   npm run ue -- --out traversal Traversal/Mantle Traversal/Vault
   ```

   That writes `public/assets/characters/ue/<group>.glb` and lists it in `ue/index.json`, which
   the game loads. Each clip plays in place; its root motion is kept as a trajectory in
   `clip.userData.root`, with its foot contacts and warp windows.

Browse every clip the game has at `animations.html` (<http://localhost:5181/animations.html>):
scrub, slow down, follow the root motion, see the foot contacts, with a 1 m ledge for the
traversal moves.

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
| `npm run ue -- --out <group> <folders>` | Move Unreal sample clips onto the skeleton |
| `npm run characters -- <folder>` | Rebuild the character files from the Quaternius packs (see [`ASSETS.md`](ASSETS.md)) |

## Layout

| Path | What's in it |
| --- | --- |
| `src/engine/physics/` | `PhysicsWorld` (Jolt setup, bodies) and `CharacterBody` (the player's capsule) |
| `src/engine/player/` | `Player` (physics, movement and animation together) and `locomotion.ts` (the movement maths, no dependencies) |
| `src/engine/animation/FootIK.ts` | Feet on the ground: leg IK, hip drop, foot tilt, foot locking, catch-up steps |
| `src/engine/combat/Punch.ts` | The punch: timing, shoulders, arm IK, the guard |
| `src/engine/ragdoll/Ragdoll.ts` | The ragdoll: parts and joints from the skeleton, the muscles (joint motors), and the bones following it |
| `src/engine/ragdoll/ActiveRagdoll.ts` | The body's behaviours: following the animation (and feeling knocks), balance and catch steps, falling and bracing, flailing, lying down, rolling over |
| `src/engine/ragdoll/handBack.ts` | From physics back to animation: standing up straight away, or the get-up clip from how the body lies |
| `src/engine/character/` | Bodies, clips, seeded parameters and mass, clothes, `Character` |
| `src/engine/core/` | Input (keyboard, mouse, gamepad) and the follow camera |
| `src/playground/` | The test course, the crowd, the HUD, the physics view, the panel and its tools, and saved settings |
| `src/main.ts` | Puts the playground together and runs the loop |
| `tests/` | Headless tests (Jolt runs in Node) |
| `tools/` | The character build and the Mixamo import |
| `public/assets/characters/` | Bodies and clips (CC0, see [`ASSETS.md`](ASSETS.md)) and the converted Mixamo clips |

Started from `games/open-world` in [she1bys/J-web](https://github.com/she1bys/J-web).

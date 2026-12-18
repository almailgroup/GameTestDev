# Open-world game: the plan

A 3D open world you can walk and drive around, in the spirit of the big open-world crime games
but **entirely our own**: our own city, characters, name and story. The thing that matters most is
the **player physics**: a body that reacts in real time to everything around it.

This document is for discussing the plan as we build. The decisions so far, and the questions
still open, are at the end.

**Working name:** none yet (the game's folder will be `games/<name>` once we choose one).

---

## 1. What we're aiming for

- **Physics first.** The character is a real physical body with muscles, not a puppet playing
  animations. Bumps, falls, stairs, cars and explosions are worked out as they happen, so no two
  reactions are the same.
- **Characters in good shape.** One well-made base body for everyone, with different heights,
  builds and looks.
- **A small world, full of life.** It starts as one dense district, not a huge empty map, and grows
  district by district.
- **Stylised, not photo-real.** Clean shapes, good lighting, soft shadows. It looks better in a
  browser, runs smoothly and keeps every asset matching.
- **Runs in the browser** on an ordinary laptop at 60 frames a second, with keyboard and mouse or a
  controller.
- **Part of tuckzed.** Later the city becomes a hub for the platform: trophies, friends, party voice
  chat, and places to play the other games.

**What we will not do:** copy GTA's (or any game's) name, characters, map, logo, missions or look.

---

## 2. Technology

| Part | Choice | Why |
|---|---|---|
| Graphics | **three.js** (0.187, the version the other games use) | Already in the platform. WebGL 2 first; its WebGPU renderer later, which falls back to WebGL 2 by itself |
| Physics | **Jolt Physics** (the `jolt-physics` WebAssembly build) | Ragdolls whose joint motors follow an animation (its "Powered Rig" demo), a character controller (`CharacterVirtual`), a full car model (engine, gearbox, tyre grip). Originally made for AAA games; three.js ships an add-on for it |
| Language and build | TypeScript and Vite, like every game here | Same checks (`npm run check`), same deploy |
| Animations | three.js animation mixer, plus our own code that adjusts the pose | Blending, foot placement, leaning, and the pose the muscles follow |

**Why not Rapier** (suggested at first): it has no built-in ragdolls that follow an animation, and
its car controller is basic. Jolt has both, and player physics is the priority.

**One thing to be careful about:** the browser build of Jolt makes us free memory by hand. All
physics objects will be created and destroyed in one place so nothing leaks.

---

## 3. The character template

### 3.1 The base model
- **Quaternius "Universal Base Characters"**: free for any use (CC0), clean shape, a standard
  humanoid skeleton, and glTF files that three.js loads directly.
- **Two bodies, one skeleton:** a female and a male body share *exactly* the same skeleton, so
  every animation, every ragdoll and every texture layout works on both. Everything below applies to
  both.
- **Animations:** Quaternius's "Universal Animation Library" 1 and 2 (also CC0, 250+ animations)
  use that same skeleton: walking in 8 directions, jogging, sprinting, crawling, swimming, sitting,
  falling and more. Nothing needs converting.

### 3.2 Height, build and proportions
Every person is the same model with different settings:

| Setting | Range | How |
|---|---|---|
| Height | about 1.55 m to 1.95 m | Stretch the skeleton: legs, spine, neck |
| Weight | thin to heavy | Body shapes: adjustable versions of the mesh, blended in |
| Muscle | soft to muscular | Another body shape, mixed freely with weight |
| Proportions | small changes | Shoulder width, hips, arm length, head size: bone scaling |

**Making the body shapes:** the base model has none, so we make them once: *thin*, *heavy* and
*muscular*. The first try is a script in Blender (it can run without a screen). The fallback is our
own script that moves the mesh's points in or out by body area (belly, hips, chest, upper arms,
thighs).

The animations still fit every size because the skeleton is the same. Foot placement (§4.3) keeps
feet on the ground whatever the leg length.

### 3.3 Textures: clothes are painted on
- **Clothes are part of the body's texture**, so they stretch with every height and weight and
  nothing pokes through.
- **Mix and match in layers:** skin tone, top, bottoms and shoes are separate layers that the
  graphics card combines. For example, 8 tops × 6 bottoms × 5 shoes × 6 skin tones gives 1,440
  looks from a small number of textures.
- **Small attached extras:** hair, hats, glasses and bags are tiny separate pieces attached to a
  bone.
- **One shared material** for everyone, so a crowd stays cheap to draw.
- Compressed textures (KTX2) to keep the download small.

### 3.4 Every person from a seed
Each NPC is made from one number (the *seed*), which picks:
- their body: female or male, height, weight, muscle and proportions;
- their look: skin, outfit and extras;
- their movement: walking style and speed;
- their physics: strength and balance.

The same person always looks the same when you meet them again, and the city never has to store
any of them.

**The player uses the same template**, so a **character creator** comes almost for free.

### 3.5 Body size changes the physics
- **Mass follows weight** (about 50 to 120 kg), split across the body parts in human proportions.
- **Each ragdoll part is sized from that person's bones**, so a tall person has a long ragdoll.
- **A heavy person** barely moves when bumped and is hard to knock over. **A light one** gets
  pushed and thrown further.
- **Muscle strength** varies, so some recover their balance faster than others.
- **Taller people** take longer strides, and **heavier people** walk a bit slower with more sway.

---

## 4. Player physics

The heart of the game. It's built in layers; each one works on its own and makes the next better.

How others built this, and the research behind each layer: [RESEARCH.md](RESEARCH.md).

### 4.1 The physical body
A ragdoll of **13 parts** joined like a human skeleton, with limits on how far each joint bends:
- pelvis, lower spine, chest, head;
- upper arm ×2 and forearm ×2 (the hand is part of the forearm);
- thigh ×2, shin ×2 and foot ×2.

Every joint has a **motor (a muscle)**. Each step, the animation says what pose the body *should*
be in, and the muscles pull the ragdoll towards that pose. How hard they pull is the **strength**,
and it can be set **for each body part**:

- **Full strength:** the body follows the animation closely but still gets nudged by what it touches.
- **Low strength in one part:** that part reacts physically. A knock to the shoulder turns the
  shoulder, and the rest carries on.
- **No strength:** a limp ragdoll.

Most of the time, the player is moved by a **character controller**: an upright capsule that walks,
climbs steps and slides along walls reliably. The ragdoll follows it. When something knocks the
player hard enough, the ragdoll takes over; once they're up again, the capsule takes back over.

### 4.2 The player's states

```mermaid
stateDiagram-v2
    [*] --> InControl
    InControl --> Reacting: bump or hit (small)
    Reacting --> InControl: balance kept
    Reacting --> Stumbling: balance lost a little
    Stumbling --> InControl: caught with steps
    Stumbling --> Falling: can't catch it
    InControl --> Falling: big hit, car, explosion, long drop
    Falling --> Down: lands, stops moving
    Down --> GettingUp: settled for a moment
    GettingUp --> InControl
```

| State | What happens |
|---|---|
| **In control** | You move the character. Animation plus layers 4.3, with muscles at full strength |
| **Reacting** | Something touched you. The parts that were hit go weak for a moment, then strength comes back |
| **Stumbling** | Balance is going. The body takes quick steps to get its feet back under it, arms out. Short loss of control |
| **Falling** | Balance is gone. Behaviours take over (4.5): arms brace, head is protected, tuck and roll. Control lost |
| **Down** | On the ground. Muscles almost off, the body settles naturally |
| **Getting up** | The game sees which way the body lies (face down, face up, on its side) and blends into the right get-up |

### 4.3 Moving with weight (In control)
- **Momentum:** speeding up and slowing down take time; heavier people are slower to change speed.
- **Turning:** quick when walking, wide when sprinting; a sharp turn at a sprint plants a foot and
  pivots.
- **Leaning:** into turns, forward when speeding up, back when stopping.
- **Feet on the ground:** each foot finds the ground under it on stairs, slopes and kerbs, and the
  hips lower to match.
- **Looking:** the head turns towards nearby people, cars and noises.
- **Hands:** walk close to a wall and a hand goes out to it; brush past someone and the shoulders
  turn away.

### 4.4 Balance: knowing when you're going over
- The game tracks the body's **centre of mass** and the **area under the feet**.
- While the centre of mass is over the feet, you're balanced.
- When it moves outside and is moving away fast, the body **steps** in that direction to catch
  itself. Several quick steps is a stumble.
- If no step can catch it (moving too fast, or blocked), the player **falls**.
- Heavier and stronger people tolerate a bigger push before they step.

### 4.5 Behaviours: what makes it feel human
Small rules that set the muscle targets while the body is out of control:

| Behaviour | When | What the body does |
|---|---|---|
| **Catch step** | Pushed off balance | Steps towards where it's falling |
| **Brace** | About to hit the ground or a wall | Arms reach towards the impact point, elbows soft |
| **Protect head** | Falling backwards or tumbling | Chin tucks, arms come up |
| **Flail** | In the air for a while | Arms and legs move as if reaching for something |
| **Roll** | Landing fast from a fall or a car | Tucks and rolls instead of stopping dead |
| **Grab ledge** | Falling past an edge within reach | Hands reach for it and hold if they get there |
| **Writhe** | Down after a hard hit | Slow, small movements before getting up |
| **Get up** | Settled on the ground | Picks the right get-up for how the body is lying |

### 4.6 Reactions you'll see

| What happens | Reaction |
|---|---|
| Walk into a person | Both turn their shoulders; the lighter one may step back |
| Sprint into a person | Both stagger; one may fall, depending on weight and speed |
| Hit by a slow car | Pushed back, catch steps, may fall onto the bonnet |
| Hit by a fast car | Thrown, tumbles, lands differently every time, rolls, gets up hurt |
| Run off a low ledge | Lands with bent knees and carries on |
| Run off a high ledge | Arms out, legs reaching; then a roll or a collapse, by height |
| Trip on a kerb at a sprint | Stumbles a few steps, maybe falls forward and braces |
| Fall down stairs | Tumbles step by step |
| Standing on a moving bus or boat | Sways and shifts feet to stay up |
| Explosion nearby | Thrown away from it, by distance and weight |
| Bail out of a moving car | Hits the road, tumbles and rolls, gets up |

Fighting (punches, weapons) is **not** in the first version; see the open questions.

### 4.7 How the physics runs
- **Fixed steps:** physics runs at 60 steps a second whatever the frame rate, so it behaves the same
  on every computer. Drawing smooths between steps.
- **Physics detail by distance:** the player and people close to them get the full muscle ragdoll.
  People further away just play animations and switch to physics the moment something touches them.
  In the prototype we'll measure how many full ragdolls fit; the aim is at least 8 at once.
- **Budget:** physics should take no more than about 4 ms of each frame on a mid-range laptop.
- **Same results from the same inputs** wherever possible, which helps with replays now and
  multiplayer later.

---

## 5. The first prototype: the physics playground

A plain area made only to test and tune the character. No city yet.

### 5.1 What's in it
- A flat ground with a grid, so distances and speeds are easy to judge.
- **Stairs** (normal, steep, and a long flight to fall down).
- **Slopes** at several angles, and **kerbs**.
- **Ledges** at 1, 2, 4 and 8 metres.
- A **moving platform** (like a bus floor) and a **tilting** one.
- **Boxes, barrels and a swinging weight** to knock over or be knocked by.
- **A crowd** of NPCs of different heights and weights walking around, to bump into.
- **A car**, launched at the player at a chosen speed.
- **An explosion** button at a chosen spot.

### 5.2 Testing tools
- **Body sliders:** height, weight, muscle, strength, and female or male, for the player or any NPC.
- **Look sliders:** skin tone, outfit layers and extras, plus a random button.
- **Slow motion** from 10% to 100%, **pause** and **one step at a time**.
- **Show the physics:** ragdoll parts, joints, centre of mass, the area under the feet, and the
  current state (*In control*, *Stumbling*…).
- **Poke:** click any body part to push it with a chosen force.
- **Replay the last 10 seconds** from any angle.
- **Tuning panel:** strength per body part, balance limits and how fast strength comes back, with
  presets to save and compare.

### 5.3 Controls
- **Keyboard and mouse:** WASD to move, Shift to sprint, Space to jump, mouse to look; the testing
  tools on number keys and a side panel.
- **Controller:** left stick moves, right stick looks, the usual buttons.
- Camera: third-person over the shoulder.

### 5.4 How we'll judge it
A checklist we play through together:
1. Walking, jogging and sprinting feel weighty but respond straight away.
2. Feet never float or sink on stairs, slopes and kerbs.
3. Bumping into people looks natural, and differently each time.
4. Heavy and light people clearly react differently.
5. Falls from each ledge height look right and never stiff.
6. Getting up always matches how the body landed.
7. No shaking, stretching or limbs bending the wrong way.
8. 60 frames a second with the crowd walking and several ragdolls down.

---

## 6. Milestones

Each one ends with something you can play in the browser.

| # | Milestone | What you can try |
|---|---|---|
| 0 | **This plan** | Read it and discuss |
| 1 | **Character template** | The base model in the plain area, with height, weight, muscle and look sliders, and a crowd of 30 random people walking around |
| 2 | **Moving with weight** | Walk, jog, sprint and jump with momentum, leaning, feet on stairs and slopes, and the follow camera |
| 3 | **The muscle ragdoll** | The ragdoll follows the animation; poke or hit any part and it reacts and recovers; limp ragdoll on a big hit |
| 4 | **Balance and behaviours** | Catch steps, stumbles, falls with bracing and rolling, getting up; ledges and stairs |
| 5 | **The world pushes back** | A car, explosions, moving platforms, and bumping through the crowd with different weights |
| 6 | **Tuning pass** | Playing through §5.4 together and tuning until it all passes |

**Where it stands (Dec 2026):** milestones 1 and 2 are done. Most of 3 and 4 is in, as the body
taking over when something happens to it: muscles on every joint, hits that make people stagger
with catch steps or fall, bracing with the arms, flailing in the air, giving out on a hard landing,
rolling onto the back and getting up, and knock-outs. The player's ragdoll also follows the
animation *while in control* (§4.1): small knocks move only the part that was hit, and a big one
hands over to the reflexes. Still to do there: the crowd's bodies following their animations too
(they only have capsules until something happens to them), stumbling over things in your path,
protect-head, roll, grab-ledge and writhe (§4.5), and a get-up for lying on the side.

Animation and contact pass:
- dead-blending transitions between clips and over layers
- foot locking and speed-matched steps for the crowd
- foot placement after every other layer
- ragdoll capsules sized from each body's skin, with hands as parts and feet from the heel
- a ground clamp for animations
- light blows that push the body and rock the part hit, with the feet planted (the physics body
  under your animation for you, a spring on the spine for the crowd)

Fist fighting has started early, from Mixamo clips: a jab, cross and hook combo with the fist pulled
onto the target by IK, hit reactions for the head and the body, crowd members who fight back with the
same clips, and Mixamo get-ups from the back and from face down.

After the playground: fist fighting, then weapons (see §10), cars to drive (with Jolt's car
model), then the first district, traffic and pedestrians, missions, and online play with friends.

---

## 7. Where the code goes

A new game folder like the others, `games/<name>`:

```
games/<name>/
├── src/
│   ├── core/          game loop, fixed physics step, input, settings
│   ├── physics/       Jolt setup; creating and freeing bodies in one place
│   ├── character/     the template: model, body shapes, height, textures, seeds
│   ├── animation/     blending, foot placement, leaning, looking
│   ├── ragdoll/       the 13-part body, muscles, strength per part
│   ├── behaviours/    balance, catch steps, brace, roll, grab, get up
│   ├── playground/    the test area and its objects
│   └── debug/         sliders, slow motion, physics view, poke, replay
├── public/assets/     models, animations and textures (each listed in ASSETS.md)
└── tests/             tests for the parts that can be checked without a screen
```

The playground is a page of its own while we build, and later stays as a hidden test page.

---

## 8. Assets and licences

- **Prefer CC0** (no conditions): Quaternius models and animations, Kenney, Poly Pizza.
- **Every asset is listed** in `games/<name>/ASSETS.md` with where it came from and its licence.
- **Mixamo** animations may be used in the game, but their raw files can't be shared. The repo is
  public, so we'd only commit them converted into the game's own files, never the originals. CC0
  animations come first, so this may not come up.
- **Sketchfab** models: only downloadable ones whose licence allows use in a game, credited in
  `ASSETS.md`.
- Nothing that copies another game's characters, vehicles, logos or places.

---

## 9. Risks and how we handle them

| Risk | Plan |
|---|---|
| Muscle ragdolls are hard to tune (shaking, too stiff, too floppy) | The tuning panel, slow motion and presets from day one; tune one layer at a time |
| The base model's texture layout may not suit painted-on clothes | Check it first in milestone 1; if needed, redo the layout once in Blender |
| Making the body shapes | A Blender script first, our own script as the fallback (§3.2) |
| Jolt's browser build needs memory freed by hand | One module creates and frees every physics object; a leak check in the tests |
| Too many ragdolls slow the game | Physics detail by distance (§4.7), measured in the playground |
| Download size | Compressed models and textures; the playground should load in a few seconds |
| Phones | Desktop first. Phones later, with fewer ragdolls and simpler graphics |

---

## 10. Decisions and open questions

Decided (December 2026):

| Question | Decision |
|---|---|
| What can hurt the player | **Fighting and weapons**, as well as falls, bumps, cars and explosions |
| How a hit lands | **Stagger, then fall:** a hit makes the body stumble and try to keep its balance; a strong hit, or several, knocks it down, and it gets back up |
| Camera | **Third person** over the shoulder; first person later (mainly for aiming) |
| Look | **Stylised** (Quaternius bodies; faces and hair from their character pack) |
| Bodies | **A female and a male body on one skeleton** |
| Devices | **Desktop first:** keyboard, mouse and controller; phones later |
| Character creator | **Yes, later:** the test panel becomes a creator saved to the tuckzed profile once the physics works |
| Vehicles | **Cars first** (they hit people and throw them out); motorbikes and others later |

What fighting and weapons add to the plan:

- **Hit reactions** move up: in milestone 3 a hit is a push on one body part, with its strength and
  direction; milestone 4's balance decides between a flinch, a stagger and a fall.
- **Fist fighting** (punches, blocks, being hit) comes after milestone 4, once the body can keep its
  balance, so blows land on a body that really reacts.
- **Weapons** come after that: holding and aiming (with the arms' muscles following the aim, so
  recoil and being bumped move the aim), then guns' hits as strong pushes on one body part.

Still open:

1. **Name:** a working name for the game (and its folder, now `games/open-world`).
2. **"Additional content":** what you have in mind beyond walking, driving and fighting. It decides
   what comes after the playground.

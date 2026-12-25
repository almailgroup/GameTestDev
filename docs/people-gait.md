# How each person walks, runs and carries themselves

Who somebody is comes from one seed: `personaOf(seed)` (`src/engine/character/persona.ts`) gives their
temperament (hurry, care, boldness, how sociable, how talkative, and so on, each 0…1) and, where the look says
so, that they're old. Everything a body does because of who they are is read from that, in three steps:

| step | where | what it gives |
|---|---|---|
| `gaitOf(persona, { height, weight, woman, robe, shoes, doing })` | `src/engine/character/gait.ts` | the `Gait` record: the numbers a walk or a run takes, in the body they have. The one way to it, for the crowd and the player (`hero`) |
| `mannerOf(…)` | `src/playground/crowd/manner.ts` | the crowd's `Persona`: role (commuter, stroller, loiterer, jogger, nervous), how they wait, what they own (beads, a phone they read or call on), how often they look about and fidget, how lively and talkative they are in company |
| `habitFor(gait, rng, …)` | `src/engine/animation/Bearing.ts` | the `Habit` Bearing lays on the bones: posture, arm swing, the three ways they stand, the things they do with a spare moment |

`alike(a, b)` in `gait.ts` says whether two walks would be taken for the same one from across a street; the
crowd won't put two such people out together (`Crowd.fill`, `Crowd.redress`).

## The `Gait` record

Lengths and speeds are for a body of ordinary size (scaled with it), angles in radians, and "×" is a share of what
the clip itself does. It's made of `STYLES` (what each named way of going changes, all the way), the person's own
temper having more or less of theirs, the years mixed in from 0.4 up, then their spread (`SPREAD`), then the body.
The walking layer (`src/engine/motion/GaitLayer.ts`) lays it over whatever clip plays, reads nothing else about the
person, and never moves a foot that's down.

| field | unit | range | meaning | applied by |
|---|---|---|---|---|
| `style` | word | elder, brisk, stroll, springy, measured, confident, shy, shuffle, steady; out for a run `jogger`, running for it `late`; `player`, `plain` | what you'd call it | tests and tools only |
| `walk` | m/s | 0.7 … 1.82 | usual walking speed | crowd (`Persona.speed`) |
| `runs` | word | trot, jog, dash | how they run when they must | tests; the run's arms below follow it |
| `run` | m/s | 2.1 … 4.6 | flat out (a trot 2.1 … 2.8, a jog 2.5 … 3.3, a dash 3.5 … 4.6) | crowd: fleeing at it, late for a bus at 0.85 of it |
| `jog` | m/s | 2.3 … 3.6 | the pace kept up by somebody out for a run | crowd (a jogger's `Persona.speed`) |
| `loose` | yes/no | | walks in the sample's Relaxed style, not Neutral | crowd (which clip set is searched) |
| `step`, `runStep` | × | 0.7 … 1.2, 0.75 … 1.15 | how long a step is for the pace (the cadence is one over it) | crowd, as the clip's rate (`matchMove`) |
| `bounce` | × | 0.3 … 2 | rise and fall of the hips with each step | walking layer |
| `soft` | m | 0 … 0.035 | ridden lower: knees that never quite straighten | walking layer |
| `sway`, `hipDrop`, `hipTurn` | m, rad, rad | 0 … 0.035, 0.07, 0.08 | the hips over the standing foot, down on the other side, round with the leg going forward | walking layer |
| `shoulders` | rad | −0.03 … 0.16 | the shoulders' turn against the hips | walking layer |
| `lean`, `runLean` | rad | −0.08 … 0.2, … 0.14 | from the waist: + forward, − chest out | half of `lean` is there standing too (`STOOD`): Bearing (`stoop`); the rest, walking and running: walking layer |
| `drive` | rad per m/s² | 0.002 … 0.016 | leaning into speeding up, back from slowing down | walking layer |
| `swing` | ×, left and right | 0.2 … 1.8 | how far the arms swing, never quite alike | walking layer |
| `runSwing` | × | 0.5 … 1.6 | the arms' drive at a run | walking layer |
| `elbow`, `runElbow` | rad | −0.05 … 0.6, −0.35 … 0.5 | how much more the elbows bend (+ forearms high, fists by the chest) | walking layer |
| `wide` | rad | −0.08 … 0.2 | arms out from the sides (+) or close in | as `lean`: Bearing and the walking layer |
| `chin` | rad | −0.14 … 0.24 | + chin down, − up | as `lean` |
| `droop` | rad | −0.05 … 0.12 | shoulders + drooping, − squared | Bearing (`drop`) |
| `runWide`, `runFist` | rad, 0…1 | −0.05 … 0.16, 0.08 … 0.62 | elbows out at a run; hands loose … fists | Bearing |
| `breath` | 1/s | 0.2 … 0.31 | breaths a second at rest | Bearing |
| `toeOut`, `width`, `lift`, `runLift` | rad, m, ×, × | −0.08 … 0.34, −0.014 … 0.07, 0.35 … 1.2, 0.4 … 1.12 | how the feet are carried and set down | walking layer |
| `limp`, `limpSide`, `heavy` | 0…1 | | a bad leg, and which; how heavily each foot lands | walking layer |
| `phase` | 0…1 | | where in the stride they are when somebody else is at its start | crowd (taking up the walk) |

Nobody keeps step with whoever's near: two side by side share a cadence, at different points of the stride
(`Crowd.matchMove`), and anybody else who falls in step with somebody takes theirs a little quicker or slower till
they're out of it (`Crowd.outOfStep`).

## What they do, and when

- **Hands while walking or standing** (`Bearing`, poses laid on the clip with a two-bone reach): behind the back,
  clasped, folded, on the hips, chin in hand; prayer beads; a phone read or held to the ear; a look at a watch, a
  yawn, a rub of the neck, hands joined over the head or at the small of the back in a stretch, the headdress
  straightened, the brow wiped (only in heat). Nobody does what somebody within 9 m is doing, nor the same thing
  twice running. Fingers aren't posed beyond 13 m.
- **Weather, out of doors only** (`Crowd.carry`, `hasteOf`): in rain all but the old walk faster, the timid most,
  and those who mind hold an arm over the head; they give up benches, stalls and strolls and make for a door
  (`CityLife`). In blowing dust all but the hardiest cover nose and mouth.
- **Company** (`social.ts`, `Manners`): greetings on meeting; a hand up to a friend too far off to stop for, and
  one back; talk in turns, the talkative taking more of them, the lively with both hands.
- **Seats** (`Crowd.sit`): the sample's ten sitting-down clips come up to a seat ten ways (head-on and turning
  round, across the front with a quarter turn, from beside or behind it). The one that comes up as the person
  did is taken up at the moment in it that's nearest where they stand, and its own path over the ground walks
  them the last step and turns them (the clips are played in place, so the crowd moves the body along the
  path the clip records in `userData.root`). Getting up: `out_to_stand` or `out_to_walk`, with their step
  forward where there's room (a bench) and in place where there isn't (a chair at a table).
- **What happens round them** (`Crowd.alertTo`, `horn`, `alarm`, `crash`): a car coming, a horn, a fight, a
  crash (heads turn within 16–38 m by how hard it was; the curious stop to watch, the nervous nearby get clear).
- **Shop windows** (`CityLife.window`): those who like to look stop a few metres along a shop's front and look
  in before going to the door.

## Who has the body, standing about

Several things pose the same bones. They go over one another in one order, for the player (`Player.frame`) and the
crowd (`Crowd.update`) alike, each fading itself in and out:

1. the clip: an idle, or a fidget, which has the whole body (the stance lets go for as long as it plays);
2. the stance (`src/engine/animation/Stance.ts`): which leg has the weight, the back and arms that go with it. No
   fidget and nothing for the hands begins while a foot's being moved to its new place;
3. the gait (`GaitLayer`), walking and running only;
4. the bearing (`Bearing`): how they hold themselves, the head's look, and one thing at a time for the hands. The
   stoop, chin and arms-out that the stance already has aren't added again;
5. the feet put on the ground (`FootIK`, `GroundClamp`), the talking arm and the bag (`Manners`), a cup (`Sip`).

A phone is one shape held one way by everybody (`src/engine/animation/phone.ts`): the bearing has it out, and it's
drawn in the left hand's fingers. A face (`src/engine/character/faceLife.ts`: blinks, eyes ahead of the head, a jaw
that talks and yawns) is worked out once a frame for whoever's within 12 m, on foot or behind glass, and left still
further off; no body shows it yet.

## The sample's clips in use for this, and those left

In use: `M_interaction_bench_into_{F,L_090,R_090,BL,BR}_{Lfoot,Rfoot}`, `M_interaction_bench_out_to_stand`,
`M_interaction_bench_out_to_walk`, the `Idle_Break_v*` set, `LookAtPOI_test_patrol_idle_loop_V2` and
`LookAtPOI_test_relaxed_idle_loop` (a look round with the feet apart, and a small one, as breaks in standing).

Left out: `LookAtPOI_test_patrol_walk_01_V2` / `_02_V2` (3.5–4 m there-and-back walks with a turn: people
pacing as they wait use their own walk, so their gait shows); `M_interaction_bench_out_to_run` (9.7 m in
2.6 s from seated: nobody here leaves a seat at a sprint).

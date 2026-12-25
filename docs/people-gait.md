# How each person walks, runs and carries themselves

Who somebody is comes from one seed: `personaOf(seed)` (`src/engine/character/persona.ts`) gives their
temperament (hurry, care, boldness, how sociable, how talkative, and so on, each 0…1) and, where the look says
so, that they're old. Everything a body does because of who they are is read from that, in three steps:

| step | where | what it gives |
|---|---|---|
| `gaitOf(persona, { build, woman })` | `src/engine/character/gait.ts` | the `Gait` record: the numbers a walk or a run takes |
| `mannerOf(…)` | `src/playground/crowd/manner.ts` | the crowd's `Persona`: role (commuter, stroller, loiterer, jogger, nervous), how they wait, what they own (beads, a phone they read or call on), how often they look about and fidget, how lively and talkative they are in company |
| `habitFor(gait, rng, …)` | `src/engine/animation/Bearing.ts` | the `Habit` Bearing lays on the bones: posture, arm swing, the three ways they stand, the things they do with a spare moment |

`alike(a, b)` in `gait.ts` says whether two walks would be taken for the same one from across a street; the
crowd won't put two such people out together (`Crowd.fill`, `Crowd.redress`).

## The `Gait` record

Every number is for a body 1.75 m tall on level ground; speeds scale with √(height / 1.75).

| field | unit | range | meaning | applied today by |
|---|---|---|---|---|
| `style` | word | careful (the old), brisk, stroll, springy, measured, stride, quiet, shuffle, steady | what you'd call the walk | tests and tools only |
| `pace` | m/s | 0.72 … 1.8 | usual walking speed | crowd (`Persona.speed`) |
| `stride` | ratio | 0.76 … 1.18 | a step's length against the usual at that speed | crowd, as the walk clip's rate (`matchMove`) |
| `cadence` | ratio | 1 / stride | steps a second against the usual | the same |
| `bounce` | ratio | 0.65 … 1.35 | rise and fall of the body with each step against the clip's own | **nothing yet**: for the walk and run cycles as they come to be made per person |
| `sway` | rad each way | 0.005 … 0.055 | the chest tipping over the foot that's down | Bearing (`Habit.roll`) |
| `lean` | rad | −0.1 … 0.24 | the back: + bent forward, − chest out | Bearing (`stoop`) |
| `head` | rad | −0.11 … 0.2 | + chin down, − chin up | Bearing (`chin`) |
| `shoulders` | rad | −0.05 … 0.12 | + drooping, − squared | Bearing (`drop`) |
| `armSwing` | ratio | 0.45 … 1.45 | how much of the clip's arm swing they keep | Bearing (`swing`) |
| `uneven` | ratio | −0.28 … 0.28 | + the left arm swings more, − the right | Bearing (`swing`, one number an arm) |
| `armsOut` | rad | −0.05 … 0.12 | arms held out from the sides (+) or close in | Bearing (`wide`) |
| `breath` | 1/s | 0.2 … 0.31 | breaths a second at rest | Bearing |
| `loose` | yes/no | | walks in the sample's Relaxed style, not Neutral | crowd (which clip set is searched) |
| `run` | word | trot, jog, dash | how they run when they must | tests; the arm numbers below follow it |
| `runPace` | m/s | 2.1 … 4.6 | flat out (a trot 2.1 … 2.8, a jog 2.5 … 3.3, a dash 3.5 … 4.6) | crowd: fleeing at it, late for a bus at 0.85 of it |
| `jogPace` | m/s | 2.3 … 3.6 | the pace kept up by somebody out for a run | crowd (a jogger's `Persona.speed`) |
| `runStride` | ratio | 0.85 … 1.12 | a running stride's length against the usual at that speed | crowd, as the run clip's rate |
| `runLean` | rad | 0.02 … 0.14 | how far forward of upright they lean at a run | Bearing |
| `runSwing` | ratio | 0.55 … 1.45 | how much of the clip's arm drive they keep | Bearing |
| `runArms` | rad | −0.32 … 0.38 | forearms carried higher (+, fists by the chest) or lower and looser | Bearing |
| `runWide` | rad | −0.05 … 0.16 | elbows out from the sides (+) or tucked in | Bearing |
| `runFist` | 0…1 | 0.08 … 0.62 | hands open and loose … fists | Bearing (within 13 m) |

Whatever makes the walk and run cycles should read this record and nothing else about the person; the crowd's
part is small (`Crowd.matchMove`: the clip's rate from `stride` / `runStride`, and the shift that keeps two
neighbours from walking in step).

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

## The sample's clips in use for this, and those left

In use: `M_interaction_bench_into_{F,L_090,R_090,BL,BR}_{Lfoot,Rfoot}`, `M_interaction_bench_out_to_stand`,
`M_interaction_bench_out_to_walk`, the `Idle_Break_v*` set, `LookAtPOI_test_patrol_idle_loop_V2` and
`LookAtPOI_test_relaxed_idle_loop` (a look round with the feet apart, and a small one, as breaks in standing).

Left out: `LookAtPOI_test_patrol_walk_01_V2` / `_02_V2` (3.5–4 m there-and-back walks with a turn: people
pacing as they wait use their own walk, so their gait shows); `M_interaction_bench_out_to_run` (9.7 m in
2.6 s from seated: nobody here leaves a seat at a sprint).

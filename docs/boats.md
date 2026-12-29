# Boats

Speedboats, jet skis, small fishing boats and wooden dhows lie at Kuwait's marinas, harbours and islands, and the player can
take any of them out: walk up (or swim up), **Get on**, drive, and get off again onto a pier, a beach or into the water.

## Where the code is

| | |
| --- | --- |
| `src/engine/boat/boats.ts` | the four boats' figures: size, weight, power, how each planes, turns and slides |
| `src/engine/boat/BoatModel.ts` | how a boat floats and goes: no drawing, the tests drive it |
| `src/world/real/sea/shape.ts`, `models.ts` | the boats themselves, made in code: hulls from their lines, decks, seats, wheels, engines |
| `src/world/real/sea/BoatViews.ts`, `shapesWorker.ts` | their shapes, shared by all of a kind and made in a worker (hired as you come near, let go after); every boat's lamps in one draw |
| `src/world/real/sea/moorings.ts`, `floats.ts` | where each lies, and the jet skis' own floats with their steps |
| `src/playground/sea/Boats.ts` | the tie to the game: getting on and off, the controls, what's solid, hints, rumble |
| `src/playground/sea/Skipper.ts`, `steps.ts` | whoever's aboard: foot by foot over the rail, up out of the water, at the helm |
| `src/playground/sea/BoatCams.ts` | the three views: behind, at the helm, over the bow |
| `src/playground/sea/Wake.ts`, `Shade.ts` | wake and spray; the shade a hull gives the water |
| `src/engine/audio/OwnBoat.ts` | what a boat sounds like |

## How a boat floats

- **The sea it's on is the sea that's seen.** The hull has points along its bottom, and each asks for the height of the drawn
  sea there (`swellAt`, `src/world/real/harbour.ts`): the ones deeper in push up harder. So it pitches over a swell, rolls to one
  on the beam, and lies nearly still inside a marina, where the sea is calm.
- **Faster, it planes.** Lift grows with the square of the speed until the hull rides on the water rather than in it: the bow
  comes up first, then it levels and runs easier. A dhow never does: it pushes the water aside at its own pace.
- **Turning.** An engine turns its thrust, a rudder only bites with way on. The boat leans in, swings its stern out and slides,
  more or less by its kind.
- **Shallows and sand.** Close over the bottom the water drags. Headed straight for a beach at speed, it's slowed over the last
  of the water (`sandAhead`), as late as it can be without a jolt; then the bow rides up and the sand holds it, the more of it is
  up there the harder, so it stops with its stern still at the water's edge. Astern gets it off (whoever's aboard puts a foot
  down and shoves).
- **Piers and other boats** push it off softly, by how far it's in and how fast it's coming.
- **Its shade.** `Shade.ts` lays a soft shade on the moving water under and against every hull near by, all in one draw; the
  sun's own shadow of a boat is let go of on a bed deeper than about a metre and a half (`terrainMesh.ts`), where it lay metres off to one side.
- Fixed steps of 1/120 s, drawn between the last two.

## Getting on and off

`Boats.offer` finds a boat within reach and says **Get on**. From a pier the player goes to the rail, puts one foot on it and
the other on the deck, and walks to the helm; from the water they come up over the stern (over the dhow's side); from a beach
they wade out. Every foot is planned beforehand (`Steps`), stays where it's put, and is kept in the boat's own frame, so nobody
slides about on a deck that moves. Getting off looks for footing on either side: a pier first, then a beach, then the water.

Headed for a pier, a boat comes in on an easy hand by itself; steered away from one it lies along, its bow's shoved off.
A boat that's left stays where it was left. Once it's far off and out of sight it's back at its berth.

## Controls

| | Keyboard and mouse | Controller | Phone |
| --- | --- | --- | --- |
| Get on, get off | E | Y | Get on, Get off |
| Go | W | RT | Gas |
| Slow down, astern | S | LT | Astern |
| Steer | A, D | left stick | left side |
| Look round | mouse | right stick | right side |
| Nearer, further | wheel | RB | |
| View | V | touchpad or R3 | View |
| Lights | L | L3 | Lights |

The view a boat's first in is a setting (Boat view). There's no race and nothing to collect: a boat is for going places.

## Adding one

A new berth is a line in `BERTHS` (`moorings.ts`); `tests/moorings.test.ts` checks that there's water under all of it, nothing
solid or drawn in it (the marinas' own yachts aren't solid), room to come away, water enough all the way out to sea, and somewhere to stand beside it (or `wade: true`, off a beach). A new kind needs its figures in
`boats.ts`, a shape in `models.ts` that says where its helm, rails and steps are, and an engine in `OwnBoat.ts`.

`?dev=1` has `playground.boats`; `boats.take(boat)` puts the player at a boat's helm at once. `?boats=0` leaves them all out.

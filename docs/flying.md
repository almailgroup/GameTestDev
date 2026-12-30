# Flying the airport's planes

Any airliner standing at Kuwait International can be flown by the player: up to its nose or its front door, **Enter Plane**
(the same button as a car), off the stand, out to a runway, up, round the country and down again. `docs/airport.md` has
the airport itself and the planes that fly by themselves.

## Where the code is

| | |
| --- | --- |
| `src/engine/flight/airliner.ts` | an aeroplane's figures, all told: the DC-10-30's; `src/world/real/airfield/flown.ts` works out every other type's from the table in `fleet.ts` |
| `src/engine/flight/FlightModel.ts` | the flight model: forces, moments, engines, gear, the ground. No drawing: the tests fly it |
| `src/engine/flight/law.ts` | what turns a thumb into surfaces: the flight assistance, and the plainer law without it |
| `src/engine/flight/jet.ts`, `src/world/real/military/flown.ts` | what a warplane adds (thrust and drag by Mach, an afterburner, a limit of g); the six in those numbers, from the table in `military/types.ts` |
| `src/engine/flight/pilot.ts` | the autopilot: height, heading, speed, the approach and the landing |
| `src/engine/flight/crew.ts` | the two put together at a fixed 120 steps a second, warnings, the map's edge |
| `src/playground/fly/Fly.ts` | the tie to the game: in and out, the controls, what's solid, crashes, hints, rumble |
| `src/playground/fly/PlaneCams.ts` | the six views |
| `src/playground/fly/FlightDeck.ts`, `Panels.ts`, `Legends.ts`, `Heap.ts` | the flight deck: its shell and levers; the panel, pedestal and overhead board; what's written on them; the shapes it's put together from |
| `src/playground/fly/Wing.ts`, `Flown.ts`, `Vapour.ts` | the plane from outside, as flown: its wing cut into the parts that move; those moved, the wing bent, its lamps; what it leaves in the air |
| `src/playground/fly/Displays.ts`, `Captain.ts` | its working screens, the player's own hands on the yoke |
| `src/playground/fly/FlightHud.ts`, `Vapour.ts` | the display with its landing cross, trails and tyre smoke |
| `src/playground/fly/types.ts` | every kind of plane as the flying needs it: seat, door, cameras, edges |
| `src/world/real/military/rocket.ts`, `Himars.ts`, `RocketCams.ts`, `desert.ts` | the HIMARS: its rocket's flight (pure); the launcher and what's seen and heard of it; its two cameras and the time till it hits; where it may be sent: Kuwait's empty desert, and anywhere in Iraq (`tests/desert.test.ts` makes `assets/real/desert.bin` from all the game's own data and checks it) |
| `src/world/real/military/raid.ts`, `Retaliation.ts` | what comes back when a rocket lands in Iraq: missiles fired at the base (pure: their flight, where they may come down); the sirens all over the base, the radar's warning with the time till they arrive (`RadarWarning.ts`), the Patriots sent up to meet them, and what gets through (`tests/raid.test.ts`) |
| `src/world/real/military/ordnance.ts`, `Firing.ts`, `Blasts.ts`, `src/engine/audio/RangeSound.ts` | the warplanes' weapons: where each goes and when it may leave (pure); choosing, letting go, hitting; what's seen; what's heard |
| `src/playground/fly/hangar.ts`, `GlassHud.ts`, `Cloud.ts` | the warplanes': whom they're had from; what's written on the glass; the cloud in a hard turn |
| `src/engine/audio/OwnPlane.ts` | what it sounds like |
| `src/world/real/airfield/ops.ts` | the other planes: they hold for the player's, go around, and take its stand back into use |
| `src/world/real/far/` | the country from high up |

## The flight model

Six degrees of freedom, a rigid body, semi-implicit steps of 1/120 s, drawn between the last two.

- **Air.** The standard atmosphere (temperature, density, the speed of sound by height); the wind of the game's weather,
  stronger with height near the ground.
- **Wing.** Lift by the angle of attack and the flaps' place, with a stall that lets go gradually and shakes first (buffet);
  drag from the shape, from lift, the gear, flaps and spoilers, and a steep rise past about Mach 0.83; ground effect within
  a wing's span of the ground.
- **Turning.** Moments from the tail, the ailerons, the rudder, the engines' line and the damping of each; the surfaces and
  the tailplane's trim move at real speeds.
- **Engines.** Thrust by speed, height and lever; from idle to full takes about eight seconds, as such engines do.
- **Ground.** Four legs, each a spring and an oil damper with a hard end; tyres that roll, brake (less in the wet) and hold
  sideways; the nose wheel steers, less the faster it goes. Sand beside the paving drags the wheels.
- **Its end.** Landing harder than 6 m/s down, without gear, on a wing or the nose, in the sea or into something: broken.
  Nobody's hurt, and two buttons lead on: back to the start of a runway, or out on foot.

### Checked against

`tests/flight.test.ts` flies it with a scripted pilot and holds it to the published figures: stalling and lift-off speeds
by weight and flap, the length of the take-off roll, the first climb, cruising at 9 to 10 km at Mach 0.82, the glide with
the engines idling, that it settles by itself after a knock in pitch, roll and yaw, that energy is only ever lost to drag,
and whole flights (take-off, circuit, approach at three degrees, landing, stop) light and heavy, in still air, headwinds
and crosswinds.

## Flying it

With **Flight assistance** on (Settings, Gameplay; on to begin with) the stick asks for a climb or a turn and lets go into
level flight: banks end at 33 degrees (14 near the ground), the rudder and the trim look after themselves, it won't be pulled into a stall, and
near the ground it eases the last metre. With it off the stick moves the surfaces, with only the yaw damper left.

| | Controller | Keyboard | Phone |
| --- | --- | --- | --- |
| Nose and wings | left stick | arrows | left thumb |
| More power | R2 | W | Power |
| Less power; on the ground brakes, then reverse; pushing back at a stand | L2 | S | Brake |
| Rudder and nose wheel | L1, R1 | A, D | the two arrows |
| Look round | right stick | mouse | right thumb |
| Next view | touchpad, R3 | V | View |
| Gear | d-pad up | G | Gear |
| Flaps out, in | d-pad right, left | F, R | Flaps + and − |
| Spoilers | d-pad down | B | Spoilers |
| On the ground: straight to the runway. In the air: autopilot (lined up with a runway it lands) | Square | X | Runway, Auto |
| Lights | L3 | L | |
| Landing cross on or off | Circle | H | |
| Get out, once it's stopped | Triangle | E | Get out |

Pull the stick back to lift the nose; **Invert pitch** in the settings turns that round. A first flight has a line of help
for each step, which stops once it's been done twice.

## The flight deck

Drawn by itself over the finished world (`engine/core/innerView.ts`): same eye, the depth wiped, its own camera from 4 cm
off, the world's own lamps with as much of them as gets indoors. So the deck and the captain aren't in the world's scene, no
shader squeezes its depth, and edge smoothing and enlarging come after both. Photo mode's camera, once it has left the seat,
sees the plane from outside. The captain is held by the same code as a car's driver: the yoke has to look like a steering
wheel to it (`steering.pivot` with a spinning part inside), and if they ever can't be posed the view goes on without them.

It's made in code, for a kind of plane (`DECKS` in `Panels.ts`: a yoke or a stick by the window, two, three or four throttles),
18 drawings with the DC-10's moving parts. The pass costs 19 draw calls: at a computer 65,000 triangles of deck and 27,000 of
the captain, on a phone 32,000 and 21,000. From dusk its own lamps come up (`uGlow`): a wash from under the glareshield, a
faint one over the pedestal, and the names and scales lit from behind (whatever's bright in the drawn faces). At a computer the
bar of figures along the top is hidden here, as the screens say it all; a phone keeps three figures. Tests:
`tests/flightdeck.test.ts`.

## The plane from outside

The one the player flies is drawn by `Flown.ts`, not with the airport's others (`planes.within` tells `Planes.ts` to leave it, and
its lamps, alone). On the way in `work()` in `Wing.ts` makes a copy of the airport's model with its wing cut along the lines of a
table (`DC10_WING`, measured off the model): five slats, an aileron near the tip and one between the flaps, five spoilers a side,
each closed where it was cut. All of the wing is tied to eleven stations along it, two to a corner, so it bends with no shader of
its own. Gear, flaps, fans, elevators and rudder are still moved by the airport's `Rig`; its paint and its light at night are used as
they are. Still two draws and its shadow's; lamps, beams and heat are one more each when they're to be seen.

- `wingSet`: what each part does for the controls. The outer aileron rests at speed, when the slats are in; the spoilers help a big roll.
- `Bend`: the wing as a spring told the lift and the g: 1.5 m up at the tips in flight, further in a pull, down and back at a hard landing.
- The legs go in and out by the flight model's own springs.
- Lamps: red left, green right, white behind, two red ones turning, the double flash at the tips, landing lights in the wing roots and
  on the nose leg. They show on its own skin, and at night on the air ahead.
- In the air: trails off the engines in the cold high up, threads off the tips in a hard pull or damp air, mist off the flaps' ends slow
  and low when it's damp, shimmer behind the engines (drawn streaks, not the picture bent), smoke off the tyres as they meet the runway.

Tests: `tests/flownplane.test.ts`.

**Take-off:** flaps are set already. Hold power, pull back at about 260 km/h, a little more when it's heavy (the mark on the speed display), gear up, flaps
in as it gathers speed. **Landing:** slow to about 270 km/h with the flaps out and the gear down, fly towards the
two lines of the landing cross. It comes up by the speed (on the flight deck, on the main screen) once the plane's lined up with
a runway, and says left or right, high or low against the three degrees down (`cueFor` in `pilot.ts`). Nothing's drawn in the
air: the runway's own lamps do the rest, its approach lights and the four beside it, white and red: two of each on the way
down, more red too low, more white too high. By day too. Then close the throttles over the threshold and lift the nose a little.
The autopilot does it all by itself from some 18 km out: it slows down with the spoilers if it must, and climbs away again
rather than come in too fast, off the line or without its wheels. Then it flies a circuit (up to 600 m, across, back past the
runway 4.6 km to its side, in again from 12.5 km out) and lands. A push at the stick, and it's the player's.

## The warplanes

Six of the air force's can be flown the same way, with the same buttons: F-16C, F-15E, F/A-18F, A-10C, B-52H, E-767. Nothing on
them fires.

| | Mach high up | Mach low down | climb, m/s | ceiling, m | most g | empty / most, kg | thrust, kN (with burner) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-16C | 2.05 | 1.2 | 254 | 15,240 | 9 | 8,570 / 19,187 | 76 (131) |
| F-15E | 2.5 | 1.2 | 254 | 18,200 | 9 | 15,690 / 36,741 | 2 × 79 (130) |
| F/A-18F | 1.6 | 1.07 e | 228 | 15,940 | 7.5 | 14,552 / 29,937 | 2 × 62 (98) |
| A-10C | 0.58 | 0.58 | 30 | 13,700 | 7.3 | 11,321 / 20,865 | 2 × 40 |
| B-52H | 0.885 at 6,100 m | | 31.85 | 15,000 | 2 | 83,250 / 221,323 | 8 × 76 |
| E-767 | 0.86 | | not published | 12,200 | 2.5 | 85,595 / 174,635 | 2 × 274 |

The figures are the makers' and the air force's own sheets as Wikipedia gives them (December 2026); `e` is an estimate. The B-52's
published 1,047 km/h and Mach 0.86 can't both be at one height; it's held to between the two.

**What's published and what isn't.** The thrust at speed and the drag aren't published: they're worked back from the climb and the top
speeds above, so that the tests for those (within 5%) show the sum comes out, not that it was foretold. Where the wing lets go, how
it's balanced and damped, the roll rates of all but the F-16, the runs to take off and to stop are estimates.

- **The throttle** has a stop at full. Kept pushed there for a moment, it goes past it: a click, a kick in the hand, a mark past the
  stop on the dial, and the afterburner lights about a second later. Drawn back, it's out before the throttle itself comes back.
- **The hands** of the four fighters ask for g and a rate of roll. With full help it holds the bank and the height it's let go in, won't
  be pulled past its g or its wing's angle, and pulls itself out before the ground; with less it only keeps to the limits. The B-52 and
  the E-767 are flown as the airliners are.
- **The views**: the camera behind a fighter goes right over with it, a little late, its up the sky's while the plane's more or less
  upright and the plane's own when it isn't. From the seat it's the model's own cockpit. The glass there has the horizon, the rungs of the
  climb and the way the plane's really going lying on the land they're about, and speed, height, Mach, g and heading beside them. The
  jet's drawn over the world by itself in those views (`innerView.ts`), so nothing near the eye is cut.
- **In the air**: threads off the wingtips and cloud over the wings in hard turns, more in damp air and none high up; a skirt of cloud by the
  speed of sound; the edge of sight greys near the most g (Settings, Gameplay, *Hard turns felt*).

### Their weapons

They work wherever the jet is, in the air with its wheels up. Where a missile finds none of the firing range's old iron ahead of it, it goes
where the nose points. A building in the way stops what's fired (`wall` in `Firing.ts`; only where the buildings' own shapes are loaded).
Nobody and nothing in the city is hurt: people near run off. A fighter's controls are listed at the left as it's flown (I puts them away).

Fire is Space, A or Fire (held for the cannon; one press, one bomb or missile), the next weapon C, B or Weapon: only in the air with the
wheels up, for on the ground the first is the wheel brakes. A press that began as something else fires nothing. The green cross stands
where it'd come down, corners round what a missile would go for (the old iron nearest the nose). What's fired is gone from under the wings,
and the shells from the cannon, till the plane's back at a stand. A target hit is blackened, knocked about and burns for half a minute;
craters fade after two or three. The crump comes late by its distance, all of it made in `RangeSound.ts`, without recordings.
There are no points, no clock and no targets that move. `tests/ordnance.test.ts` flies it all, 400 random shots for the rule among them.

`tests/jets.test.ts` flies all six against the table; `tests/warplane.test.ts` has the seats, cameras, glass and cloud.

## The other planes

The player's plane is one of the airport's own, taken out of its timetable (`Ops.take`). While it's about, nobody is
cleared onto a runway it's on or near the end of, planes coming in go around, planes taxiing stop short of it, and the
stand is given to others. Left somewhere (`Ops.leave`), it stands there till the player's well away. There are always four
or more standing by, whatever the hour (`KEEP`).

## The country from the air

On foot the world is drawn to about 4 km and the haze hides the edge. From about 50 m up:

- the haze opens out with height, to some 60 km on a clear day (each weather still has its own share of that);
- under and past the tiles there's one coarse mesh of the whole map with two satellite pictures on it (`FarGround.ts`,
  `tools/build-far-ground.py`), the sea's shine, clouds' shadows, and at night the towns' lights along their streets. It's
  behind everything in depth, so a tile that isn't in yet shows as ground, never a hole;
- the towns go on past the tiles that have their buildings (`FarTowns.ts`): every building of the country as a plain box in
  its own colours, 8 bytes each in one file (`far-towns.bin`, `tools/build-far-buildings.mjs`), out to 3.4 km; past that a
  point with a roof and a wall to it, fewer of the small ones the further off; towers right out into the haze;
- the roads between them are flat bands along the country's own chart, never thinner than a pixel but paler instead; the
  satellite's own smears of them are painted out of the pictures;
- the near sea goes on past its own charts by the pictures' land and sea (their alpha), then gives way to the far one;
- from 160 m up, or fast, nobody walks below; from where the picture covers it all, the traffic stands still too;
- the faster it goes, the fewer tiles are drawn in full detail (`detail.ts`), and they're asked for ahead of the plane;
- above 3.3 km the picture is laid over the tiles, and at 4.5 km they're let go of;
- the clouds are drawn over the land when they're under the camera.

At the map's edge the controls turn it gently back.

## To try things

`?dev=1` gives `playground.fly`: `fly.crew.model` is the flight model, `fly.phase` where the flight's at. `&far=0` leaves the
far country out, to compare. `&jet=f16,b52` stands
warplanes by the head of the first runway.

# The suspension

(What sets each catalog car apart, its road tests and its tyres are in [car-physics.md](car-physics.md);
the cars listed there have springs of their own instead of the shared templates below.)

How the driveable vehicles' suspension works, where its numbers come from, and how it measures
against real vehicles. The code is in `src/engine/vehicle/suspension.ts` (the model: springs,
bump stops, tyres, dampers, roll), `src/engine/vehicle/specs.ts` (each vehicle's data) and
`src/engine/vehicle/Vehicle.ts` (the model, applied to Jolt's vehicle every physics step).
The road tests are in `tests/suspension.test.ts` and `tests/helpers/handling.ts`. The graphs below
come from `node tools/suspension-report.mjs`, which runs those tests and redraws
`docs/suspension/*.svg` and `docs/suspension/data.json`.

The measurements below were made on the vehicles the game had then. Now every vehicle is a model
from the catalog (`src/world/traffic/catalog.json`), and each rides on the springs named there
(`springs`: `suv`, `suv_irs`, `pickup`, `saloon` …, in `specs.ts`); the old SUV, the work pickup,
the quad and the buggy are gone, their figures kept here for the bands they set.

## In short

Before this change, each wheel was Jolt's spring in its frequency mode (1.35–2.0 Hz, one
symmetric damping ratio of 0.42–0.5). Jolt works that frequency out against the effective mass
at the wheel, which is less than a corner's share of the car, so the body actually bounced at
1.7–2.4 Hz: the stiffness of a race car. The anti-roll bars were set at 25–110 N/m, where real
ones are several thousand N/m at the wheel. There were no bump stops (only Jolt's hard stop at
full bump), the tyres didn't give, and all the tyre forces reached the body at the contact patch.
The vehicles leaned only 1.5–3.7°/g, hardly pitched, and a 10 cm bump at 60 km/h hit the body
with 2–4 g.

Now:

- **Springs** are set from real ride frequencies (1.1–1.6 Hz, with the rear 10–20 % above the
  front for a flat ride) and the mass over each wheel. The **tyre's** vertical give is in series,
  as it is on a real car.
- **Leaf springs** on the pickups' rear axles have two stages, with helper leaves that come in
  under load, and Coulomb friction between the leaves.
- **Bump stops** are progressive (foam: soft as they touch, then stiffening fast). There is a
  **top-out**: at full droop the suspension sits on its stop and only the tyre gives.
- **Dampers** are digressive (a steep low-speed slope up to a knee, then shallower). Rebound is
  2.1–2.2× bump. The buggy's bypass shocks get harder in the last quarter of their stroke.
- **Anti-roll bars** have real rates, worked out for a roll gradient in each class's real range,
  with more roll stiffness at the front than its share of the weight. The live axles' springs sit
  inboard, so their roll stiffness is lower; that is modelled too.
- **Roll centres** and **anti-dive / anti-squat** are set separately per axle.

It all runs inside Jolt's own suspension constraint, so it is implicit and stable at the game's
60 Hz step (and at 30 Hz).

## How it works in Jolt

Jolt's wheel is massless and rigid. Each step it casts a cylinder from the wheel's attachment
point to find the ground, which gives a suspension length `L`, and then solves a soft constraint
along the suspension with a stiffness `k`, a damping `c` and a preload. The vehicle hooks Jolt's
`OnPostCollide` callback (`VehicleConstraintCallbacksJS`). That callback runs after the wheels
have found the ground and before the constraint is set up. In it, for each wheel, the vehicle:

1. Takes Jolt's compression `X = Lmax − L`. This is the suspension's own compression `x` plus the
   tyre's squash.
2. Solves the suspension and the tyre in series (`corner()` in `suspension.ts`, a Newton solve
   inside a bracket): `x + tyreSquash(S(x) + B(x)) = X`. Here `S` is the spring plus the bump stop
   and `B` is what couples the wheel to the one across the axle (the bar). The result is the force
   `F` on the ground and its slope `dF/dX` there.
3. Works the damper's force out at the suspension's speed. That speed is the change in `X` since
   the last step, times the suspension's share of a change in `X`. The force becomes a damping
   coefficient (force over speed), with the tyre's own small damping added. A damper is never
   allowed to pull the tyre off the ground harder than the spring pushes it on.
4. Sets Jolt's spring to that stiffness, that damping, and the preload length that makes its
   force exactly `F`. `mSuspensionSpring.mMode` is `StiffnessAndDamping`.

The non-linear spring is linearised about where it is now, and the damper is evaluated at its
latest speed. Jolt solves both implicitly, so the result is stable at any stiffness. Even a bump
stop at more than 1 MN/m and a tyre rim at 8× the tyre rate are steady at the fixed 60 Hz step;
a test also drives the buggy over dunes at a 1/30 s step. At rest, the forces balance exactly,
so nothing jitters and the body falls asleep. The tests check both.

A few things had to be added beside Jolt's own vehicle:

- **Anti-roll bars** are part of each wheel's force: `B = k_bar·(x − x_other)`. Jolt's own
  `VehicleAntiRollBar` is not used. It drops the bar entirely when a wheel lifts. In this version
  it also feeds its value in as a velocity bias, so its "stiffness" isn't N/m. Here, a wheel in
  the air hangs at full droop (`x = 0`), and the bar's other end pulls that corner of the body
  down. A real bar does the same against its top-out stop, so there's no false lift when a wheel
  comes up.
- **A live axle's springs** sit inboard under the frame, about 0.66–0.72 of the track apart. They
  resist roll by the square of that. This is modelled as a negative coupling across the axle,
  `−k·(1 − r²)/2`, added to the bar. Heave is unchanged and the roll stiffness is right.
- **Roll centre and anti-dive.** Jolt applies all of a wheel's tyre forces (suspension, braking,
  driving and cornering) at one point, `mSuspensionForcePoint`. That point is placed at the height
  that gives the axle's anti-dive or anti-squat: `anti × centre of mass height`. A braking or
  driving force applied that high pitches the body by `(1 − anti)` of what it would at the
  ground. Each step a torque then moves the last step's cornering forces from that height up to
  the roll centre, so the roll centre and the anti-pitch geometry are set independently.
- **Friction.** Jolt's default tyre-on-ground combination (the geometric mean) is reproduced in
  the same callback object, which Jolt requires to be complete.

Jolt has no unsprung mass. The body carries all of the vehicle's mass, so each spring is set
from the whole corner mass. That keeps the real car's ride frequency, sag and travel. The real
wheel rate, carrying only the sprung mass, is listed beside it. Wheel hop (the 10–15 Hz unsprung
resonance) isn't simulated; the tyre in series stands in for it.

## The data

Units: frequencies in Hz, rates in kN/m, travel in mm, damping as a ratio of critical. "Game
rate" is the spring at the wheel in the game, which carries the whole corner. "Real rate" is the
same frequency on a real car's sprung mass. Travel is droop / bump to the stop / the stop's own
squash. The weight split comes from the game's geometry (the centre of mass between the axles):
it is 47–50 % on the front for all of them.

| Vehicle (real reference) | Axle | Kind | Ride Hz | Corner kg (unsprung) | Game / real rate | Travel | ζ bump / rebound, knee | Roll centre, anti | Tyre | Bar |
|---|---|---|---|---|---|---|---|---|---|---|
| Full-size SUV (Land Cruiser 300, Tahoe) | front | coil, double wishbone | 1.15 | 622 (65) | 36.6 / 32.4 | 100 / 90 / 45 | 0.30 / 0.62, 0.10 m/s | 0.12 m, 20 % | 290 | 7.8 |
| | rear | coil, 4-link live axle | 1.30 | 653 (90) | 51.2 / 43.1 | 110 / 110 / 50 | 0.30 / 0.62 | 0.42 m, 35 % | 290 | 8.8 (springs at 0.68 of track) |
| Old SUV (Land Cruiser 80, Patrol Y60) | front | coil, live axle | 1.10 | 633 (95) | 34.1 / 28.4 | 120 / 100 / 50 | 0.27 / 0.56 | 0.36 m, 20 % | 270 | 8.3 (0.66) |
| | rear | coil, live axle | 1.25 | 642 (95) | 46.4 / 38.6 | 115 / 120 / 50 | 0.27 / 0.56 | 0.45 m, 35 % | 270 | 1.9 (0.68) |
| Crew-cab pickup (Hilux double cab) | front | coil, double wishbone | 1.20 | 572 (60) | 36.2 / 32.0 | 100 / 90 / 45 | 0.29 / 0.60 | 0.13 m, 20 % | 320 | 2.1 |
| | rear | leaf, 2-stage ×2.35, 4 % friction | 1.45 | 628 (105) | 62.3 / 50.2 | 80 / 120 / 60 | 0.27 / 0.56 | 0.45 m, 30 % | 320 | 0 (0.72) |
| Work pickup (Hilux single cab) | front | coil | 1.25 | 391 (50) | 26.6 / 22.9 | 90 / 85 / 40 | 0.29 / 0.60 | 0.12 m, 20 % | 260 | 4.0 |
| | rear | leaf, 2-stage ×2.4, 5 % friction | 1.55 | 434 (90) | 48.9 / 37.3 | 70 / 130 / 60 | 0.27 / 0.56 | 0.42 m, 30 % | 260 | 1.1 (0.72) |
| Saloon and taxi (mid-size) | front | coil, strut | 1.30 | 367 (45) | 27.3 / 23.6 | 80 / 75 / 35 | 0.30 / 0.65 | 0.07 m, 15 % | 240 | 9.5 |
| | rear | coil, multi-link | 1.45 | 383 (45) | 36.6 / 31.7 | 85 / 85 / 35 | 0.30 / 0.65 | 0.11 m, 30 % | 240 | 0 |
| Quad with rider (Grizzly 700) | front | coilover, double wishbone | 1.45 | 87 (18) | 8.3 / 6.4 | 60 / 100 / 30 | 0.30 / 0.62, 0.15 m/s | 0.15 m, 35 % | 55 | 3.1 |
| | rear | coilover | 1.60 | 93 (22) | 11.3 / 8.3 | 60 / 120 / 35 | 0.30 / 0.62 | 0.17 m, 45 % | 55 | 0 |
| Dune buggy (long-travel side-by-side) | front | dual-rate coilover, bypass ×2.5 | 1.15 | 203 (30) | 11.5 / 9.7 | 150 / 240 / 50 | 0.32 / 0.66, 0.18 m/s, digressive ×0.35 | 0.15 m, 25 % | 140 | 3.9 |
| | rear | dual-rate coilover, bypass ×2.5 | 1.30 | 207 (35) | 15.3 / 12.5 | 170 / 270 / 50 | 0.32 / 0.66 | 0.20 m, 35 % | 140 | 0 |
| Cybertruck (dual motor, adaptive air) | front | air, double wishbone, progressive ×1.6 | 1.20 | 747 (75) | 48.7 / 43.2 | 110 / 120 / 45 | 0.30 / 0.64, 0.10 m/s | 0.10 m, 20 % | 330 | 33.1 |
| | rear | air, multi-link, progressive ×1.6 | 1.35 | 843 (80) | 74.3 / 65.9 | 110 / 130 / 50 | 0.30 / 0.64 | 0.14 m, 30 % | 330 | 7.1 |
| Full-size SUV, Land Cruiser 300 style (VX.R, AVS) [Toyota LC300] | front | coil, double wishbone | 1.15 | 662 (65) | 39.2 / 34.9 | 100 / 90 / 45 | 0.30 / 0.62, 0.10 m/s | 0.12 m, 20 % | 290 | 13.5 |
| | rear | coil, 4-link live axle | 1.30 | 688 (90) | 54.6 / 46.3 | 110 / 110 / 50 | 0.30 / 0.62 | 0.42 m, 35 % | 290 | 13.4 (0.68) |
| Luxury full-size SUV, QX80 style (Hydraulic Body Motion Control) [Infiniti QX80] | front | coil, double wishbone | 1.15 | 709 (65) | 42.4 / 38.0 | 100 / 90 / 45 | 0.30 / 0.62, 0.10 m/s | 0.12 m, 20 % | 290 | 24.6 |
| | rear | coil, double wishbone | 1.30 | 666 (70) | 52.2 / 45.8 | 100 / 100 / 50 | 0.30 / 0.62 | 0.15 m, 30 % | 300 | 6.5 |
| Hybrid luxury SUV, LX700h style (AVS) [Lexus LX700h] | front | coil, double wishbone | 1.15 | 713 (65) | 42.7 / 38.3 | 100 / 90 / 45 | 0.30 / 0.62, 0.10 m/s | 0.12 m, 20 % | 290 | 13.7 |
| | rear | coil, 4-link live axle | 1.30 | 687 (90) | 54.4 / 46.2 | 110 / 110 / 50 | 0.30 / 0.62 | 0.42 m, 35 % | 290 | 13.7 (0.68) |

The three full-size SUVs made from real models (`lc300`, `qx80`, `lx700h`) use the full-size SUV's
corners (the QX80-style one independent at the back, as the real one's double wishbones are), on
their own weights, wheelbases, tracks and tyres from their makers' figures: the Land Cruiser 300
VX.R 2,630–2,700 kg, 2.85 m, 1.665 m tracks, 265/55 R20; the QX80 about 2,700–2,770 kg, 3.075 m,
275/50 R22; the LX700h about 2,800 kg, 2.85 m, 265/50 R22. Their adaptive dampers (AVS, the QX80's
hydraulic body control) aren't modelled as such: the dampers are the class's, mid-range. Their
engines' torque is set a little under the real figures, as the game's gearbox shifts without the
real ones' losses, which brings their 0–100 km/h times to the published ones.

More detail on some columns:

- **Bump stops** push 3–4.5× the corner's static load when fully squashed. Past full squash the
  rate climbs further, and Jolt's own hard stop sits just beyond that.
- **Dampers.** The knee is at 0.1 m/s (0.15 on the quad, 0.18 on the buggy). Above it the slope
  falls to 0.45 of the low-speed slope (0.35 on the buggy).
- **Tyres** reach their rim after 50–80 mm of squash; from there the rate is 8× the tyre's.
- **Bars** in brackets give how far apart a live axle's springs are, as a share of the track.

Each vehicle's roll gradient from its springs and bars, as designed: SUV 5.5°/g, old SUV 6.5,
crew pickup 5.3, work pickup 6.5, saloon 3.9, quad 4.9, buggy 4.7, Cybertruck 4.5. The bars are set for a target
in the class's range (`setBars()`), with the front taking at least 55 % of the roll stiffness
(OptimumG's "magic number": a little above the front's share of the weight). When one axle's
springs alone are already stiffer than its share, that axle gets no bar and the vehicle ends up a
little stiffer than the target. That happens on the saloon's rear and on the pickups.

### Where the numbers come from

- **Ride frequencies.** Street cars run 1.0–1.5 Hz, with the rear 10–20 % higher than the front
  for a flat ride [Penske; OptimumG 1]. OptimumG gives 0.5–1.5 Hz for passenger cars [OptimumG 1].
  The spring rate follows from the frequency, the mass over the wheel and the motion ratio:
  `K = 4π²f²m/MR²` [OptimumG 1–2]. The rates here are at the wheel, so `MR = 1`. The ride rate is
  the wheel rate and the tyre in series, `k·kt/(k + kt)` [Altair, ride rate]. The pickups'
  empty-truck rears are above the passenger-car range on purpose: their leaves are made for a
  payload.
- **Damping.** Passenger cars use a damping ratio of about 0.25 for comfort; race cars use
  0.65–0.7. A baseline damper curve takes a mean slope of `4πζfm`, with bump at 2/3 and rebound at
  3/2 of it below the knee, and the slopes halved above it (bump 1/3, rebound 3/4) [OptimumG 3–4].
  The ratios here are a little firmer than comfort (bump 0.27–0.32, rebound 0.56–0.66) for
  "soft but controlled". Normal driving moves a car's dampers at up to about 0.3 m/s, and rough
  roads up to about 1 m/s [Dixon]. That is why the knee is at 0.1 m/s and the graphs run to 1 m/s.
- **Roll gradients.** SUVs roll 4–8°/g and most passenger cars 3–6°/g [OptimumG, Bar Talk].
  The roll-stiffness formula (springs and bars, in series with the tyres, against `m·g·h`) and the
  front share of roll stiffness are OptimumG's [OptimumG 2], after Milliken & Milliken, *Race Car
  Vehicle Dynamics* (SAE, 1995). No published band was found for quads or side-by-sides, so the
  SUV band is used for them as the nearest and is labelled that way on the graph.
- **Anti-dive and anti-lift.** Road suspensions have 0 % to about 50 % [Altair, anti-dive; US
  6,945,541 ("typically about 50 percent")]. The values here are 15–45 %.
- **Leaf springs.** A two-stage pickup pack: ARB Old Man Emu EL122RB for the Tacoma is rated
  120/283 lbf/in, a ratio of 2.36 [ARB listing; from a retailer's listing, not checked against
  ARB's own data]. Interleaf friction is the main source of a leaf spring's hysteresis [SAE
  2017-01-0421]. The 4–5 % of corner load used here is chosen, not measured.
- **Travel.** The Grizzly 700 has 7.6 in (193 mm) of travel in front and 9.1 in (231 mm) behind,
  with a rear anti-sway bar [Yamaha]. The RZR Pro R has 22.25 in (565 mm) of wheel travel in front
  and 24.5 in (622 mm) behind, 16 in of ground clearance and a dry weight of about 990–1,075 kg
  [Polaris]. The game's buggy is smaller (820 kg), so it gets 390–440 mm to the bump stops (440–490 mm including them). A side-by-side with two
  people weighs 767–991 kg, 57 % of it on the rear, on a 1.24–1.31 m track [CPSC/S-E-A].
- **Centre of mass and mass classes.** NHTSA's database of measured vehicles gives SUVs a static
  stability factor of about 1.04–1.26. That puts the centre of mass at about 0.65–0.75 m for a
  1.65 m track, which matches the game's 0.66–0.7 m for the SUVs and pickups [NHTSA 1999].
- **Tyres.** 240 kN/m for a saloon, 260–320 kN/m for SUV and light-truck tyres. An FSAE forum
  estimate puts passenger tyres at about 300–350 N/mm. The quad's low-pressure tyres (55 kN/m) and
  the buggy's (140 kN/m) are estimates. No published figure was found for either.
- **Air springs** (the Cybertruck) get stiffer as they're squashed: the bag's pressure rises with
  the volume it loses. Here that is a rate 1.6× its standing one at the end of the travel, from
  40 mm into the bump on; with no leaves there's no friction. Tesla publishes the truck's size,
  weight and ground clearance (about 3,100 kg, a 3.81 m wheelbase, 35 in tyres, about 0.43 m of
  clearance at its normal height), not its rates [Tesla]. Its frequencies, damping and roll target
  (4.5°/g: low, for the battery in the floor) are estimates for a heavy truck on air, in the
  same ranges as the others. The model's wheelbase is 3.67 m (3.6 % short of the real one).
- **Unsprung masses**, droop/bump splits, bump stop forces, roll-centre heights and tyre rim
  travel are typical engineering values for each layout (double wishbone, strut, live axle). They
  are not taken from one car's data sheet.

Sources:

- [OptimumG 1–6] M. Giaraffa (and S. Brisson), *Tech Tip: Springs & Dampers*, Parts 1–6,
  OptimumG. Copy read: <https://lfs.net/attachment/32094>
- [OptimumG, Bar Talk] C. Rouelle, *Bar Talk*, OptimumG: <https://optimumg.com/bar-talk/>
- [Penske] *Natural frequency, ride frequency, CPM in race suspension*, Penske Racing Shocks:
  <https://www.penskeshocks.com/blog/natural-frequency-ride-frequency-cpm-in-race-suspension>
- [Altair, ride rate] *Wheel Rate, Ride Rate, and Hop Rate*, Altair MotionView:
  <https://help.altair.com/hwdesktop/hwx/topics/motionview/sdf_wheel_rate_ride_rate_and_hop_rate_r.htm>
- [Altair, anti-dive] *Anti-Dive/Lift and Brake Dive/Lift*, Altair MotionView:
  <https://help.altair.com/hwdesktop/hwx/topics/motionview/sdf_anti-dive_lift_and_brake_dive_lift_r.htm>
- [US 6,945,541] *Vehicle suspension*, US patent 6,945,541:
  <https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/6945541>
- [Dixon] J. C. Dixon, *The Shock Absorber Handbook*, 2nd ed., Wiley, 2007. Damper velocities.
- [SAE 2017-01-0421] *Simulation Modeling on Dynamic Stiffness of Leaf Spring Based on Three-link
  Model*: <https://saemobilus.sae.org/content/2017-01-0421/>
- [ARB listing] ARB EL122RB rear leaf spring, 120/283 lbf/in (retailer listing).
- [Yamaha] Grizzly EPS specifications: <https://www.yamahamotorsports.com/models/grizzly-eps/specs>
- [Polaris] RZR Pro R Ultimate specifications:
  <https://www.polaris.com/en-us/off-road/rzr/2026/models/rzr-pro-r/rzr-pro-r-ultimate-ghost-white-metallic-specs/>
- [CPSC/S-E-A] G. J. Heydinger, *Circle Testing of Two Recreational Off-Highway Vehicles on a
  Dirt Surface*, S-E-A for the CPSC, 2013: <https://www.cpsc.gov/s3fs-public/ROVCircleTesting.pdf>
- [NHTSA 1999] Heydinger et al., *Measured Vehicle Inertial Parameters — NHTSA's Data Through
  November 1998*, SAE 1999-01-1336
- [Tesla] Cybertruck specifications, tesla.com/cybertruck (size, weight, clearance, 0–60 mph;
  no suspension rates).
- [Toyota LC300] Land Cruiser 300 (2021–) specifications, Toyota's global newsroom
  (global.toyota/en/newsroom) and its GCC distributors' spec sheets: 4,985 × 1,980 × 1,945 mm,
  2,850 mm wheelbase, 1,665 mm tracks, 3.5 L twin-turbo V6 305 kW / 700 N·m, ten-speed automatic,
  double wishbones front, 4-link rigid axle rear, AVS, 265/55 R20, kerb 2,630–2,700 kg (VX.R).
- [Infiniti QX80] QX80 (2021) specifications, Infiniti's US newsroom (usa.infinitinews.com):
  5,340 mm long, 3,075 mm wheelbase, 5.6 L V8 298 kW (400 hp) / 560 N·m, seven-speed automatic,
  independent double wishbones front and rear, Hydraulic Body Motion Control, 275/50 R22, kerb
  about 2,700–2,770 kg (4WD).
- [Lexus LX700h] LX700h (2025) specifications, Lexus's newsroom (pressroom.lexus.com): 5,100 mm
  long, 2,850 mm wheelbase, 3.4 L twin-turbo V6 hybrid 341 kW (457 hp) / 790 N·m, ten-speed
  automatic, full-time 4WD, double wishbones front, 4-link rear, AVS, 265/50 R22, about 2,800 kg.
- [FSAE forum] tyre vertical rate estimate: <https://www.fsae.com/forums/archive/index.php/t-5819.html>

## How it measures: before and after

The headless test track is a flat plain at the game's 60 Hz step, driven with the game's own pedal
and steering logic. The "before" numbers were measured on the previous code with the same tests.
They are kept in `docs/suspension/before.json`.

- **Roll gradient** comes from a slow ramp of steer at a steady 60 km/h: roll angle over lateral
  acceleration, fitted between 0.1 and 0.6 g.
- **Pitch** is measured with the brake or throttle held so the vehicle decelerates at 0.8 g or
  accelerates at 0.3 g.
- **Heave frequency and overshoot** come from a drop test: the body is let go 40 mm above where
  it stands.
- **The step** is a 50 mm step driven up at 30 km/h.
- **The bump** is 100 mm high and 1 m long, driven over at 30 and 60 km/h.
- **The landing** is the vehicle dropped onto its wheels from 0.5 m.

| Vehicle | Roll °/g | Pitch at 0.8 g braking ° (real band) | Pitch at 0.3 g accel ° (real band) | Heave Hz | Overshoot | Step settles | Bump 30 km/h | Bump 60 km/h (travel used) | Landing from 0.5 m (travel, g) |
|---|---|---|---|---|---|---|---|---|---|
| Full-size SUV | **6.2** (was 3.5) | **2.0** (1.7) [0.8–3.6] | **0.7** (0.6) [0.2–1.4] | **1.32** (1.68) | **24 %** (10 %) | 0.49 s (0.41) | **0.50 g** (1.32) | **1.48 g** (2.05), 61 % | 100 %, 4.2 g (48 %, 3.0 g) |
| Old SUV | **7.5** (3.7) | **2.3** (1.7) [0.8–3.8] | **0.8** (0.7) [0.2–1.4] | **1.26** (1.68) | **38 %** (10 %) | 0.17 s (0.40) | **0.50 g** (1.33) | **0.66 g** (2.29), 52 % | 96 %, 4.0 g (48 %, 3.0 g) |
| Crew-cab pickup | **5.4** (2.4) | **1.2** (0.9) [0.6–2.5] | **0.45** (0.35) [0.1–1.0] | **1.36** (1.79) | **26 %** (9 %) | 0.39 s (0.37) | **0.85 g** (1.57) | **1.05 g** (2.88), 62 % | 98 %, 4.3 g (46 %, 3.9 g) |
| Work pickup | **6.6** (3.3) | **1.4** (1.0) [0.7–3.1] | **0.48** (0.39) [0.2–1.2] | **1.42** (1.86) | **26 %** (10 %) | 0.34 s (0.13) | **0.79 g** (1.72) | **1.15 g** (2.96), 62 % | 100 %, 4.5 g (42 %, 4.0 g) |
| Saloon and taxi | **4.3** (1.5) | **1.2** (0.8) [0.6–2.7] | **0.41** (0.31) [0.1–1.0] | **1.45** (1.93) | **33 %** (8 %) | 0.19 s (0.30) | **0.85 g** (1.96) | **0.95 g** (3.03), 69 % | 104 %, 5.9 g (58 %, 4.2 g) |
| Quad | **5.5** (1.9) | **3.3** (2.0) [2.4–10.8] | **1.3** (0.8) [0.5–4.0] | **1.59** (2.44) | **34 %** (5 %) | 0.37 s (0.11) | **0.65 g** (2.26) | **1.05 g** (4.28), 61 % | 96 %, 4.3 g (32 %, 5.4 g) |
| Dune buggy | **5.1** (1.5) | **2.7** (1.5) [1.1–4.9] | **1.0** (0.55) [0.2–1.8] | **1.30** (2.01) | **27 %** (6 %) | 0.21 s (0.31) | **0.52 g** (1.78) | **0.83 g** (2.83), 27 % | **69 %, 2.7 g** (25 %, 4.7 g) |

How to read the table:

- **Bands for pitch.** No published pitch-gradient data was found, so the real bands are worked
  out from each vehicle's mass, centre-of-mass height and wheelbase. They use the real ranges for
  ride frequency (1.0–1.5 Hz) and for anti-dive (0–50 % braking, 0–70 % accelerating).
- **Heave and overshoot.** The overshoot is the first undershoot after letting go, as a share of
  the 40 mm. Real passenger cars with a bump damping ratio of 0.25–0.3 overshoot by about 30–45 %.
  The old ones overshot by 5–10 %, which is close to critically damped and on 2 Hz springs. That
  was the "stiff" feel.
- **Bump at 30 and 60 km/h.** The figure is the body's peak vertical acceleration.
- **Landing.** The road cars use all their travel landing from 0.5 m, as real ones would (the
  old ones only used about half because their springs were so stiff). The buggy keeps 30 % of its
  travel and lands at 2.7 g, down from 4.7 g.
- **Step settling** got longer for the work pickup (0.13 → 0.34 s) and the quad (0.11 → 0.37 s).
  They were nearly critically damped before; now they make one small overshoot, as real ones do.

The driving (`tests/handling.test.ts`, before → now) is unchanged where it should be. No vehicle
spins or rolls over in the hard turns:

| Vehicle | 0–100 km/h | Braking from 100 km/h | Lateral grip | Lean at 60 km/h | Handbrake slide |
|---|---|---|---|---|---|
| SUV | 7.7 → 7.7 s | 41.2 → 40.8 m | 0.91 → 0.92 g | 4.0 → 6.5° | 64 → 62° |
| Old SUV | 8.7 → 8.7 s | 41.6 → 41.3 m | 0.91 → 0.92 g | 4.2 → 7.8° | 74 → 94° |
| Crew pickup | 7.8 → 7.8 s | 40.5 → 40.2 m | 0.92 → 0.94 g | 2.8 → 5.1° | 51 → 50° |
| Work pickup | 11.0 → 10.9 s | 40.2 → 40.3 m | 0.90 → 0.90 g | 3.8 → 6.2° | 88 → 93° |
| Saloon and taxi | 8.7 → 8.4 s | 41.4 → 41.4 m | 0.88 → 0.88 g | 1.7 → 3.8° | 89 → 76° |
| Buggy | 5.2 → 5.3 s | 38.7 → 38.3 m | 0.96 → 0.96 g | 2.3 → 6.0° | 146 → 143° |
| Quad (top speed 88 km/h) | — | 27.5 → 27.5 m from 83 km/h | 0.91 → 0.92 g | 2.7 → 5.6° | 165 → 158° |

The full-size SUVs made from real models (new; real figures in brackets, from their makers):

| Vehicle | 0–100 km/h | Top speed | Braking from 100 km/h | Lateral grip | Lean at 60 km/h | Handbrake slide |
|---|---|---|---|---|---|---|
| Land Cruiser 300 style | 6.4 s (6.7) | 206 km/h (210, governed) | 40.8 m | 0.92 g | 6.5° | 54° |
| QX80 style | 6.6 s (6.7) | 204 km/h (about 210) | 40.9 m | 0.92 g | 6.2° | 42° |
| LX700h style | 6.4 s (6.5) | 210 km/h (210) | 41.4 m | 0.92 g | 6.5° | 46° |

### Graphs

Each panel is one vehicle class. Blue is the game now (aqua is the rear axle where there are two
curves), dashed orange is before, and the grey band is the real-world range.

**Spring force vs travel:** the springs and bump stops, with the band of linear rates for the
class's real ride frequencies.

![Spring force at the wheel vs suspension travel](suspension/spring.svg)

**Damper force vs velocity:** digressive, rebound stiffer than bump, against OptimumG's baseline
band. Before, the damper was linear and the same both ways. The leaf springs' friction shows as
the small step through zero on the pickups' rear axles.

![Damper force vs velocity](suspension/damper.svg)

**Roll vs lateral acceleration**, against the published roll gradients.

![Body roll vs lateral acceleration](suspension/roll.svg)

**Drop test:** the natural frequency and the damping, against a one-mass model at the class's
frequencies and damping ratios.

![Drop test heave response](suspension/heave-drop.svg)

**Step response:** a 50 mm step at 30 km/h.

![Step response heave](suspension/heave-step.svg)

**A 100 mm bump at 60 km/h.**

![Bump at 60 km/h heave](suspension/bump-60.svg)

## Tests that changed

- **`tests/vehicle.test.ts`, "is put together sensibly".** The old checks for a single `hz`
  between 1 and 2.5 and a `damping` between 0.3 and 0.8 are gone, along with those fields. They
  are replaced by checks against the real ranges for each axle:
  - ride frequency between 1 and 1.8 Hz;
  - rear frequency 5–25 % above the front;
  - bump damping between 0.2 and 0.4, and rebound 1.8–3× bump;
  - a positive preload, and a static travel inside the hard stop;
  - a roll gradient inside the class's published band.

  The check that the front bar is at least the rear bar is now a check that the front's share of
  the roll stiffness is at least its share of the weight. This change is intended: the SUV's live
  rear axle needs a rear bar to make up for its inboard springs, but the front still takes more of
  the roll stiffness, which is what keeps it understeering.
- **New in `tests/vehicle.test.ts`:**
  - every vehicle stands still on its springs, falls asleep, with each wheel within 6 mm of where
    it should stand, and the wheels carrying its whole weight;
  - the buggy crosses the dunes at a 1/30 s step, upright and on its bump stops less than a tenth
    of the time;
  - in lighter gravity it stands on the same springs with all four wheels down.
- **New `tests/suspension.test.ts`:**
  - the model on its own: the springs rise monotonically, with the right slope and progressive
    bump stops; the dampers are digressive and asymmetric, with the leaf friction and the bypass
    zones; the suspension and tyre in series hold the static load at the design ride frequency;
  - each vehicle on the test track, held to its class's ranges: roll gradient, heave frequency
    (within 15 % of the design), overshoot, pitch inside the worked-out real band, settling, no
    bottoming on the 100 mm bump at 30 km/h, a smoother ride over the bump than before, no jitter
    and asleep at rest, and for the buggy, travel to spare over the bump at 60 and on the landing.
- **`tests/handling.test.ts`:** no ranges were changed. It still passes.

## Not done, and limits

- **No unsprung mass in Jolt**, so there is no wheel hop. The tyre in series and a small tyre
  damping stand in for it.
- **Weight distribution comes from the game's geometry**, with the centre of mass midway along
  the box: about 50/50. Real vehicles are SUV about 53/47, unladen pickups about 57/43, a
  side-by-side about 43/57. Moving the centre of mass would change the handling and braking
  balance, so it was left alone. The springs are set for the weight the game actually puts on
  each axle, so the vehicles stand level.
- **One force point per wheel in Jolt** sets anti-dive and anti-squat at an axle to the same
  share. On a real car, braking and driving can differ.
- **The quad's and buggy's roll band** is the SUV band, the nearest published one. Their tyre
  rates and the leaf friction share are estimates.
- **A body let go just above its rest height** can come to sleep about 2 mm low. It creeps back
  slower than Jolt's sleep threshold. This shows in the drop graph. A real car's dampers and
  bushings do much the same.
- **Not tried in a browser or by hand.** All the numbers are from the headless tests.

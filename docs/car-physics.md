# How each car drives

Every car in the catalog drives on its own real data: where its weight sits, what tyres it's on, how it
steers, brakes, leans and puts its power down. It's written once, in `tools/model-cars/handling.mjs`, and
`node tools/build-model-cars.mjs specs [id …]` puts it into `src/world/traffic/catalog.json` (no model is
rebuilt; the words and the road tests stay with the tools). `src/engine/vehicle/specs.ts` makes a car of it, `tyres.ts` says what each kind of tyre does on
each kind of ground, and `Vehicle.ts` drives it. The springs are explained in [suspension.md](suspension.md).

A car that isn't in the table yet still drives like its class: `TYPICAL_HANDLING` has a typical SUV, luxury
SUV, pickup, saloon, hatchback, coupé, van and taxi, and a catalog entry with no handling at all gets a
plain set in `specs.ts`.

## The cars

| Car | In a line | Weight, kg (front %) | Centre of mass, m | Tyres | Driven, front share | Differentials f/c/r | Turns lock to lock |
|---|---|---|---|---|---|---|---|
| Land Cruiser 250 | Upright and easy-going: leans, dives on its brakes, never hurried | 2470 (54) | 0.74 | highway | 40 % | open/lsd/open | 3.24 |
| Land Cruiser 300 | Heavy, calm and sure: strong mid-range shove, leans then holds | 2630 (54) | 0.74 | highway | 40 % | open/lsd/lsd | 3 |
| RAV4 Hybrid | Light and front-led: pulled round by its nose, modest, quick to turn in, runs wide early | 1700 (58) | 0.645 | highway | 80 % | open/open/open | 2.76 |
| Escalade | A big V8 lounge: surges and glides, long to stop, unwilling to hurry round bends | 2650 (51) | 0.754 | highway | 40 % | open/lsd/lsd | 3.2 |
| G 63 | Tall and brutal: leaps off the line nose up, its weight thrown side to side, stops hard | 2640 (53) | 0.79 | sport | 40 % | open/lsd/lsd | 2.7 |
| LX 700h | Soft on its height-controlled springs, a motor's quiet push under the turbos, wallows if pressed | 2800 (51) | 0.755 | highway | 40 % | open/lsd/open | 3.2 |
| QX80 | Flat for its size on hydraulic body control: a big V8's rising push, a hard bite on the brakes | 2700 (51) | 0.745 | highway | 25 % | open/lsd/open | 3.5 |
| Cybertruck | Instant and silent: all its shove at once, three tonnes held flat, quick steer-by-wire with the back wheels helping | 3104 (49) | 0.645 | highway | 45 % | locked/open/locked | 0.94 |
| F-150 (2009) | An honest old truck: slow in its steering, light and skittish behind when empty, one wheel spinning in the wet | 2300 (57) | 0.746 | highway | rear | open/open/open | 3.7 |
| Gladiator | Two solid axles and a long frame: vague and slow to answer, wanders at speed, unbothered off the road | 2200 (53) | 0.75 | all-terrain | 35 % | open/lsd/lsd | 3.24 |
| Ram 1500 TRX | Supercharged and firm: nose up, all four clawing, a long-legged truck that flies and lands square | 2914 (57) | 0.79 | all-terrain | 40 % | open/lsd/locked | 3.1 |
| Raptor (2017) | Soft and long-legged on knobbly tyres: floats over anything, squirms and takes its time to stop on tarmac | 2600 (57) | 0.775 | all-terrain | 35 % | lsd/lsd/locked | 3.3 |
| Raptor R | The Raptor's legs with 720 horses: rears up and goes, coils soaking up dunes and kerbs, steers late | 2722 (58) | 0.8 | all-terrain | 38 % | lsd/lsd/locked | 3.3 |
| Silverado Trail Boss | Lifted and nose-heavy: ploughs on in a hard bend, a busy leaf-sprung back, an easy V8 lope | 2300 (59) | 0.785 | all-terrain | 35 % | open/lsd/lsd | 3.4 |
| Charger Hellcat | Rear drive and 707 horses: lights its back tyres off the line, and steps its tail out on the throttle | 2075 (56) | 0.55 | summer | rear | open/open/lsd | 2.6 |
| Maybach S 580 | Floats on air and settles once: hushed, long, planted, turning tighter than it looks | 2370 (52) | 0.585 | comfort | 33 % | open/open/open | 2.4 |
| Express 2500 | A tall steel box: slow, noisy, leaning; empty, its tail goes light and hops | 2450 (56) | 0.8 | highway | rear | open/open/open | 3.6 |
| NX 350h | Neat and tied down for a crossover: a motor's shove off the line, then a busy four working hard; turns in keenly, pushes wide when hurried | 1850 (57) | 0.635 | highway | 75 % | open/open/open | 2.35 |
| Hummer EV SUV | Four tonnes thrown down the road by three motors: squats and goes, turns like a far smaller car on its steering back wheels, takes a long way to stop | 4000 (49) | 0.7 | all-terrain | 37 % | open/open/locked | 2.9 |
| Sierra 1500 AT4X | A V8 truck in hiking boots: racing dampers hold it level over rough ground, lockers at both ends; soft-edged and slow to turn on its mud tyres | 2540 (58) | 0.78 | all-terrain | 35 % | lsd/lsd/locked | 3.3 |
| Malibu | Light for a big family saloon: a small turbo on a belt that never shifts, soft, quiet and safe; its nose runs wide long before anything else happens | 1422 (61) | 0.56 | highway | front | open/open/open | 2.7 |
| SVT Raptor (2010) | The first of the desert trucks: wide, tall, on long soft legs and knobbly tyres, an old V8 working hard to move it; floats, leans and stops in its own time | 2650 (56) | 0.78 | all-terrain | 30 % | open/lsd/locked | 3.4 |
| C 63 Edition 507 | A big unblown V8 in a small coupe: howls to seven thousand, short and darty, its tail quick to move on the throttle | 1765 (54) | 0.5 | summer | rear | open/open/lsd | 2.3 |
| C 63 S Coupe | Twin turbos and wide hips: a wall of shove from low down, huge grip, a differential that thinks; quicker than it feels, calmer than the old one | 1830 (55) | 0.49 | summer | rear | open/open/lsd | 2.2 |
| Mustang Boss 302 | A high-revving V8, a manual box and a live back axle: raw and loud, grips hard on a smooth road, hops and steps aside on a rough one | 1647 (55) | 0.51 | summer | rear | open/open/lsd | 2.6 |

## On the test track

`tests/helpers/roadtest.ts` drives each one headless, on the same physics as the game, and
`tests/carphysics.test.ts` holds them to it. Each cell is before → **now** (the real car's, as published; `*`:
no published test found, estimated from the car's tyres, weight and siblings). "Before" was measured without a
rollout and going round a circle; "now" is as the magazines do it (the clock starts a foot off the line; SAE
J266 for the skidpad and the understeer), so the old 0–60 figures would read about 0.2 to 0.3 s shorter measured the same way.

| Car | 0–60 mph, s | 0–100 km/h, s | Quarter mile, s @ km/h | Top, km/h | 100–0, m | Skidpad, g (left/right) | Turning circle, m |
|---|---|---|---|---|---|---|---|
| Land Cruiser 250 | 6.7 → **7.7** (7.9) | 7.1 → 8.1 | 15.4 @ 148 → **15.9 @ 142** (16.2 @ 138) | 175 → **175** (175) | 42.3 → **44.4** (43.5) | 0.89/0.89 → **0.69/0.69** (0.7) | 13.2 → **12.3** (12.2) |
| Land Cruiser 300 | 6.6 → **6.5** (6.5) | 7.0 → 6.8 | 15.3 @ 150 → **15.0 @ 157** (14.9 @ 151*) | 207 → **210** (210) | 42.2 → **42.6** (42*) | 0.89/0.89 → **0.72/0.72** (0.73*) | 13.2 → **11.9** (11.8) |
| RAV4 Hybrid | 8.8 → **7.6** (7.8) | 9.4 → 8.0 | 17.2 @ 129 → **15.9 @ 141** (16 @ 141*) | 160 → **180** (180) | 42.2 → **43.2** (42.8) | 0.86/0.85 → **0.79/0.79** (0.8*) | 12.5 → **11.1** (11) |
| Escalade | 6.8 → **6.3** (6) | 7.2 → 6.7 | 15.4 @ 150 → **14.8 @ 154** (14.6 @ 155) | 200 → **200** (200) | 41.7 → **45.3** (44.5*) | 0.80/0.81 → **0.70/0.70** (0.71) | 14.0 → **12.2** (12.1) |
| G 63 | 5.2 → **4.0** (4.1) | 5.6 → 4.2 | 13.9 @ 166 → **12.5 @ 177** (12.4 @ 174) | 220 → **220** (220) | 42.0 → **37.5** (37.6) | 0.87/0.87 → **0.78/0.78** (0.81) | 13.3 → **13.6** (13.6) |
| LX 700h | 6.2 → **5.6** (5.8) | 6.6 → 5.9 | 15.0 @ 150 → **14.2 @ 158** (14.3 @ 155) | 210 → **210** (210) | 41.9 → **43.8** (43*) | 0.89/0.89 → **0.72/0.72** (0.73*) | 13.2 → **12.1** (12) |
| QX80 | 6.3 → **6.3** (6.1) | 6.7 → 6.7 | 14.9 @ 149 → **14.8 @ 149** (14.9 @ 153) | 204 → **210** (210) | 42.1 → **39.9** (39.5) | 0.81/0.81 → **0.73/0.73** (0.74*) | 14.1 → **12.7** (12.6) |
| Cybertruck | 4.4 → **4.0** (4) | 4.5 → 4.3 | 12.6 @ 180 → **12.5 @ 180** (12.4 @ 179) | 180 → **180** (180) | 42.2 → **45.1** (44.9) | 0.83/0.83 → **0.75/0.75** (0.75) | 16.5 → **13.4** (13.3) |
| F-150 (2009) | 9.3 → **8.2** (8.8) | 9.8 → 8.7 | 17.5 @ 138 → **16.4 @ 143** (16.7 @ 134*) | 170 → **170** (170) | 41.6 → **46.0** (45.5*) | 0.86/0.79 → **0.71/0.71** (0.71*) | 16.0 → **13.4** (13.3) |
| Gladiator | 8.5 → **7.8** (8.1) | 9.1 → 8.3 | 16.8 @ 129 → **16.1 @ 136** (16.1 @ 137) | 167 → **170** (170) | 41.3 → **45.9** (45.1) | 0.86/0.86 → **0.70/0.70** (0.73) | 15.9 → **13.6** (13.6) |
| Ram 1500 TRX | 5.4 → **4.0** (3.9) | 5.7 → 4.3 | 14.0 @ 165 → **12.6 @ 177** (12.5 @ 174) | 190 → **190** (190) | 41.4 → **42.7** (42.2) | 0.94/0.94 → **0.70/0.70** (0.71*) | 16.8 → **14.7** (14.7) |
| Raptor (2017) | 6.2 → **5.0** (5.3) | 6.5 → 5.3 | 15.0 @ 149 → **13.8 @ 159** (14 @ 157) | 172 → **172** (172) | 41.4 → **50.8** (50) | 0.89/0.89 → **0.68/0.68** (0.68) | 16.5 → **14.6** (14.5*) |
| Raptor R | 5.5 → **4.0** (3.7) | 5.7 → 4.2 | 14.0 @ 171 → **12.4 @ 180** (12.1 @ 180) | 180 → **180** (180) | 41.3 → **45.2** (44.8) | 0.93/0.93 → **0.68/0.68** (0.69*) | 16.8 → **15.3** (15.2) |
| Silverado Trail Boss | 6.7 → **6.6** (6.7) | 7.1 → 6.9 | 15.3 @ 146 → **15.0 @ 150** (15.1 @ 147*) | 170 → **170** (170) | 41.2 → **43.2** (42.8) | 0.87/0.89 → **0.73/0.73** (0.73*) | 16.8 → **14.2** (14.1) |
| Charger Hellcat | 6.2 → **3.9** (3.6) | 6.4 → 4.1 | 14.1 @ 182 → **11.9 @ 200** (11.6 @ 203) | 283 → **312** (320) | 40.1 → **35.9** (36) | 0.93/0.93 → **0.93/0.93** (0.94) | 13.3 → **11.9** (11.9) |
| Maybach S 580 | 5.8 → **4.2** (4.3) | 6.1 → 4.4 | 14.4 @ 163 → **12.7 @ 179** (12.7 @ 179) | 245 → **250** (250) | 40.4 → **41.6** (41) | 0.91/0.90 → **0.86/0.86** (0.86) | 14.6 → **12.6** (12.4) |
| Express 2500 | 9.8 → **8.8** (9.2) | 10.4 → 9.3 | 17.6 @ 127 → **16.7 @ 134** (17 @ 131*) | 160 → **160** (160) | 41.7 → **49.2** (48.5*) | 0.89/0.89 → **0.68/0.68** (0.65*) | 15.5 → **15.0** (14.9) |
| NX 350h | **7.2** (7.4) | 7.7 | **15.7 @ 144** (15.8 @ 143*) | **200** (200) | **43.6** (43.2) | **0.78/0.78** (0.79) | **11.7** (11.6) |
| Hummer EV SUV | **3.6** (3.6) | 3.8 | **12.1 @ 180** (11.9 @ 180) | **180** (180) | **48.5** (48*) | **0.75/0.75** (0.76) | **11.2** (10.8) |
| Sierra 1500 AT4X | **5.9** (5.8) | 6.2 | **14.5 @ 155** (14.4 @ 154*) | **180** (180) | **44.7** (44.5*) | **0.71/0.71** (0.71*) | **14.4** (14.3) |
| Malibu | **7.5** (7.8) | 8.1 | **15.9 @ 139** (16.1 @ 140*) | **207** (210) | **39.7** (39.5) | **0.85/0.85** (0.86) | **11.5** (11.4*) |
| SVT Raptor (2010) | **8.6** (8.5) | 9.2 | **16.6 @ 136** (16.5 @ 140) | **161** (161) | **49.8** (49*) | **0.69/0.69** (0.69*) | **13.6** (13.6) |
| C 63 Edition 507 | **4.1** (4) | 4.3 | **12.3 @ 192** (12.3 @ 190*) | **280** (280) | **37.1** (37*) | **0.92/0.92** (0.93*) | **11.8** (11.8) |
| C 63 S Coupe | **3.9** (3.8) | 4.1 | **12.1 @ 193** (12 @ 195) | **290** (290) | **35.5** (35.5*) | **0.97/0.97** (0.98*) | **11.4** (11.3) |
| Mustang Boss 302 | **4.2** (4.4) | 4.6 | **12.6 @ 184** (12.85 @ 182) | **249** (249) | **35.8** (35.3) | **0.93/0.93** (0.94) | **11.3** (11.2*) |

| Car | Understeer, °/g | Lean, °/g | Dive, ° | Squat, ° | Kerb: g / travel used | Tail out under power, ° | Wheelspin off the line, s | Sand: 0–50 km/h, s / top, km/h |
|---|---|---|---|---|---|---|---|---|
| Land Cruiser 250 | 0.1 → 3.7 | 5.7 → 6.9 | 3.4 → 4.2 | 1.7 → 2.3 | 1.0 / 80 % → 0.9 / 79 % | 6 → 4 | 1.4 → 0.0 | 5.6 / 89 |
| Land Cruiser 300 | 0.1 → 3.2 | 5.7 → 5.6 | 3.5 → 4.0 | 1.7 → 1.7 | 0.9 / 81 % → 1.1 / 80 % | 6 → 5 | 1.3 → 0.0 | 5.3 / 101 |
| RAV4 Hybrid | 0.0 → 3.0 | 4.3 → 4.7 | 2.7 → 2.8 | 1.1 → 1.3 | 1.7 / 89 % → 1.9 / 88 % | 6 → 5 | 0.2 → 0.0 | 7.9 / 87 |
| Escalade | 0.2 → 3.5 | 5.9 → 5.0 | 3.1 → 3.6 | 1.5 → 2.2 | 1.2 / 81 % → 1.1 / 79 % | 6 → 5 | 1.4 → 0.0 | 5.4 / 97 |
| G 63 | 0.1 → 2.6 | 5.8 → 5.8 | 3.4 → 3.7 | 1.9 → 2.2 | 0.9 / 81 % → 1.2 / 79 % | 6 → 5 | 1.2 → 0.8 | 4.6 / 110 |
| LX 700h | 0.1 → 3.4 | 5.8 → 6.2 | 3.4 → 4.8 | 1.9 → 2.8 | 1.1 / 79 % → 1.0 / 79 % | 6 → 4 | 0.7 → 0.1 | 5.2 / 101 |
| QX80 | 0.1 → 3.0 | 5.6 → 4.3 | 3.0 → 3.5 | 1.6 → 2.5 | 1.2 / 81 % → 1.2 / 77 % | 6 → 5 | 0.1 → 0.0 | 4.8 / 89 |
| Cybertruck | 0.5 → 2.1 | 4.7 → 4.2 | 1.7 → 1.3 | 1.0 → 0.9 | 1.1 / 67 % → 1.2 / 64 % | 6 → 3 | 0.1 → 0.0 | 4.7 / 116 |
| F-150 (2009) | 1.3 → 4.1 | 4.7 → 5.7 | 1.7 → 1.7 | 0.5 → 0.6 | 1.4 / 82 % → 1.2 / 80 % | 43 → 6 | 3.3 → 0.5 | 23.6 / 51 |
| Gladiator | 0.3 → 4.6 | 6.4 → 7.4 | 2.1 → 2.5 | 1.0 → 1.8 | 1.1 / 75 % → 0.9 / 75 % | 5 → 5 | 0.0 → 0.0 | 4.0 / 99 |
| Ram 1500 TRX | 0.5 → 4.0 | 6.4 → 6.1 | 2.1 → 2.7 | 1.1 → 1.9 | 0.9 / 73 % → 1.0 / 52 % | 6 → 6 | 1.1 → 1.4 | 3.0 / 127 |
| Raptor (2017) | 0.5 → 4.5 | 4.9 → 6.6 | 1.9 → 2.8 | 1.1 → 1.6 | 1.2 / 81 % → 0.8 / 56 % | 6 → 5 | 0.6 → 0.7 | 3.8 / 116 |
| Raptor R | 0.5 → 4.6 | 6.4 → 6.6 | 2.3 → 3.4 | 1.2 → 2.3 | 1.0 / 74 % → 1.0 / 55 % | 6 → 5 | 2.4 → 3.0 | 3.1 / 137 |
| Silverado Trail Boss | 0.5 → 4.7 | 5.5 → 5.9 | 1.6 → 1.8 | 0.8 → 1.0 | 1.3 / 82 % → 1.1 / 81 % | 6 → 6 | 0.1 → 0.0 | 3.8 / 110 |
| Charger Hellcat | 0.2 → 1.9 | 3.0 → 2.9 | 1.2 → 1.4 | 0.5 → 0.7 | 2.2 / 94 % → 2.4 / 96 % | 104 → 44 | 5.1 → 3.7 | 16.1 / 60 |
| Maybach S 580 | 0.4 → 2.4 | 4.0 → 4.7 | 1.8 → 2.4 | 1.0 → 1.7 | 1.7 / 90 % → 1.4 / 92 % | 6 → 4 | 1.3 → 0.1 | 10.1 / 82 |
| Express 2500 | 0.5 → 4.1 | 5.9 → 6.9 | 1.9 → 1.9 | 0.6 → 0.7 | 1.2 / 82 % → 1.1 / 82 % | 14 → 5 | 0.1 → 0.3 | 23.7 / 51 |
| NX 350h | 3.4 | 4.1 | 2.5 | 1.3 | 1.7 / 93 % | 5 | 0.0 | 7.6 / 89 |
| Hummer EV SUV | 3.2 | 4.6 | 2.0 | 1.6 | 1.1 / 54 % | 2 | 1.2 | 3.2 / 136 |
| Sierra 1500 AT4X | 4.5 | 5.6 | 1.7 | 1.1 | 1.1 / 75 % | 6 | 0.0 | 3.6 / 113 |
| Malibu | 3.0 | 4.4 | 2.6 | 1.1 | 1.6 / 92 % | 6 | 0.1 | 11.4 / 77 |
| SVT Raptor (2010) | 4.3 | 6.4 | 2.7 | 1.6 | 1.1 / 61 % | 5 | 0.0 | 4.7 / 91 |
| C 63 Edition 507 | 1.8 | 2.6 | 1.4 | 0.8 | 2.5 / 96 % | 5 | 0.6 | 17.1 / 57 |
| C 63 S Coupe | 1.7 | 2.3 | 1.4 | 0.8 | 2.4 / 96 % | 6 | 0.5 | 15.1 / 63 |
| Mustang Boss 302 | 2.0 | 2.7 | 1.7 | 1.0 | 2.3 / 93 % | 5 | 0.5 | 15.1 / 59 |

- **Skidpad.** Before, all of them held 0.8 to 0.94 g; tall ones on real tyres hold 0.68 to 0.8.
- **Tail out:** the most the body points away from where it's going, full throttle out of a slow bend.
- **Sand:** before, the ground made no difference to a tyre, so there's nothing to compare.
- **Lean, dive and squat** have no published figures for these cars; they follow each one's springs.
- **Kerb:** 15 cm, at 30 km/h.

## What changed in the physics

- **Wheels in one order.** The catalog had them in each model file's own, and the differentials went by
  number, so the F-150 was driven by its two left wheels. `tests/wheelorder.test.ts` holds that.
- **Weight where it is:** the centre of mass by the car's real front share and height, not at its middle.
- **Tyres** (`tyres.ts`): summer, sport, comfort, highway and all-terrain, each with its own grip, bite, how
  much it loses with load, and what it does on tarmac, paving, gravel, dirt, sabkha and sand. A tyre used
  hard one way has less left for the other.
- **They roll.** The engine's braked wheels used to be stopped dead in one step below about 40 km/h; now ABS
  holds each to what its tyre can take and the wheel goes on turning with the road.
- **Drive:** front-led, rear or split by a centre differential that can be open, limited-slip or locked;
  limited-slip and locked axles; a torque converter off the line; turbo lag; each gearbox's shift time;
  traction and stability control that let some cars slip more than others.
- **Steering:** each car's own turns lock to lock, lock from its real turning circle, the inside wheel
  turning more, vagueness for the ones that have it, and rear steering on the Cybertruck and the Maybach.
- **In the air** it's held gently towards level, as a driver does with the throttle (a game's kindness: before
  it, a long jump put a heavy truck on its nose).

## Tyres on the ground

The physics' ground used to be the bare ground under the road, and the asphalt is drawn 5 cm over it, a
pavement 18. `src/world/real/roadSkin.ts` gives the wheels (and only them) the drawn streets themselves, in 31 m
squares round each moving car. Measured on Salmiya's streets, drawn tyre against drawn road
(`tests/tyregap.test.ts`; + a gap, − sunk in); in the running game itself, the driven car's tyres were 0.0 to 0.1 cm
off the drawn ground standing and rolling, on the street and on the beach, and the traffic's within 0.3:

| | Mean | Worst |
|---|---|---|
| Before: the surface under any wheel | −5.6 cm | −18.0 cm |
| Now: a car driven 95 m, its tyres as drawn | 0.00 cm | 0.09 cm |
| Now: parked cars, stood on the ground's own slope | 0.00 cm | 0.00 cm |
| Now: the traffic's lanes | −0.04 cm | 0.62 cm |
| A fuel station's slab, before (not in the physics at all) | −6 cm | −7 cm |
| Now: the slab under a wheel; its bays' parked cars | 0.00; −0.71 cm | 0.00; −1.00 cm |

- `tyreSquash.ts` presses each tyre flat where it touches, by the load on it (1.5 to 2 cm standing). A wheel turns
  exactly as far as it rolls while its spokes can be seen; past that `rimBlur.ts` runs them together, so they never
  flicker or seem to go backwards.
- `groundShade.ts` darkens the ground under each car and each tyre.
- `tyreMarks.ts` and `tyreDust.ts` draw what the physics says is really happening (`Vehicle.contact`): rubber
  where a tread slides on tarmac, tracks in soft ground, dust, smoke and spray. Rolling in the dry leaves nothing.
- `TyreSound.ts` makes the roll, the crunch and the squeal from the same numbers.

## Where the figures come from

Weights, power, torque and gears are the makers' (`tools/model-cars/specs.mjs`). The rest, by car:

- **Land Cruiser 250:** Edmunds' 2026 test (0–60 8.3 s, 16.3 s at 85.8 mph, 60–0 133 ft, 0.70 g), Car and Driver (7.7 s); turning circle auto-data.net; steering Toyota UK.
- **Land Cruiser 300:** 0–100 in 6.80 s, The Citizen (South Africa); turning radius and tracks Toyota Brunei.
- **RAV4 Hybrid:** Edmunds (7.8 s, 60–0 131 ft); steering, drag and tracks Toyota UK.
- **Escalade:** Car and Driver (ESV 5.9 s, 0.71 g; 2017: 0.73 g, 70–0 202 ft), MotorWeek (6.2 s, 14.7 s at 96 mph); turning circle Kelley Blue Book; tracks GM.
- **G 63:** Edmunds (4.1 s, 12.4 s at 108.2 mph, 60–0 115 ft, 0.81 g); turning circle autocentrum.pl.
- **LX 700h:** Car and Driver (5.5 s, 14.0 s at 99 mph) and MotorTrend (6.2 s, 14.7 s at 93 mph), both through 0-60specs.com; Lexus (6.4 s).
- **QX80:** Car and Driver 2016 (6.2 s, 15.1 s at 95 mph), Edmunds (60–0 116 ft), axle weights, drag and turning circle from its published specifications.
- **Cybertruck:** Car and Driver (3.9 s, 12.4 s at 111 mph, 70–0 187 ft, 0.75 g, 113 mph); turns, turning circle and drag Tesla's owner's manual.
- **F-150 (2009):** PickupTrucks.com (8.96 s); steering ratio Ford; axle weights and turning circle from published specifications.
- **Gladiator:** Edmunds (8.5 s, 16.3 s at 84.3 mph, 60–0 138 ft, 0.73 g), the mean of 13 published tests (8.06 s); steering, turning circle and track FCA.
- **Ram 1500 TRX:** Car and Driver (3.7 s, 12.3 s at 110 mph), MotorTrend and Cars.com (4.1 s, 12.7 s at 106 mph); steering, turning circle and tracks Ram New Zealand.
- **Raptor (2017):** Car and Driver (5.1 s, 13.9 s at 99 mph; later 5.5 s, 14.2 s; 70–0 212 ft; SuperCab 0.68 g), MotorWeek (5.8 s, 14.5 s); travel Ford.
- **Raptor R:** Car and Driver (3.6 s, 12.0 s at 112 mph), MotorWeek (3.7 s, 12.1 s at 113 mph), MotorTrend (60–0 137 ft); turning circle Ford.
- **Silverado Trail Boss:** Car and Driver (RST 5.3 6.1 s, 14.7 s; 2016 Z71 7.2 s, 70–0 184 ft), Edmunds (6.4 s, 60–0 125 ft); axle weights and turning circle from published specifications of the 2020 Trail Boss.
- **Charger Hellcat:** Car and Driver (3.4 s, 11.4 s at 128 mph, 70–0 153 ft, 0.94 g), Edmunds (4.1 s, 11.9 s at 123 mph, 60–0 104 ft, 0.96 g); 204 mph, 56/44 and the turning circle from its published specifications.
- **Mercedes-Maybach S 580:** Car and Driver (4.1 s, 12.6 s at 112 mph), Edmunds' S 580 (4.7 s, 12.9 s at 110.8 mph, 60–0 129 ft, 0.86 g); turning circle and tracks Mercedes-Benz.
- **Express 2500:** axle weights from published specifications; turning circle Cars.com; Eric Peters' road test of the V8 (8.7 s).
- **NX 350h:** Lexus UK's technical specification (0–62 mph 7.7 s with four-wheel drive, 124 mph, kerb weight 1,790–1,870 kg, 4,660 mm long on a 2,690 mm wheelbase, Cd 0.34, 2.35 turns, a 5.8 m turning radius, 235/50 R20); Car and Driver's test (7.6 s, 0.79 g, 180 ft from 70 mph), Autocar's (7.1 s). Its quarter mile is worked out from those.
- **Hummer EV SUV:** Car and Driver's test (11.9 s @ 112 mph, 0.76 g, a 126.7 in wheelbase), MotorTrend's (3.4 s, 11.8 s @ 112.1 mph, 8,660 lb), Cars.com's (3.76 s, 12.12 s @ 111.9 mph); GMC's 830 hp and 3.5 s. Its stopping distance is worked out from its weight and tyres.
- **Sierra 1500 AT4X:** GMC's figures for the 6.2 V8 and ten-speed (420 hp, 460 lb-ft); Motor Matchup's test (5.7 s, 13.99 s @ 96 mph, 5,538 lb), Car and Driver's of a like Sierra (5.4 s). Its quarter-mile speed, stopping distance and skidpad are worked out from the ZR2 it shares everything with.
- **Malibu:** Car and Driver's tests of the 1.5 turbo (7.8 s; 16.4 s @ 85 mph, 171 ft from 70 mph, 0.86 g, 3,135 lb), Edmunds' (113 ft from 60 mph); Chevrolet's dimensions. Its belt drive has no steps: seven are put across its real range. The quarter mile and turning circle are worked out.
- **F-150 SVT Raptor (2010):** Ford's figures for the 5.4 V8 it was launched with (310 hp, 365 lb-ft, the six-speed's ratios, 4.10 axles); Cars.com's test (8.8 s, 5,800 lb), MotorWeek's (8.6 s, 16.5 s @ 87 mph), Jalopnik's (8.2 s). The model's wing says 6.2 L, the later engine: no full test of that one was found, so the 5.4's figures are used. Its stopping distance and skidpad are worked out from the later Raptor's on the same tyres.
- **C 63 Edition 507:** Mercedes-AMG's figures (507 PS, 610 Nm, 0–100 km/h 4.2 s, 280 km/h limited, the seven-speed's ratios); Car magazine's kerb weight (1,730 kg). Its quarter mile, stopping distance and skidpad are worked out from tests of the ordinary C 63 coupe.
- **C 63 S Coupe:** Mercedes-AMG's figures (510 PS, 700 Nm, 0–100 km/h 3.9 s, 290 km/h, the nine-speed's ratios, electronic locking differential); Car and Driver's test of the 2017 coupe (3.8 s, 12.0 s @ 121 mph). Its stopping distance and skidpad are worked out from that test's car on the same tyres.
- **Mustang Boss 302:** Ford's figures (444 hp, 380 lb-ft, 7,500 rpm, the six-speed's ratios, a 3.73 Torsen axle); Car and Driver's test (4.3 s, 12.8 s @ 113 mph), Edmunds' (4.5 s, 12.9 s @ 112.8 mph, 108 ft from 60 mph, 0.94 g, 3,630 lb). Its turning circle is worked out from the GT's.
- **Centre-of-mass heights:** from NHTSA's rollover ratings (its published risk formula turned round to give the static stability factor, half the track over the height) for the RAV4, Escalade, QX80, Cybertruck, F-150, Gladiator, Ram 1500, Silverado and Charger. The two Land Cruisers, the LX, the G-Class and the Maybach aren't rated: theirs are estimated from their height, track and siblings.

Where a car was tested more than once, its target is about the middle of them. Brake distances from 60 or 70 mph
are carried to 100 km/h at the same deceleration. Tyre load curves, damper rates, roll shares and the electronics'
limits aren't published for any of them: they're set so the car does what its road test did.

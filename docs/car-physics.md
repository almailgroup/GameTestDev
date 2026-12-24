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
| Polo 1.6 | Small, light and honest: an eager little engine worked hard through a slow automatic, nose-led and tidy | 1140 (62) | 0.53 | comfort | front | open/open/open | 2.9 |
| Camry Hybrid | Quiet and unhurried: a motor's shove off the line, then a long even pull; soft, safe, front-led | 1665 (59) | 0.55 | comfort | front | open/open/open | 2.7 |
| LS 500h | A long, hushed limousine on air: glides away on its motor, a distant V6 when pressed, never in a hurry to turn | 2265 (52) | 0.56 | comfort | rear | open/open/open | 2.6 |
| Canyon AT4X | A narrow truck on tall mud tyres: a big turbo four that wakes late, spool-valve dampers taking rocks and kerbs square | 2245 (57) | 0.76 | all-terrain | 35 % | open/lsd/locked | 3.2 |
| S 63 Coupe | Two tonnes flung like one: all four wheels and 612 horses off the line, flat on air, the tail helping out of a bend | 2100 (55) | 0.5 | summer | 35 % | open/lsd/lsd | 2.3 |
| Range Rover Sport SVR | A supercharged bellow in a tall body held flat by its active bars: quick, loud, heavier than it pretends | 2335 (52) | 0.7 | sport | 50 % | open/lsd/lsd | 2.7 |
| 330i xDrive | Taut and exact: light on its feet, four wheels sharing a strong turbo four, the back doing a little more of the work | 1660 (52) | 0.52 | summer | 40 % | open/lsd/open | 2.3 |
| John Cooper Works | A terrier: short, stiff and darting, tugging at its front wheels under boost, turning on a coin | 1295 (63) | 0.5 | summer | front | open/open/open | 2.5 |
| Charger R/T | A big, easy V8 saloon: rumbles off, one back wheel scrabbling, rolls and settles, a slow old gearbox | 1930 (54) | 0.56 | highway | rear | open/open/open | 2.6 |
| Land Cruiser 300 twin turbo | The big frame on its adaptive dampers: flatter and firmer than it looks, the turbos' shove from low down, a long way to stop | 2600 (53) | 0.74 | highway | 40 % | open/lsd/open | 3.1 |
| ES 300h | Hushed and soft-footed: a motor's nudge away from rest, then an unhurried hum; its nose runs wide long before anything else happens | 1705 (60) | 0.56 | comfort | front | open/open/open | 2.6 |
| CT5 350T | Rear drive and a light nose: turns in cleanly and sits flat, a small turbo four working ten gears to keep up with its chassis | 1660 (52) | 0.55 | highway | rear | open/open/open | 2.5 |
| Traverse RS | A long family wagon pulled by its nose: an eager V6 that likes its revs, easy and a little soft, pushing wide when hurried | 2070 (57) | 0.685 | highway | 65 % | open/lsd/open | 3 |
| Mustang GT Roush (1996) | A live axle, a loud V8 and no electronics: squats and goes, its tail wagging whenever the pedal's ahead of the tyres | 1530 (57) | 0.52 | summer | rear | open/open/lsd | 2.4 |
| M4 Competition | Rear drive with a hard edge: bites into a bend and holds a g, its tail kept on a short lead | 1725 (53) | 0.5 | summer | rear | open/open/lsd | 2.2 |
| Panamera Turbo | Two tonnes that leave like a sports car: all four dig in, flat on its air springs, and it stops as hard as it goes | 1995 (53) | 0.53 | summer | 30 % | open/lsd/open | 2.5 |
| S 65 Coupé | A thousand newton metres on a short lead: wafts, then hurls itself at the horizon, and holds itself level through a bend | 2180 (54) | 0.55 | summer | rear | open/open/open | 2.3 |
| Cayenne (2011) | An SUV that steers like a car: firm, level and keen into a bend, its V6 working hard for its pace | 2030 (55) | 0.68 | sport | 40 % | open/lsd/open | 2.65 |
| NX 350h | Neat and tied down for a crossover: a motor's shove off the line, then a busy four working hard; turns in keenly, pushes wide when hurried | 1850 (57) | 0.635 | highway | 75 % | open/open/open | 2.35 |
| Hummer EV SUV | Four tonnes thrown down the road by three motors: squats and goes, turns like a far smaller car on its steering back wheels, takes a long way to stop | 4000 (49) | 0.7 | all-terrain | 37 % | open/open/locked | 2.9 |
| Sierra 1500 AT4X | A V8 truck in hiking boots: racing dampers hold it level over rough ground, lockers at both ends; soft-edged and slow to turn on its mud tyres | 2540 (58) | 0.78 | all-terrain | 35 % | lsd/lsd/locked | 3.3 |
| Malibu | Light for a big family saloon: a small turbo on a belt that never shifts, soft, quiet and safe; its nose runs wide long before anything else happens | 1422 (61) | 0.56 | highway | front | open/open/open | 2.7 |
| SVT Raptor (2010) | The first of the desert trucks: wide, tall, on long soft legs and knobbly tyres, an old V8 working hard to move it; floats, leans and stops in its own time | 2650 (56) | 0.78 | all-terrain | 30 % | open/lsd/locked | 3.4 |
| C 63 Edition 507 | A big unblown V8 in a small coupe: howls to seven thousand, squats on its back wheels and leans on them, its tail quick to move on the throttle | 1765 (54) | 0.5 | summer | rear | open/open/lsd | 2.3 |
| C 63 S Coupe | Twin turbos and wide hips: a wall of shove from low down, huge grip, a differential that thinks; quicker than it feels, calmer than the old one | 1830 (55) | 0.49 | summer | rear | open/open/lsd | 2.2 |
| Mustang Boss 302 | A high-revving V8, a manual box and a live back axle: raw and loud, grips hard on a smooth road, hops and steps aside on a rough one | 1647 (55) | 0.51 | summer | rear | open/open/lsd | 2.6 |
| Q5 45 TFSI | Tidy and sure-footed: snap gear changes, all four pulling it out of a bend, its heavy nose running wide first | 1835 (55) | 0.66 | highway | 60 % | open/lsd/open | 2.7 |
| Captiva | A light seven-seater on a small turbo and a belt: drones up to speed, soft, leans, pushes its nose wide | 1590 (58) | 0.67 | highway | front | open/open/open | 2.9 |
| X5 xDrive40i | A big six's smooth shove and rear-led four-wheel drive: flat, quick to turn for its weight, stops short | 2240 (50) | 0.7 | sport | 38 % | open/lsd/open | 2.3 |
| Avalon Hybrid | Long, quiet and unhurried: the motor fills in from rest, the nose leads, nothing sudden ever happens | 1676 (60) | 0.55 | comfort | front | open/open/open | 2.7 |
| Bronco 2-door | Short, tall and on big knobbly tyres: darts and pitches, its turbo six shoves, long to stop on tarmac | 2200 (54) | 0.79 | all-terrain | 35 % | open/lsd/lsd | 3.1 |
| IS F | A small saloon with a big V8, on springs hard enough to feel every joint in the road: flat and quick to turn, howls past 6,000, its electronics quick to tidy the tail | 1714 (54) | 0.52 | summer | rear | open/open/lsd | 2.9 |
| Continental Supersports | Two and a quarter tonnes flung by twelve cylinders through all four wheels: vast, planted, relentless | 2240 (57) | 0.5 | summer | 40 % | open/lsd/open | 2.6 |
| K5 Blazer | A seventies truck on leaf springs and two solid axles: slow, vague, bouncing, leaning, and long to stop | 2070 (55) | 0.8 | all-terrain | 50 % | open/open/open | 3.4 |

## On the test track

`tests/helpers/roadtest.ts` drives each one headless, on the same physics as the game, and
`tests/carphysics.test.ts` holds them to it. Each cell is before → **now** (the real car's, as published; `*`:
no published test found, estimated from the car's tyres, weight and siblings). "Before" was measured without a
rollout and going round a circle; "now" is as the magazines do it (the clock starts a foot off the line; SAE
J266 for the skidpad and the understeer), so the old 0–60 figures would read about 0.2 to 0.3 s shorter measured the same way.
A car added after that change has no "before": its cells hold the one figure, as it tests now.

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
| Polo 1.6 | **10.6** (10.9*) | 11.3 | **17.9 @ 124** (18 @ 124*) | **179** (187) | **41.3** (41*) | **0.80/0.80** (0.8*) | **10.7** (10.6) |
| Camry Hybrid | **7.8** (7.9) | 8.3 | **16.0 @ 142** (16 @ 146) | **180** (180) | **43.7** (43.2) | **0.84/0.84** (0.84) | **11.5** (11.4) |
| LS 500h | **5.9** (5.6) | 6.2 | **14.4 @ 162** (14.3 @ 159) | **250** (250) | **43.2** (42.5) | **0.82/0.82** (0.83*) | **11.5** (11.4) |
| Canyon AT4X | **6.8** (6.9) | 7.2 | **15.3 @ 142** (15.4 @ 142*) | **160** (160) | **46.9** (46.5*) | **0.72/0.72** (0.72*) | **13.0** (12.9) |
| S 63 Coupe | **2.9** (3) | 3.0 | **11.1 @ 200** (11.2 @ 203) | **250** (250) | **35.9** (36*) | **0.92/0.92** (0.92*) | **12.0** (11.9) |
| Range Rover Sport SVR | **4.2** (4.4) | 4.5 | **12.8 @ 175** (12.9 @ 175) | **260** (260) | **36.4** (36.5*) | **0.86/0.86** (0.88*) | **12.4** (12.3) |
| 330i xDrive | **5.0** (5.3) | 5.4 | **13.8 @ 160** (13.9 @ 161) | **250** (250) | **37.9** (37.9*) | **0.91/0.91** (0.91*) | **12.1** (12) |
| John Cooper Works | **5.4** (5.6) | 5.7 | **13.9 @ 165** (14.2 @ 161) | **242** (246) | **37.4** (37.7*) | **0.91/0.91** (0.9*) | **10.9** (10.8) |
| Charger R/T | **5.6** (5.5*) | 5.9 | **14.1 @ 163** (14 @ 163*) | **235** (235*) | **39.6** (39.2*) | **0.82/0.82** (0.83*) | **11.6** (11.5) |
| Land Cruiser 300 twin turbo | **5.9** (6.1) | 6.2 | **14.5 @ 158** (14.5 @ 154) | **210** (210) | **44.4** (43.8*) | **0.70/0.70** (0.7*) | **11.9** (11.8) |
| ES 300h | **7.7** (8.1) | 8.2 | **16.1 @ 141** (16.2 @ 143) | **180** (180) | **41.7** (41.3) | **0.81/0.81** (0.81) | **11.9** (11.8) |
| CT5 350T | **6.4** (6.85) | 6.8 | **15.0 @ 152** (15.15 @ 150) | **235** (240*) | **38.9** (38.8*) | **0.86/0.86** (0.88*) | **11.8** (11.7) |
| Traverse RS | **6.7** (6.75) | 7.1 | **15.2 @ 149** (15.1 @ 151) | **210** (210*) | **42.0** (41.5*) | **0.80/0.80** (0.82*) | **12.0** (11.9) |
| Mustang GT Roush (1996) | **4.8** (5.1) | 5.1 | **13.3 @ 172** (13.7 @ 166) | **250** (250*) | **39.9** (39.5*) | **0.87/0.87** (0.88*) | **11.7** (11.7) |
| M4 Competition | **3.6** (3.5) | 3.8 | **11.8 @ 197** (11.6 @ 197) | **250** (250) | **34.6** (34.6) | **1.03/1.03** (1.05) | **12.2** (12.2) |
| Panamera Turbo | **3.1** (3) | 3.3 | **11.5 @ 194** (11.3 @ 196) | **306** (306) | **36.6** (36.8) | **0.94/0.94** (0.94) | **12.0** (11.9) |
| S 65 Coupé | **3.8** (4) | 3.9 | **11.9 @ 195** (12.2 @ 195) | **250** (250) | **35.0** (34.7) | **0.91/0.91** (0.92) | **12.0** (11.9) |
| Cayenne (2011) | **7.4** (7.3*) | 7.8 | **15.6 @ 149** (15.6 @ 144*) | **223** (230) | **37.5** (37.5*) | **0.83/0.83** (0.85*) | **11.9** (11.9) |
| NX 350h | **7.2** (7.4) | 7.7 | **15.7 @ 144** (15.8 @ 143*) | **200** (200) | **43.6** (43.2) | **0.78/0.78** (0.79) | **11.7** (11.6) |
| Hummer EV SUV | **3.6** (3.6) | 3.8 | **12.1 @ 180** (11.9 @ 180) | **180** (180) | **48.5** (48*) | **0.75/0.75** (0.76) | **11.2** (10.8) |
| Sierra 1500 AT4X | **5.9** (5.8) | 6.2 | **14.5 @ 155** (14.4 @ 154*) | **180** (180) | **44.7** (44.5*) | **0.71/0.71** (0.71*) | **14.4** (14.3) |
| Malibu | **7.7** (7.8) | 8.2 | **16.1 @ 138** (16.4 @ 137) | **206** (210) | **39.7** (39.5) | **0.86/0.86** (0.86) | **11.5** (11.4*) |
| SVT Raptor (2010) | **8.6** (8.5) | 9.2 | **16.6 @ 136** (16.5 @ 140) | **161** (161) | **49.8** (49*) | **0.69/0.69** (0.69*) | **13.6** (13.6) |
| C 63 Edition 507 | **4.0** (4) | 4.1 | **12.2 @ 192** (12.3 @ 190*) | **280** (280) | **37.1** (37*) | **0.92/0.92** (0.93*) | **11.9** (11.8) |
| C 63 S Coupe | **3.9** (3.8) | 4.1 | **12.1 @ 193** (12 @ 195) | **290** (290) | **35.5** (35.5*) | **0.97/0.97** (0.98*) | **11.4** (11.3) |
| Mustang Boss 302 | **4.2** (4.4) | 4.6 | **12.6 @ 184** (12.85 @ 182) | **249** (249) | **35.8** (35.3) | **0.93/0.93** (0.94) | **11.3** (11.2*) |
| Q5 45 TFSI | **5.6** (5.6) | 5.9 | **14.3 @ 153** (14.2 @ 157) | **234** (237) | **41.7** (41.5*) | **0.83/0.83** (0.85*) | **11.9** (11.8) |
| Captiva | **9.7** (9.9*) | 10.3 | **17.4 @ 127** (17.4 @ 131*) | **178** (180) | **42.9** (42.5*) | **0.76/0.76** (0.78*) | **11.5** (11.4) |
| X5 xDrive40i | **4.6** (4.5) | 4.9 | **13.4 @ 164** (13.15 @ 167) | **250** (250) | **41.1** (40.8) | **0.86/0.86** (0.89) | **12.7** (12.6) |
| Avalon Hybrid | **7.8** (7.8) | 8.2 | **16.1 @ 142** (16 @ 146) | **180** (180) | **43.1** (42.5*) | **0.84/0.84** (0.84*) | **11.9** (11.8) |
| Bronco 2-door | **6.3** (6.3) | 6.6 | **14.9 @ 149** (15 @ 146) | **161** (161) | **47.7** (47.1*) | **0.68/0.68** (0.7*) | **11.0** (10.9) |
| IS F | **4.4** (4.4) | 4.6 | **12.8 @ 183** (12.8 @ 182) | **270** (270) | **36.4** (36.6) | **0.90/0.90** (0.91) | **10.3** (10.2) |
| Continental Supersports | **3.6** (3.8) | 3.8 | **12.1 @ 186** (12.2 @ 185) | **314** (329) | **36.0** (35.6) | **0.92/0.92** (0.92*) | **11.4** (11.3) |
| K5 Blazer | **13.1** (13*) | 14.1 | **19.2 @ 115** (19.2 @ 115*) | **148** (150*) | **55.1** (54*) | **0.62/0.62** (0.63*) | **11.6** (11.5) |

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
| Polo 1.6 | 3.2 | 4.4 | 2.6 | 1.2 | 2.5 / 94 % | 5 | 0.2 | never / 43 |
| Camry Hybrid | 2.7 | 4.0 | 2.1 | 0.9 | 1.7 / 91 % | 6 | 0.1 | never / 46 |
| LS 500h | 2.5 | 3.8 | 2.4 | 1.2 | 1.3 / 92 % | 6 | 0.4 | never / 44 |
| Canyon AT4X | 4.3 | 5.7 | 2.2 | 1.5 | 1.1 / 75 % | 6 | 0.0 | 4.0 / 102 |
| S 63 Coupe | 1.9 | 3.2 | 2.0 | 1.4 | 2.5 / 95 % | 6 | 0.5 | 4.9 / 117 |
| Range Rover Sport SVR | 2.5 | 3.8 | 3.0 | 1.8 | 1.4 / 80 % | 5 | 0.1 | 4.3 / 109 |
| 330i xDrive | 2.1 | 3.4 | 1.7 | 1.2 | 1.8 / 88 % | 5 | 0.1 | 5.4 / 93 |
| John Cooper Works | 2.5 | 2.5 | 1.5 | 0.7 | 3.0 / 89 % | 6 | 0.2 | 14.4 / 68 |
| Charger R/T | 2.5 | 4.0 | 2.0 | 0.9 | 2.0 / 89 % | 5 | 0.3 | 11.0 / 75 |
| Land Cruiser 300 twin turbo | 3.1 | 4.6 | 3.2 | 1.8 | 1.3 / 79 % | 4 | 0.0 | 5.4 / 101 |
| ES 300h | 3.4 | 4.8 | 2.8 | 1.3 | 1.9 / 91 % | 6 | 0.1 | 21.3 / 53 |
| CT5 350T | 2.3 | 3.6 | 1.9 | 0.8 | 1.6 / 91 % | 5 | 0.2 | 13.0 / 72 |
| Traverse RS | 3.7 | 4.9 | 2.7 | 1.5 | 1.3 / 82 % | 6 | 0.0 | 5.3 / 94 |
| Mustang GT Roush (1996) | 2.2 | 3.3 | 1.9 | 1.0 | 3.7 / 95 % | 23 | 0.8 | 24.5 / 50 |
| M4 Competition | 1.5 | 2.3 | 1.4 | 0.9 | 2.7 / 96 % | 5 | 0.8 | 12.6 / 68 |
| Panamera Turbo | 1.8 | 2.6 | 1.5 | 1.2 | 2.6 / 93 % | 6 | 0.3 | 5.6 / 113 |
| S 65 Coupé | 2.2 | 2.0 | 2.8 | 1.5 | 1.9 / 87 % | 6 | 0.2 | 16.8 / 57 |
| Cayenne (2011) | 2.6 | 3.9 | 2.5 | 1.0 | 1.5 / 80 % | 6 | 0.0 | 5.6 / 83 |
| NX 350h | 3.4 | 4.1 | 2.5 | 1.3 | 1.7 / 93 % | 5 | 0.0 | 7.6 / 89 |
| Hummer EV SUV | 3.2 | 4.6 | 2.0 | 1.6 | 1.1 / 54 % | 2 | 1.2 | 3.2 / 136 |
| Sierra 1500 AT4X | 4.5 | 5.6 | 1.7 | 1.1 | 1.1 / 75 % | 6 | 0.0 | 3.6 / 113 |
| Malibu | 3.3 | 4.4 | 2.6 | 1.1 | 1.9 / 90 % | 6 | 0.1 | 11.5 / 77 |
| SVT Raptor (2010) | 4.3 | 6.4 | 2.7 | 1.6 | 1.1 / 61 % | 5 | 0.0 | 4.7 / 91 |
| C 63 Edition 507 | 1.8 | 3.0 | 1.8 | 1.0 | 2.1 / 94 % | 10 | 0.8 | 15.5 / 60 |
| C 63 S Coupe | 1.7 | 2.3 | 1.4 | 0.8 | 2.4 / 96 % | 6 | 0.5 | 15.1 / 63 |
| Mustang Boss 302 | 2.0 | 2.7 | 1.7 | 1.0 | 2.3 / 93 % | 5 | 0.5 | 15.1 / 59 |
| Q5 45 TFSI | 2.9 | 4.2 | 2.5 | 1.6 | 2.0 / 87 % | 5 | 0.0 | 5.5 / 97 |
| Captiva | 3.3 | 5.2 | 3.0 | 1.2 | 1.4 / 88 % | 5 | 0.1 | 15.3 / 66 |
| X5 xDrive40i | 2.6 | 4.4 | 2.9 | 1.9 | 1.2 / 82 % | 5 | 0.3 | 5.7 / 99 |
| Avalon Hybrid | 3.0 | 4.4 | 2.4 | 1.1 | 2.2 / 91 % | 6 | 0.0 | 22.1 / 52 |
| Bronco 2-door | 4.3 | 6.5 | 4.9 | 2.8 | 1.0 / 76 % | 4 | 0.1 | 3.8 / 107 |
| IS F | 2.1 | 2.2 | 1.1 | 0.6 | 2.8 / 93 % | 6 | 0.2 | 20.3 / 53 |
| Continental Supersports | 2.3 | 3.2 | 2.6 | 1.9 | 2.1 / 92 % | 6 | 0.1 | 5.0 / 106 |
| K5 Blazer | 5.2 | 4.8 | 2.1 | 1.1 | 1.2 / 81 % | 3 | 0.0 | 6.7 / 77 |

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

## What the driver feels

- **A slide can be caught.** The front wheels turn into a slide of themselves, as castor makes a real car's do
  (`intoSlide` in `logic.ts`), and what's steered is on top of that. The steering's limit with speed, set for ordinary bends,
  had left nowhere near the lock a slide takes: thrown sideways at 60 km/h, a car went on round however it was steered.
- **A fast bend is taken in one go.** The nose's swing about the way it's going is damped (`SETTLE` in `Vehicle.ts`), fading
  out while the driven wheels spin. Turned in hard at 100 km/h, cars had bitten, slackened and bitten again; some ploughed on.
- **The view.** It goes some of the way round to where a slide is taking the car, and nods a hair as a gear goes in. In
  the driver's seat the head's thrown a couple of centimetres: out of a bend, forward under the brakes, back as it pulls.
- **The controller.** The road's grain at speed, loose ground, tyres letting go, ABS, gears and kerbs come through the
  motors (`padFeel.ts`), all far weaker than a crash; "Vibration" in the settings turns it off. The stick steers more
  finely about its middle.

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
- **Polo 1.6:** Volkswagen's published figures for the 1.6 MPI (77 kW, 153 Nm, six-speed automatic: 0–100 km/h 11.5 s, 187 km/h, 10.6 m turning circle, 1,140 kg); the quarter mile, braking and skidpad are estimates from road tests of the same body
- **Camry Hybrid:** Car and Driver's road test of the Camry Hybrid XLE (0–60 mph 7.9 s, quarter mile 16.0 s at 91 mph, 70–0 mph 180 ft, 0.84 g); Toyota's own weights, ratios and 11.4 m turning circle
- **LS 500h:** Car and Driver's road test (0–60 mph 5.6 s, quarter mile 14.3 s at 99 mph, 70–0 mph 177 ft); Lexus's published figures (264 kW together, 250 km/h, 11.4 m turning circle); the skidpad is an estimate
- **Canyon AT4X:** GMC's published figures for the AT4X (231 kW, 583 Nm, eight-speed, 33-inch mud-terrain tyres, front and rear locking differentials); Consumer Reports' 0–60 mph of 6.9 s; the quarter mile, braking and skidpad are estimates on those tyres
- **S 63 Coupe:** Mercedes-AMG's published figures (450 kW, 900 Nm, nine-speed, 4MATIC+, 0–100 km/h 3.5 s, limited to 250 km/h); Car and Driver's test of the S 63 (0–60 mph 3.0 s, quarter mile 11.2 s at 126 mph, 4,784 lb as weighed); braking and skidpad are estimates
- **Range Rover Sport SVR:** Land Rover's published figures for the Sport SVR (405 kW, 680 Nm, eight-speed, 0–100 km/h 4.7 s, 260 km/h, 2,335 kg); road tests of it (0–60 mph about 4.4 s, quarter mile about 12.9 s); braking and skidpad are estimates. The tuner's body kit and wheels are taken to change nothing but its look
- **330i xDrive:** BMW's published figures for the 330i xDrive (190 kW, 400 Nm, eight-speed, 0–100 km/h 5.6 s, limited to 250 km/h); road tests of the 330i xDrive (0–60 mph 5.2–5.5 s, quarter mile 13.9 s at 100 mph); braking and skidpad are estimates
- **John Cooper Works:** Mini's published figures for the John Cooper Works hatch (170 kW, 320 Nm, 0–100 km/h 6.1 s with the automatic, 246 km/h, 1,295 kg, 10.8 m turning circle); road tests (0–60 mph about 5.6 s, quarter mile about 14.2 s); braking and skidpad are estimates
- **Charger R/T:** Dodge's published figures for the 2012 Charger R/T (5.7-litre V8, 276 kW, 536 Nm, five-speed automatic, 2.65 final drive); road tests of it (0–60 mph about 5.5 s, quarter mile about 14.0 s at 101 mph); braking and skidpad are estimates
- **Land Cruiser 300 twin turbo:** Toyota's Gulf-market specification sheet for the 3.5 twin-turbo VXR (305 kW, 650 Nm, ten speeds, 5.9 m turning radius); Car and Driver's test of its Lexus twin, the LX 600 (6.1 s, 14.5 s at 95.9 mph); braking and skidpad estimated from the LC 300's.
- **ES 300h:** Car and Driver (2019: 8.3 s; 2023: 7.9 s, 16.2 s at 89 mph, 3,780 lb); MotorTrend (2022: 7.3 s, 15.7 s at 90.2 mph); the skidpad Car and Driver's 2019 test (0.81 g); Lexus's specifications (turning circle, top speed).
- **CT5 350T:** Car and Driver (6.6 s, 15.0 s at 94.0 mph, 3,660 lb); MotorTrend (7.1 s, 15.3 s at 91.9 mph); Cadillac's specifications (ten-speed ratios, turning circle). No braking or skidpad figure found: estimated.
- **Traverse RS:** Car and Driver (2023 AWD: 6.8 s, 15.1 s at 94 mph, 4,643 lb); MotorTrend (2019: 6.7 s, 15.1 s at 93.6 mph); Chevrolet's specifications (nine-speed ratios, turning circle). No braking or skidpad figure found: estimated.
- **Mustang GT Roush (1996):** MotorTrend's test of the supercharged Stage 3 (5.1 s, 13.7 s at 103.4 mph); Car and Driver's 1996 GT and Cobra tests for the standard car's weight and gearing; the T-45 gearbox's published ratios. Braking, skidpad and top speed estimated.
- **M4 Competition:** Edmunds (3.7 s, 3.5 with a rollout; 11.6 s at 122.7 mph; 60–0 106 ft; 1.06 g); BMW's specifications (eight-speed ratios, final drive, turning circle, limited top speed).
- **Panamera Turbo:** Car and Driver (3.0 s, 11.3 s at 122 mph, 70–0 153 ft, 0.94 g, 4,398 lb); MotorTrend (3.0 s, 11.4 s at 121.2 mph); Porsche's specifications (eight-speed PDK ratios, top speed, turning circle).
- **S 65 Coupé:** Car and Driver (4.1 s, 12.2 s at 122 mph, 4,851 lb); MotorTrend (4.0 s, 12.3 s at 117.8 mph, 60–0 106 ft, 0.92 g); Mercedes-AMG's specifications (seven-speed ratios, limited top speed).
- **Cayenne (2011):** Porsche's 2011 specification sheet for the V6 with the eight-speed Tiptronic S (0–60 mph 7.4 s, 143 mph, 4,475 lb, ratios, turning circle). No instrumented test of the V6 found: quarter mile, braking and skidpad estimated.
- **NX 350h:** Lexus UK's technical specification (0–62 mph 7.7 s with four-wheel drive, 124 mph, kerb weight 1,790–1,870 kg, 4,660 mm long on a 2,690 mm wheelbase, Cd 0.34, 2.35 turns, a 5.8 m turning radius, 235/50 R20); Car and Driver's test (7.6 s, 0.79 g, 180 ft from 70 mph), Autocar's (7.1 s). Its quarter mile is worked out from those.
- **Hummer EV SUV:** Car and Driver's test (11.9 s @ 112 mph, 0.76 g, a 126.7 in wheelbase), MotorTrend's (3.4 s, 11.8 s @ 112.1 mph, 8,660 lb), Cars.com's (3.76 s, 12.12 s @ 111.9 mph); GMC's 830 hp and 3.5 s. Its stopping distance is worked out from its weight and tyres.
- **Sierra 1500 AT4X:** GMC's figures for the 6.2 V8 and ten-speed (420 hp, 460 lb-ft); Motor Matchup's test (5.7 s, 13.99 s @ 96 mph, 5,538 lb), Car and Driver's of a like Sierra (5.4 s). Its quarter-mile speed, stopping distance and skidpad are worked out from the ZR2 it shares everything with.
- **Malibu:** Car and Driver's tests of the 1.5 turbo (7.8 s; 16.4 s @ 85 mph, 171 ft from 70 mph, 0.86 g, 3,135 lb), Edmunds' (113 ft from 60 mph); Chevrolet's dimensions. Its belt drive has no steps: seven are put across its real range. The turning circle is worked out.
- **F-150 SVT Raptor (2010):** Ford's figures for the 5.4 V8 it was launched with (310 hp, 365 lb-ft, the six-speed's ratios, 4.10 axles); Cars.com's test (8.8 s, 5,800 lb), MotorWeek's (8.6 s, 16.5 s @ 87 mph), Jalopnik's (8.2 s). The model's wing says 6.2 L, the later engine: no full test of that one was found, so the 5.4's figures are used. Its stopping distance and skidpad are worked out from the later Raptor's on the same tyres.
- **C 63 Edition 507:** Mercedes-AMG's figures (507 PS, 610 Nm, 0–100 km/h 4.2 s, 280 km/h limited, the seven-speed's ratios); Car magazine's kerb weight (1,730 kg). Its quarter mile, stopping distance and skidpad are worked out from tests of the ordinary C 63 coupe.
- **C 63 S Coupe:** Mercedes-AMG's figures (510 PS, 700 Nm, 0–100 km/h 3.9 s, 290 km/h, the nine-speed's ratios, electronic locking differential); Car and Driver's test of the 2017 coupe (3.8 s, 12.0 s @ 121 mph). Its stopping distance and skidpad are worked out from that test's car on the same tyres.
- **Mustang Boss 302:** Ford's figures (444 hp, 380 lb-ft, 7,500 rpm, the six-speed's ratios, a 3.73 Torsen axle); Car and Driver's test (4.3 s, 12.8 s @ 113 mph), Edmunds' (4.5 s, 12.9 s @ 112.8 mph, 108 ft from 60 mph, 0.94 g, 3,630 lb). Its turning circle is worked out from the GT's.
- **Q5 45 TFSI:** Car and Driver's 2021 test (0–60 5.5 s, 14.2 s at 97 mph, 4,185 lb), AudiWorld (5.97 s, 14.3 s at 99 mph); power, torque, wheelbase and turning circle auto motor und sport's data sheet; gear ratios from the S tronic's published specifications; braking and skidpad estimated from its class.
- **Captiva:** DriveArabia's GCC figures for the 1.5 turbo with the CVT (149 hp, 255 Nm, front-driven, 180 km/h) and the maker's Middle East page for its sizes; nobody has timed one carefully, so its sprint, quarter mile, stop and cornering are worked out from its power and weight
- **X5 xDrive40i:** Car and Driver's 2025 xDrive40i test as 0-60specs lists it (4.4 s, 13.1 s @ 104 mph) and MotorTrend's (4.6 s, 13.2 s @ 104.2 mph, 5,000 lb); BMW's own figures (280 kW, 540 Nm, 0–100 km/h in 5.4 s, 250 km/h, the ZF eight-speed's ratios); its stop and skidpad a road test of the same body's six-cylinder (2019: 170 ft from 70 mph, 0.89 g)
- **Avalon Hybrid:** Car and Driver's 2019 Avalon Hybrid XSE test (7.8 s, 16.0 s @ 91 mph, 3,640 lb); Edmunds' figures for the Limited (3,695 lb, a 38.7 ft turning circle); Toyota's figures for the 2.5 hybrid (160 kW together, the e-CVT, limited to 180 km/h); its stop and skidpad estimated from its class and tyres
- **Bronco 2-door:** Car and Driver's 2021 Bronco First Edition two-door test (2.7 V6, ten-speed: 6.3 s, 15.0 s @ 91 mph, 4,928 lb on 35-inch tyres), Edmunds' (6.7 s) and MotorTrend's (7.7 s for a heavier four-door); Ford's figures (330 hp, 415 lb-ft, the 10R60's ratios, 4.7 axles, limited to 100 mph); its stop and skidpad estimated for a short truck on 35-inch mud tyres
- **IS F:** Edmunds' test (4.7 s, 12.9 s @ 110.3 mph, 60–0 mph in 112 ft, 0.90 g, 3,780 lb), Motor Trend's (4.3 s, 12.7 s @ 113.4 mph, 108 ft, 0.95 g), Road & Track's (4.4 s, 12.8 s @ 113.3 mph) and Car and Driver's as 0-60specs lists it (4.2 s, 12.7 s @ 114 mph); Lexus's figures for the 5.0 V8 (311 kW, 505 Nm, eight speeds, limited to 270 km/h)
- **Continental Supersports:** MotorWeek's Continental Supersports test (3.9 s, 12.3 s @ 115 mph, 60–0 mph in 109 ft, 4,939 lb); Bentley's figures (463 kW, 800 Nm, 0–60 mph in 3.7 s, 329 km/h, the six-speed's ratios, 40:60 drive); its skidpad estimated from its class and tyres
- **K5 Blazer:** Chevrolet's figures for the 1978 K5 with the 5.7 V8 (about 165 hp, the three-speed automatic, a 3.07 axle, part-time four-wheel drive); no careful test of one with this engine was found (Popular Science timed a weaker 1973 one at 22.5 s), so its sprint, quarter mile, top speed, stop, cornering and turning circle are worked out from its power, weight and tyres
- **Centre-of-mass heights:** from NHTSA's rollover ratings (its published risk formula turned round to give the static stability factor, half the track over the height) for the RAV4, Escalade, QX80, Cybertruck, F-150, Gladiator, Ram 1500, Silverado and Charger. The two Land Cruisers, the LX, the G-Class and the Maybach aren't rated: theirs are estimated from their height, track and siblings.

Where a car was tested more than once, its target is about the middle of them. Brake distances from 60 or 70 mph
are carried to 100 km/h at the same deceleration. Tyre load curves, damper rates, roll shares and the electronics'
limits aren't published for any of them: they're set so the car does what its road test did.

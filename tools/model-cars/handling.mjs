// How each real vehicle drives: what's particular to it, for the game's physics
// (src/engine/vehicle/specs.ts makes the driving spec from it; docs/car-physics.md has every
// figure's source, and what the game then measures against the real one). A model the table hasn't got
// is driven on its category's typical numbers (TYPICAL_HANDLING).
//
//   says       its character in one line: what the numbers are there to make felt
//   front      share of the weight on the front wheels, with its driver
//   cg         the centre of mass over the ground, m (NHTSA's static stability factor: half the track / cg)
//   circle     turning circle, kerb to kerb, m
//   turns      the steering wheel's turns, lock to lock
//   rear       degrees the back wheels steer at most (against the front ones at town speeds, with them at speed)
//   slack      degrees of road-wheel angle lost round straight ahead (a solid front axle's vagueness)
//   tyre       "summer" | "sport" (an SUV's performance tyre) | "comfort" | "highway" (all-season) | "at" (all-terrain)
//   tyreR      the real tyre's radius, m (its model's may be a little out: the gearing's put right for it)
//   pad        the most it holds on a skidpad, g;  stop   100–0 km/h, m
//   under      understeer gradient, deg/g;  spare   how much more grip the back has than the front at the limit
//              (large: it only ever runs wide; near nothing: the tail joins in)
//   cd, area   drag coefficient, frontal area (m²)
//   split      the engine's share to the front axle (0 rear drive, 1 front drive)
//   centre, frontDiff, rearDiff   how the differentials share it: "open" | "lsd" | "locked"
//   springs    front and back: [ride frequency Hz, droop m, bump m, unsprung kg a corner]; roll deg/g;
//              damp × its kind's damping; anti × its kind's anti-dive and anti-squat; leaf/coil/air by `springs`
//   shift      seconds a gear change takes;  stall   the torque converter's multiplication at a standstill
//   lag        seconds the engine takes to answer the pedal (turbos; none for a motor)
//   launch     the share of its push its electronics let through off the line (all of it by 45 km/h; 1 if not given)
//   slip       how much wheelspin its traction control lets by (1: the game's usual)
//   esc        degrees the tail may step out before it's caught
//   nm         the game's torque, × the real engine's (what's lost between it and the road)
//   real       the other published figures: to60 (0–60 mph, s, with the magazines' one-foot rollout), quarter
//              [s, km/h], top (km/h); `est`: which figures (these, or pad, stop, circle) nobody has published for
//              it: worked out from its nearest relatives

/** by the model's name in specs.mjs's KNOWN */
export const HANDLING = {
  "Land Cruiser 250": {
    says: "Upright and easy-going: leans, dives on its brakes, never hurried",
    front: 0.54, cg: 0.74, circle: 12.2, turns: 3.24, tyre: "highway", tyreR: 0.414, pad: 0.7, stop: 43.5, under: 3.6, spare: 0.09, cd: 0.36, area: 3.05,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.13, 0.11, 0.1, 62], rear: [1.28, 0.13, 0.12, 92], roll: 6.4, damp: 0.92, anti: 0.6 },
    shift: 0.3, stall: 1.8, lag: 0.12, launch: 0.55, slip: 0.9, esc: 7, nm: 0.8,
    real: { to60: 7.9, quarter: [16.2, 138], top: 175, est: [] },
  },
  "Land Cruiser 300 VX.R": {
    says: "Heavy, calm and sure: strong mid-range shove, leans then holds",
    front: 0.54, cg: 0.74, circle: 11.8, turns: 3.0, tyre: "highway", tyreR: 0.4, pad: 0.73, stop: 42, under: 3.1, spare: 0.08, cd: 0.36, area: 3.15,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.12, 0.1, 0.09, 65], rear: [1.26, 0.13, 0.12, 92], roll: 5.3, damp: 1, anti: 0.9 },
    shift: 0.24, stall: 1.9, lag: 0.28, launch: 0.36, slip: 1, esc: 8, nm: 0.9,
    real: { to60: 6.5, quarter: [14.9, 151], top: 210, est: ["quarter", "stop", "pad"] },
  },
  "RAV4 Hybrid": {
    says: "Light and front-led: pulled round by its nose, modest, quick to turn in, runs wide early",
    front: 0.58, cg: 0.645, circle: 11.0, turns: 2.76, tyre: "highway", tyreR: 0.364, pad: 0.8, stop: 42.8, under: 3.0, spare: 0.13, cd: 0.32, area: 2.65,
    split: 0.8, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.3, 0.085, 0.08, 42], rear: [1.44, 0.09, 0.09, 42], roll: 4.6, damp: 1, anti: 1 },
    shift: 0.12, stall: 1.3, lag: 0.12, slip: 0.8, esc: 6, nm: 0.84,
    real: { to60: 7.8, quarter: [16.0, 141], top: 180, est: ["quarter", "pad"] },
  },
  Escalade: {
    says: "A big V8 lounge: surges and glides, long to stop, unwilling to hurry round bends",
    front: 0.51, cg: 0.754, circle: 12.1, turns: 3.2, tyre: "highway", tyreR: 0.417, pad: 0.71, stop: 44.5, under: 3.4, spare: 0.1, cd: 0.36, area: 3.35,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.08, 0.095, 0.095, 62], rear: [1.2, 0.1, 0.1, 62], roll: 4.9, damp: 0.95, anti: 0.9 },
    shift: 0.18, stall: 1.9, lag: 0.06, launch: 0.6, slip: 1, esc: 7, nm: 0.85,
    real: { to60: 6.0, quarter: [14.6, 155], top: 200, est: ["stop"] },
  },
  "G 63": {
    says: "Tall and brutal: leaps off the line nose up, its weight thrown side to side, stops hard",
    front: 0.53, cg: 0.79, circle: 13.6, turns: 2.7, tyre: "sport", tyreR: 0.395, pad: 0.81, stop: 37.6, under: 2.6, spare: 0.06, cd: 0.44, area: 3.2,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.36, 0.1, 0.085, 70], rear: [1.52, 0.14, 0.085, 98], roll: 5.4, damp: 1.05, anti: 0.6 },
    shift: 0.1, stall: 2, lag: 0.14, launch: 0.88, slip: 1.3, esc: 9, nm: 0.92,
    real: { to60: 4.1, quarter: [12.4, 174], top: 220, est: [] },
  },
  LX700h: {
    says: "Soft on its height-controlled springs, a motor's quiet push under the turbos, wallows if pressed",
    front: 0.51, cg: 0.755, circle: 12.0, turns: 3.2, tyre: "highway", tyreR: 0.412, pad: 0.73, stop: 43, under: 3.4, spare: 0.09, cd: 0.36, area: 3.15,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.04, 0.105, 0.1, 68], rear: [1.15, 0.125, 0.115, 95], roll: 5.8, damp: 0.95, anti: 0.8 },
    shift: 0.24, stall: 1.8, lag: 0.05, launch: 0.66, slip: 0.9, esc: 7, nm: 0.86,
    real: { to60: 5.8, quarter: [14.3, 155], top: 210, est: ["stop", "pad"] },
  },
  QX80: {
    says: "Flat for its size on hydraulic body control: a big V8's rising push, a hard bite on the brakes",
    front: 0.51, cg: 0.745, circle: 12.6, turns: 3.5, tyre: "highway", tyreR: 0.417, pad: 0.74, stop: 39.5, under: 2.9, spare: 0.07, cd: 0.37, area: 3.35,
    split: 0.25, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.16, 0.1, 0.1, 65], rear: [1.3, 0.1, 0.1, 66], roll: 4.2, damp: 1.05, anti: 0.7 },
    shift: 0.3, stall: 2, lag: 0.05, launch: 0.8, slip: 1, esc: 8, nm: 0.86,
    real: { to60: 6.1, quarter: [14.9, 153], top: 210, est: ["pad"] },
  },
  Cybertruck: {
    says: "Instant and silent: all its shove at once, three tonnes held flat, quick steer-by-wire with the back wheels helping",
    front: 0.49, cg: 0.645, circle: 13.3, turns: 0.94, rear: 6, tyre: "highway", pad: 0.75, stop: 44.9, under: 2.2, spare: 0.05, cd: 0.34, area: 3.2,
    split: 0.45, centre: "open", frontDiff: "locked", rearDiff: "locked",
    springs: { front: [1.24, 0.11, 0.12, 75], rear: [1.38, 0.11, 0.13, 80], roll: 4.2, damp: 1.1, anti: 1.1 },
    shift: 0, stall: 1, lag: 0.02, slip: 0.9, esc: 6, nm: 1,
    real: { to60: 4.0, quarter: [12.4, 179], top: 180, est: [] },
  },
  "F-150 XLT": {
    says: "An honest old truck: slow in its steering, light and skittish behind when empty, one wheel spinning in the wet",
    front: 0.57, cg: 0.746, circle: 13.3, turns: 3.7, slack: 0.4, tyre: "highway", tyreR: 0.401, pad: 0.71, stop: 45.5, under: 4.2, spare: 0.07, cd: 0.4, area: 3.4,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.24, 0.09, 0.085, 58], rear: [1.5, 0.09, 0.12, 105], roll: 5.8, damp: 0.9, anti: 0.9 },
    shift: 0.42, stall: 2.1, lag: 0.05, launch: 0.88, slip: 1.2, esc: 11, nm: 0.86,
    real: { to60: 8.8, quarter: [16.7, 134], top: 170, est: ["quarter", "stop", "pad"] },
  },
  Gladiator: {
    says: "Two solid axles and a long frame: vague and slow to answer, wanders at speed, unbothered off the road",
    front: 0.53, cg: 0.75, circle: 13.6, turns: 3.24, slack: 0.9, tyre: "at", tyreR: 0.409, pad: 0.73, stop: 45.1, under: 4.6, spare: 0.08, cd: 0.57, area: 3.1,
    split: 0.35, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.12, 0.13, 0.11, 100], rear: [1.25, 0.14, 0.13, 102], roll: 6.4, damp: 0.88, anti: 0.7 }, solidFront: true,
    shift: 0.32, stall: 1.9, lag: 0.05, launch: 0.8, slip: 1.2, esc: 9, nm: 0.9,
    real: { to60: 8.1, quarter: [16.1, 137], top: 170, est: [] },
  },
  "1500 TRX": {
    says: "Supercharged and firm: nose up, all four clawing, a long-legged truck that flies and lands square",
    front: 0.57, cg: 0.79, circle: 14.7, turns: 3.1, tyre: "at", tyreR: 0.44, pad: 0.71, stop: 42.2, under: 4, spare: 0.05, cd: 0.5, area: 3.75,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "locked",
    springs: { front: [1.14, 0.165, 0.165, 78], rear: [1.27, 0.165, 0.165, 112], roll: 5.7, damp: 1.15, anti: 0.45, bypass: 1.8 },
    shift: 0.12, stall: 2, lag: 0.04, slip: 1.8, esc: 13, nm: 0.93,
    real: { to60: 3.9, quarter: [12.5, 174], top: 190, est: ["pad"] },
  },
  "F-150 Raptor": {
    says: "Soft and long-legged on knobbly tyres: floats over anything, squirms and takes its time to stop on tarmac",
    front: 0.57, cg: 0.775, circle: 14.5, turns: 3.3, slack: 0.3, tyre: "at", tyreR: 0.436, pad: 0.68, stop: 50, under: 4.4, spare: 0.07, cd: 0.52, area: 3.7,
    split: 0.35, centre: "lsd", frontDiff: "lsd", rearDiff: "locked",
    springs: { front: [1.06, 0.165, 0.165, 72], rear: [1.2, 0.17, 0.18, 112], roll: 6.5, damp: 0.95, anti: 0.4, bypass: 2.2 },
    shift: 0.17, stall: 1.9, lag: 0.24, launch: 0.85, slip: 1.6, esc: 13, nm: 0.93,
    real: { to60: 5.3, quarter: [14.0, 157], top: 172, est: ["circle"] },
  },
  "F-150 Raptor R": {
    says: "The Raptor's legs with 720 horses: rears up and goes, coils soaking up dunes and kerbs, steers late",
    front: 0.585, cg: 0.8, circle: 15.2, turns: 3.3, slack: 0.3, tyre: "at", tyreR: 0.47, pad: 0.69, stop: 44.8, under: 4.6, spare: 0.05, cd: 0.52, area: 3.8,
    split: 0.38, centre: "lsd", frontDiff: "lsd", rearDiff: "locked",
    springs: { front: [1.05, 0.165, 0.165, 80], rear: [1.17, 0.175, 0.18, 115], roll: 6.2, damp: 1, anti: 0.35, bypass: 2.4 },
    shift: 0.12, stall: 2, lag: 0.04, slip: 1.9, esc: 14, nm: 0.93,
    real: { to60: 3.7, quarter: [12.1, 180], top: 180, est: ["pad"] },
  },
  "Silverado 1500 Trail Boss": {
    says: "Lifted and nose-heavy: ploughs on in a hard bend, a busy leaf-sprung back, an easy V8 lope",
    front: 0.59, cg: 0.785, circle: 14.1, turns: 3.4, slack: 0.2, tyre: "at", tyreR: 0.407, pad: 0.73, stop: 42.8, under: 4.8, spare: 0.12, cd: 0.42, area: 3.5,
    split: 0.35, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.22, 0.095, 0.09, 65], rear: [1.5, 0.1, 0.12, 105], roll: 5.9, damp: 1, anti: 0.8 },
    shift: 0.28, stall: 1.9, lag: 0.05, launch: 0.62, slip: 1.2, esc: 9, nm: 0.88,
    real: { to60: 6.7, quarter: [15.1, 147], top: 170, est: ["quarter", "pad"] },
  },
  "Charger SRT Hellcat": {
    says: "Rear drive and 707 horses: lights its back tyres off the line, and steps its tail out on the throttle",
    front: 0.56, cg: 0.55, circle: 11.9, turns: 2.6, tyre: "summer", tyreR: 0.364, pad: 0.94, stop: 36, under: 2, spare: 0.02, cd: 0.39, area: 2.4,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.58, 0.07, 0.065, 48], rear: [1.74, 0.075, 0.075, 50], roll: 2.9, damp: 1, anti: 1 },
    shift: 0.08, stall: 2, lag: 0.03, slip: 2.7, esc: 20, nm: 0.92,
    real: { to60: 3.6, quarter: [11.6, 203], top: 320, est: [] },
  },
  "S 580": {
    says: "Floats on air and settles once: hushed, long, planted, turning tighter than it looks",
    front: 0.52, cg: 0.585, circle: 12.4, turns: 2.4, rear: 4.5, tyre: "comfort", tyreR: 0.356, pad: 0.86, stop: 41, under: 2.6, spare: 0.07, cd: 0.25, area: 2.5,
    split: 0.33, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.02, 0.09, 0.085, 48], rear: [1.12, 0.09, 0.09, 50], roll: 4.7, damp: 0.82, anti: 1.3 },
    shift: 0.22, stall: 1.9, lag: 0.12, launch: 0.62, slip: 0.7, esc: 6, nm: 0.93,
    real: { to60: 4.3, quarter: [12.7, 179], top: 250, est: [] },
  },
  "Express 2500": {
    says: "A tall steel box: slow, noisy, leaning; empty, its tail goes light and hops",
    front: 0.555, cg: 0.8, circle: 14.9, turns: 3.6, slack: 0.5, tyre: "highway", tyreR: 0.387, pad: 0.65, stop: 48.5, under: 4, spare: 0.06, cd: 0.42, area: 3.75,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.22, 0.08, 0.08, 62], rear: [1.5, 0.075, 0.13, 110], roll: 7, damp: 0.8, anti: 0.9 },
    shift: 0.5, stall: 2.2, lag: 0.06, slip: 1.1, esc: 10, nm: 0.93,
    real: { to60: 9.2, quarter: [17.0, 131], top: 160, est: ["quarter", "stop", "pad"] },
  },
  "Polo 1.6": {
    says: "Small, light and honest: an eager little engine worked hard through a slow automatic, nose-led and tidy",
    front: 0.62, cg: 0.53, circle: 10.6, turns: 2.9, tyre: "comfort", tyreR: 0.302, pad: 0.8, stop: 41, under: 3.3, spare: 0.12, cd: 0.31, area: 2.04,
    split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.36, 0.08, 0.07, 36], rear: [1.52, 0.085, 0.08, 34], roll: 4.3, damp: 0.95, anti: 1 },
    shift: 0.36, stall: 1.9, lag: 0.05, slip: 0.8, esc: 6, nm: 0.9,
    real: { to60: 10.9, quarter: [18.0, 124], top: 187, est: ["to60", "quarter", "stop", "pad"] },
  },
  "Camry Hybrid": {
    says: "Quiet and unhurried: a motor's shove off the line, then a long even pull; soft, safe, front-led",
    front: 0.585, cg: 0.55, circle: 11.4, turns: 2.7, tyre: "comfort", tyreR: 0.334, pad: 0.84, stop: 43.2, under: 2.75, spare: 0.11, cd: 0.28, area: 2.28,
    split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.29, 0.085, 0.08, 44], rear: [1.44, 0.09, 0.085, 44], roll: 3.95, damp: 0.95, anti: 1 },
    shift: 0.1, stall: 1.2, lag: 0.1, slip: 0.8, esc: 6, nm: 0.86,
    real: { to60: 7.9, quarter: [16.0, 146], top: 180, est: [] },
  },
  "LS 500h": {
    says: "A long, hushed limousine on air: glides away on its motor, a distant V6 when pressed, never in a hurry to turn",
    front: 0.52, cg: 0.56, circle: 11.4, turns: 2.6, tyre: "comfort", tyreR: 0.364, pad: 0.83, stop: 42.5, under: 2.5, spare: 0.08, cd: 0.28, area: 2.45,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.05, 0.09, 0.085, 50], rear: [1.16, 0.09, 0.09, 52], roll: 3.8, damp: 0.85, anti: 1.2 },
    shift: 0.2, stall: 2.1, lag: 0.04, slip: 1.4, esc: 6, nm: 0.94,
    real: { to60: 5.6, quarter: [14.3, 159], top: 250, est: ["pad"] },
  },
  "Canyon AT4X": {
    says: "A narrow truck on tall mud tyres: a big turbo four that wakes late, spool-valve dampers taking rocks and kerbs square",
    front: 0.57, cg: 0.76, circle: 12.9, turns: 3.2, slack: 0.2, tyre: "at", tyreR: 0.415, pad: 0.72, stop: 46.5, under: 4.3, spare: 0.08, cd: 0.46, area: 3.1,
    split: 0.35, centre: "lsd", frontDiff: "open", rearDiff: "locked",
    springs: { front: [1.2, 0.12, 0.11, 66], rear: [1.42, 0.13, 0.13, 100], roll: 5.6, damp: 1.1, anti: 0.6 },
    shift: 0.2, stall: 1.9, lag: 0.3, launch: 0.7, slip: 1.3, esc: 10, nm: 0.82,
    real: { to60: 6.9, quarter: [15.4, 142], top: 160, est: ["quarter", "stop", "pad"] },
  },
  "S 63 Coupe": {
    says: "Two tonnes flung like one: all four wheels and 612 horses off the line, flat on air, the tail helping out of a bend",
    front: 0.55, cg: 0.5, circle: 11.9, turns: 2.3, tyre: "summer", tyreR: 0.356, pad: 0.92, stop: 36, under: 2.0, spare: 0.04, cd: 0.29, area: 2.2,
    split: 0.35, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.35, 0.075, 0.07, 52], rear: [1.5, 0.08, 0.075, 54], roll: 3.2, damp: 1, anti: 1.2 },
    shift: 0.1, stall: 2, lag: 0.12, launch: 0.95, slip: 1.4, esc: 10, nm: 0.93,
    real: { to60: 3.0, quarter: [11.2, 203], top: 250, est: ["stop", "pad"] },
  },
  "Range Rover Sport SVR": {
    says: "A supercharged bellow in a tall body held flat by its active bars: quick, loud, heavier than it pretends",
    front: 0.52, cg: 0.7, circle: 12.3, turns: 2.7, tyre: "sport", tyreR: 0.39, pad: 0.88, stop: 36.5, under: 2.6, spare: 0.06, cd: 0.37, area: 2.9,
    split: 0.5, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.3, 0.1, 0.085, 62], rear: [1.45, 0.11, 0.09, 64], roll: 3.8, damp: 1.05, anti: 0.9 },
    shift: 0.12, stall: 2, lag: 0.03, launch: 0.8, slip: 1.4, esc: 10, nm: 0.86,
    real: { to60: 4.4, quarter: [12.9, 175], top: 260, est: ["stop", "pad"] },
  },
  "330i xDrive": {
    says: "Taut and exact: light on its feet, four wheels sharing a strong turbo four, the back doing a little more of the work",
    front: 0.515, cg: 0.52, circle: 12, turns: 2.3, tyre: "summer", tyreR: 0.33, pad: 0.91, stop: 37.9, under: 2.2, spare: 0.06, cd: 0.26, area: 2.2,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.45, 0.075, 0.07, 44], rear: [1.6, 0.08, 0.075, 46], roll: 3.4, damp: 1.05, anti: 1 },
    shift: 0.12, stall: 1.9, lag: 0.15, launch: 0.9, slip: 1, esc: 8, nm: 0.93,
    real: { to60: 5.3, quarter: [13.9, 161], top: 250, est: ["stop", "pad"] },
  },
  "John Cooper Works": {
    says: "A terrier: short, stiff and darting, tugging at its front wheels under boost, turning on a coin",
    front: 0.63, cg: 0.5, circle: 10.8, turns: 2.5, tyre: "summer", tyreR: 0.311, pad: 0.9, stop: 37.7, under: 2.6, spare: 0.08, cd: 0.34, area: 2.07,
    split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.75, 0.065, 0.06, 38], rear: [1.95, 0.07, 0.065, 36], roll: 3.2, damp: 1.1, anti: 1 },
    shift: 0.2, stall: 1.8, lag: 0.15, launch: 0.9, slip: 1.2, esc: 10, nm: 0.98,
    real: { to60: 5.6, quarter: [14.2, 161], top: 246, est: ["stop", "pad"] },
  },
  "Charger R/T": {
    says: "A big, easy V8 saloon: rumbles off, one back wheel scrabbling, rolls and settles, a slow old gearbox",
    front: 0.535, cg: 0.56, circle: 11.5, turns: 2.6, tyre: "highway", tyreR: 0.358, pad: 0.83, stop: 39.2, under: 2.6, spare: 0.05, cd: 0.31, area: 2.38,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.3, 0.085, 0.075, 48], rear: [1.42, 0.09, 0.085, 50], roll: 4, damp: 0.95, anti: 1 },
    shift: 0.3, stall: 2.1, lag: 0.04, slip: 1.3, esc: 9, nm: 0.9,
    real: { to60: 5.5, quarter: [14.0, 163], top: 235, est: ["to60", "quarter", "stop", "pad", "top"] },
  },
  "Land Cruiser 300 VXR Twin Turbo": {
    says: "The big frame on its adaptive dampers: flatter and firmer than it looks, the turbos' shove from low down, a long way to stop",
    front: 0.53, cg: 0.74, circle: 11.8, turns: 3.1, tyre: "highway", tyreR: 0.4, pad: 0.7, stop: 43.8, under: 2.9, spare: 0.1, cd: 0.36, area: 3.15,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.17, 0.1, 0.09, 65], rear: [1.32, 0.13, 0.12, 92], roll: 4.4, damp: 1.12, anti: 1.15 },
    shift: 0.2, stall: 1.9, lag: 0.24, launch: 0.5, slip: 1, esc: 8, nm: 0.9,
    real: { to60: 6.1, quarter: [14.5, 154], top: 210, est: ["stop", "pad"] },
  },
  "ES 300h": {
    says: "Hushed and soft-footed: a motor's nudge away from rest, then an unhurried hum; its nose runs wide long before anything else happens",
    front: 0.6, cg: 0.56, circle: 11.8, turns: 2.6, tyre: "comfort", tyreR: 0.334, pad: 0.81, stop: 41.3, under: 3.45, spare: 0.14, cd: 0.26, area: 2.3,
    split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.16, 0.085, 0.08, 42], rear: [1.29, 0.09, 0.085, 40], roll: 4.75, damp: 0.9, anti: 1 },
    shift: 0.1, stall: 1.3, lag: 0.1, slip: 0.8, esc: 6, nm: 0.85,
    real: { to60: 8.1, quarter: [16.2, 143], top: 180, est: [] },
  },
  "CT5 350T": {
    says: "Rear drive and a light nose: turns in cleanly and sits flat, a small turbo four working ten gears to keep up with its chassis",
    front: 0.52, cg: 0.55, circle: 11.7, turns: 2.5, tyre: "highway", tyreR: 0.339, pad: 0.88, stop: 38.8, under: 2.4, spare: 0.06, cd: 0.31, area: 2.3,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.36, 0.08, 0.075, 44], rear: [1.5, 0.085, 0.08, 46], roll: 3.6, damp: 1.05, anti: 1 },
    shift: 0.16, stall: 1.9, lag: 0.2, launch: 0.75, slip: 1, esc: 8, nm: 0.9,
    real: { to60: 6.85, quarter: [15.15, 150], top: 240, est: ["stop", "pad", "top"] },
  },
  "Traverse RS": {
    says: "A long family wagon pulled by its nose: an eager V6 that likes its revs, easy and a little soft, pushing wide when hurried",
    front: 0.57, cg: 0.685, circle: 11.9, turns: 3.0, tyre: "highway", tyreR: 0.394, pad: 0.82, stop: 41.5, under: 3.8, spare: 0.12, cd: 0.33, area: 2.95,
    split: 0.65, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.2, 0.09, 0.085, 50], rear: [1.34, 0.095, 0.09, 52], roll: 4.8, damp: 1, anti: 1 },
    shift: 0.3, stall: 1.9, lag: 0.06, launch: 0.8, slip: 0.9, esc: 6, nm: 0.88,
    real: { to60: 6.75, quarter: [15.1, 151], top: 210, est: ["stop", "pad", "top"] },
  },
  "Mustang GT Roush (1996)": {
    says: "A live axle, a loud V8 and no electronics: squats and goes, its tail wagging whenever the pedal's ahead of the tyres",
    front: 0.57, cg: 0.52, circle: 11.7, turns: 2.4, slack: 0.1, tyre: "summer", tyreR: 0.326, pad: 0.88, stop: 39.5, under: 2.2, spare: 0.02, cd: 0.36, area: 2.0,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.55, 0.075, 0.065, 42], rear: [1.7, 0.08, 0.075, 62], roll: 3.3, damp: 1, anti: 0.9 },
    shift: 0.3, stall: 1.4, lag: 0.04, slip: 2, esc: 13, nm: 0.92,
    real: { to60: 5.1, quarter: [13.7, 166], top: 250, est: ["stop", "pad", "top"] },
  },
  "M4 Competition": {
    says: "Rear drive with a hard edge: bites into a bend and holds a g, its tail kept on a short lead",
    front: 0.53, cg: 0.5, circle: 12.2, turns: 2.2, tyre: "summer", tyreR: 0.339, pad: 1.05, stop: 34.6, under: 1.6, spare: 0.02, cd: 0.34, area: 2.25,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.8, 0.065, 0.055, 46], rear: [1.95, 0.07, 0.065, 48], roll: 2.3, damp: 1.1, anti: 0.3 },
    shift: 0.07, stall: 1.9, lag: 0.08, slip: 2.2, esc: 14, nm: 0.95,
    real: { to60: 3.5, quarter: [11.6, 197], top: 250, est: [] },
  },
  "Panamera Turbo": {
    says: "Two tonnes that leave like a sports car: all four dig in, flat on its air springs, and it stops as hard as it goes",
    front: 0.53, cg: 0.53, circle: 11.9, turns: 2.5, tyre: "summer", tyreR: 0.364, pad: 0.94, stop: 36.8, under: 1.9, spare: 0.05, cd: 0.29, area: 2.38,
    split: 0.3, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.5, 0.07, 0.065, 50], rear: [1.65, 0.075, 0.07, 52], roll: 2.6, damp: 1.05, anti: 1.2 },
    shift: 0.06, stall: 1.7, lag: 0.12, slip: 1.3, esc: 10, nm: 0.93,
    real: { to60: 3.0, quarter: [11.3, 196], top: 306, est: [] },
  },
  "S 65 Coupé": {
    says: "A thousand newton metres on a short lead: wafts, then hurls itself at the horizon, and holds itself level through a bend",
    front: 0.54, cg: 0.55, circle: 11.9, turns: 2.3, tyre: "summer", tyreR: 0.354, pad: 0.92, stop: 34.7, under: 2.3, spare: 0.05, cd: 0.3, area: 2.35,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.15, 0.085, 0.08, 52], rear: [1.25, 0.085, 0.085, 54], roll: 2.0, damp: 0.9, anti: 1.4 },
    shift: 0.18, stall: 2, lag: 0.14, launch: 0.6, slip: 0.9, esc: 6, nm: 0.9,
    real: { to60: 4.0, quarter: [12.2, 195], top: 250, est: [] },
  },
  "Cayenne (2011)": {
    says: "An SUV that steers like a car: firm, level and keen into a bend, its V6 working hard for its pace",
    front: 0.55, cg: 0.68, circle: 11.9, turns: 2.65, tyre: "sport", tyreR: 0.369, pad: 0.85, stop: 37.5, under: 2.7, spare: 0.08, cd: 0.36, area: 2.8,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.3, 0.09, 0.085, 55], rear: [1.45, 0.1, 0.09, 58], roll: 3.8, damp: 1.05, anti: 1 },
    shift: 0.3, stall: 1.8, lag: 0.06, launch: 0.5, slip: 1, esc: 8, nm: 0.88,
    real: { to60: 7.3, quarter: [15.6, 144], top: 230, est: ["to60", "quarter", "stop", "pad"] },
  },
  "NX 350h": {
    says: "Neat and tied down for a crossover: a motor's shove off the line, then a busy four working hard; turns in keenly, pushes wide when hurried",
    front: 0.57, cg: 0.635, circle: 11.6, turns: 2.35, tyre: "highway", tyreR: 0.372, pad: 0.79, stop: 43.2, under: 3.5, spare: 0.12, cd: 0.34, area: 2.6,
    split: 0.75, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.34, 0.08, 0.075, 44], rear: [1.48, 0.085, 0.085, 44], roll: 4.1, damp: 1.05, anti: 1 },
    shift: 0.12, stall: 1.3, lag: 0.1, slip: 0.8, esc: 6, nm: 0.87,
    real: { to60: 7.4, quarter: [15.8, 143], top: 200, est: ["quarter"] },
  },
  "Hummer EV SUV": {
    says: "Four tonnes thrown down the road by three motors: squats and goes, turns like a far smaller car on its steering back wheels, takes a long way to stop",
    front: 0.49, cg: 0.7, circle: 10.8, turns: 2.9, rear: 10, tyre: "at", tyreR: 0.442, pad: 0.76, stop: 48, under: 3.4, spare: 0.06, cd: 0.5, area: 3.7,
    split: 0.37, centre: "open", frontDiff: "open", rearDiff: "locked",
    springs: { front: [1.2, 0.15, 0.15, 95], rear: [1.32, 0.15, 0.16, 100], roll: 4.6, damp: 1.1, anti: 1.1 },
    shift: 0, stall: 1, lag: 0.02, slip: 0.9, esc: 6, nm: 1,
    real: { to60: 3.6, quarter: [11.9, 180], top: 180, est: ["stop"] },
  },
  "Sierra 1500 AT4X": {
    says: "A V8 truck in hiking boots: racing dampers hold it level over rough ground, lockers at both ends; soft-edged and slow to turn on its mud tyres",
    front: 0.58, cg: 0.78, circle: 14.3, turns: 3.3, slack: 0.2, tyre: "at", tyreR: 0.421, pad: 0.71, stop: 44.5, under: 4.5, spare: 0.1, cd: 0.43, area: 3.55,
    split: 0.35, centre: "lsd", frontDiff: "lsd", rearDiff: "locked",
    springs: { front: [1.2, 0.115, 0.11, 66], rear: [1.44, 0.115, 0.13, 106], roll: 5.5, damp: 1.12, anti: 0.8 },
    shift: 0.2, stall: 1.9, lag: 0.05, launch: 0.62, slip: 1.3, esc: 10, nm: 0.88,
    real: { to60: 5.8, quarter: [14.4, 154], top: 180, est: ["quarter", "stop", "pad"] },
  },
  Malibu: {
    says: "Light for a big family saloon: a small turbo on a belt that never shifts, soft, quiet and safe; its nose runs wide long before anything else happens",
    front: 0.61, cg: 0.56, circle: 11.4, turns: 2.7, tyre: "highway", tyreR: 0.34, pad: 0.86, stop: 39.5, under: 3.5, spare: 0.13, cd: 0.29, area: 2.25,
    split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.24, 0.085, 0.08, 40], rear: [1.38, 0.09, 0.09, 38], roll: 4.3, damp: 0.95, anti: 1 },
    shift: 0.1, stall: 1.6, lag: 0.14, slip: 0.8, esc: 6, nm: 0.88,
    real: { to60: 7.8, quarter: [16.4, 137], top: 210, est: ["circle"] },
  },
  "F-150 SVT Raptor": {
    says: "The first of the desert trucks: wide, tall, on long soft legs and knobbly tyres, an old V8 working hard to move it; floats, leans and stops in its own time",
    front: 0.565, cg: 0.78, circle: 13.6, turns: 3.4, slack: 0.4, tyre: "at", tyreR: 0.436, pad: 0.69, stop: 49, under: 4.3, spare: 0.07, cd: 0.5, area: 3.7,
    split: 0.3, centre: "lsd", frontDiff: "open", rearDiff: "locked",
    springs: { front: [1.1, 0.14, 0.145, 70], rear: [1.25, 0.15, 0.155, 110], roll: 6.3, damp: 0.95, anti: 0.45, bypass: 2 },
    shift: 0.4, stall: 2, lag: 0.05, launch: 0.6, slip: 1.5, esc: 12, nm: 0.9,
    real: { to60: 8.5, quarter: [16.5, 140], top: 161, est: ["stop", "pad"] },
  },
  "C 63 Edition 507": {
    says: "A big unblown V8 in a small coupe: howls to seven thousand, squats on its back wheels and leans on them, its tail quick to move on the throttle",
    front: 0.54, cg: 0.5, circle: 11.8, turns: 2.3, tyre: "summer", tyreR: 0.318, pad: 0.93, stop: 37, under: 1.9, spare: 0.03, cd: 0.34, area: 2.17,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.6, 0.07, 0.065, 46], rear: [1.74, 0.075, 0.07, 48], roll: 3.0, damp: 1, anti: 0.6 },
    shift: 0.1, stall: 1, lag: 0.03, slip: 1.9, esc: 15, nm: 0.92,
    real: { to60: 4.0, quarter: [12.3, 190], top: 280, est: ["quarter", "stop", "pad"] },
  },
  "C 63 S Coupe": {
    says: "Twin turbos and wide hips: a wall of shove from low down, huge grip, a differential that thinks; quicker than it feels, calmer than the old one",
    front: 0.545, cg: 0.49, circle: 11.3, turns: 2.2, tyre: "summer", tyreR: 0.34, pad: 0.98, stop: 35.5, under: 1.7, spare: 0.04, cd: 0.35, area: 2.2,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.7, 0.064, 0.058, 48], rear: [1.88, 0.068, 0.062, 50], roll: 2.3, damp: 1.1, anti: 0.5 },
    shift: 0.08, stall: 1.5, lag: 0.05, slip: 2.2, esc: 9, nm: 0.94,
    real: { to60: 3.8, quarter: [12, 195], top: 290, est: ["stop", "pad"] },
  },
  "Mustang Boss 302": {
    says: "A high-revving V8, a manual box and a live back axle: raw and loud, grips hard on a smooth road, hops and steps aside on a rough one",
    front: 0.55, cg: 0.51, circle: 11.2, turns: 2.6, tyre: "summer", tyreR: 0.341, pad: 0.94, stop: 35.3, under: 2.1, spare: 0.02, cd: 0.36, area: 2.2,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.7, 0.07, 0.065, 44], rear: [1.85, 0.075, 0.075, 62], roll: 2.8, damp: 1.05, anti: 0.5 },
    shift: 0.4, stall: 1, lag: 0.03, launch: 0.8, slip: 1.7, esc: 12, nm: 0.92,
    real: { to60: 4.4, quarter: [12.85, 182], top: 249, est: ["circle"] },
  },
  "Q5 45 TFSI": {
    says: "Tidy and sure-footed: snap gear changes, all four pulling it out of a bend, its heavy nose running wide first",
    front: 0.55, cg: 0.66, circle: 11.8, turns: 2.7, tyre: "highway", tyreR: 0.371, pad: 0.85, stop: 41.5, under: 3.0, spare: 0.1, cd: 0.3, area: 2.65,
    split: 0.6, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.32, 0.085, 0.08, 46], rear: [1.48, 0.09, 0.085, 46], roll: 4.2, damp: 1, anti: 1 },
    shift: 0.1, stall: 1.2, lag: 0.2, slip: 0.8, esc: 6, nm: 0.9,
    real: { to60: 5.6, quarter: [14.2, 157], top: 237, est: ["stop", "pad"] },
  },
  Captiva: {
    says: "A light seven-seater on a small turbo and a belt: drones up to speed, soft, leans, pushes its nose wide",
    front: 0.58, cg: 0.67, circle: 11.4, turns: 2.9, tyre: "highway", tyreR: 0.347, pad: 0.78, stop: 42.5, under: 3.3, spare: 0.13, cd: 0.36, area: 2.6,
    split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.24, 0.085, 0.08, 40], rear: [1.4, 0.09, 0.09, 38], roll: 5.1, damp: 0.95, anti: 1 },
    shift: 0.12, stall: 1.5, lag: 0.28, slip: 0.8, esc: 6, nm: 0.85,
    real: { to60: 9.9, quarter: [17.4, 131], top: 180, est: ["to60", "quarter", "stop", "pad"] },
  },
  "X5 xDrive40i": {
    says: "A big six's smooth shove and rear-led four-wheel drive: flat, quick to turn for its weight, stops short",
    front: 0.5, cg: 0.7, circle: 12.6, turns: 2.3, tyre: "sport", tyreR: 0.378, pad: 0.89, stop: 40.8, under: 2.7, spare: 0.07, cd: 0.33, area: 2.9,
    split: 0.38, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.2, 0.09, 0.085, 56], rear: [1.34, 0.1, 0.09, 58], roll: 4.3, damp: 1, anti: 1 },
    shift: 0.12, stall: 1.9, lag: 0.1, slip: 1, esc: 7, nm: 0.92,
    real: { to60: 4.5, quarter: [13.15, 167], top: 250, est: [] },
  },
  "Avalon Hybrid": {
    says: "Long, quiet and unhurried: the motor fills in from rest, the nose leads, nothing sudden ever happens",
    front: 0.6, cg: 0.55, circle: 11.8, turns: 2.7, tyre: "comfort", tyreR: 0.334, pad: 0.84, stop: 42.5, under: 3.1, spare: 0.13, cd: 0.27, area: 2.3,
    split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.22, 0.08, 0.075, 40], rear: [1.36, 0.085, 0.08, 38], roll: 4.35, damp: 0.95, anti: 1 },
    shift: 0.12, stall: 1.3, lag: 0.1, slip: 0.8, esc: 6, nm: 0.84,
    real: { to60: 7.8, quarter: [16.0, 146], top: 180, est: ["stop", "pad"] },
  },
  "Bronco 2-door": {
    says: "Short, tall and on big knobbly tyres: darts and pitches, its turbo six shoves, long to stop on tarmac",
    front: 0.54, cg: 0.79, circle: 10.9, turns: 3.1, slack: 0.2, tyre: "at", tyreR: 0.445, pad: 0.7, stop: 47.1, under: 4.2, spare: 0.07, cd: 0.53, area: 3.0,
    split: 0.35, centre: "lsd", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.16, 0.13, 0.11, 66], rear: [1.3, 0.14, 0.13, 104], roll: 6.1, damp: 0.95, anti: 0.7 },
    shift: 0.2, stall: 1.8, lag: 0.3, launch: 0.6, slip: 1.3, esc: 9, nm: 0.88,
    real: { to60: 6.3, quarter: [15.0, 146], top: 161, est: ["stop", "pad"] },
  },
  "IS F": {
    says: "A small saloon with a big V8, on springs hard enough to feel every joint in the road: flat and quick to turn, howls past 6,000, its electronics quick to tidy the tail",
    front: 0.54, cg: 0.52, circle: 10.2, turns: 2.9, tyre: "summer", tyreR: 0.331, pad: 0.91, stop: 36.6, under: 2.2, spare: 0.04, cd: 0.3, area: 2.2,
    split: 0, centre: "open", frontDiff: "open", rearDiff: "lsd",
    springs: { front: [1.84, 0.06, 0.056, 45], rear: [1.98, 0.064, 0.06, 46], roll: 2.2, damp: 1.15, anti: 1.15 },
    shift: 0.1, stall: 1.8, lag: 0.03, slip: 1.2, esc: 9, nm: 0.93,
    real: { to60: 4.4, quarter: [12.8, 182], top: 270, est: [] },
  },
  "K5 Blazer": {
    says: "A seventies truck on leaf springs and two solid axles: slow, vague, bouncing, leaning, and long to stop",
    front: 0.55, cg: 0.8, circle: 11.5, turns: 3.4, slack: 1, tyre: "at", tyreR: 0.375, pad: 0.63, stop: 54, under: 4.8, spare: 0.07, cd: 0.6, area: 3.0,
    split: 0.5, centre: "open", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.5, 0.09, 0.08, 95], rear: [1.62, 0.1, 0.1, 100], roll: 7.2, damp: 0.8, anti: 0.8 }, solidFront: true,
    shift: 0.6, stall: 2.1, lag: 0.1, slip: 3, esc: 30, nm: 0.85,
    real: { to60: 13.0, quarter: [19.2, 115], top: 150, est: ["to60", "quarter", "top", "stop", "pad", "circle"] },
  },
  "Continental Supersports": {
    says: "Two and a quarter tonnes flung by twelve cylinders through all four wheels: vast, planted, relentless",
    front: 0.57, cg: 0.5, circle: 11.3, turns: 2.6, tyre: "summer", tyreR: 0.35, pad: 0.92, stop: 35.6, under: 2.4, spare: 0.07, cd: 0.32, area: 2.2,
    split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [1.3, 0.075, 0.07, 55], rear: [1.45, 0.08, 0.075, 55], roll: 3.2, damp: 1.05, anti: 0.9 },
    shift: 0.2, stall: 1.6, lag: 0.3, slip: 1, esc: 8, nm: 0.83,
    real: { to60: 3.8, quarter: [12.2, 185], top: 329, est: ["pad"] },
  },
};

/** each category's typical handling (a model the table hasn't got) */
const SUV = {
  front: 0.53, cg: 0.74, circle: 12.0, turns: 3.2, tyre: "highway", pad: 0.75, stop: 42, under: 3.2, spare: 0.09, cd: 0.36, area: 2.9,
  split: 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
  springs: { front: [1.15, 0.1, 0.09, 62], rear: [1.3, 0.11, 0.11, 80], roll: 5.4, damp: 1, anti: 1 },
  shift: 0.26, stall: 1.9, lag: 0.12, slip: 1, esc: 7, nm: 0.93,
};
const PICKUP = {
  ...SUV, front: 0.57, cg: 0.75, circle: 13.4, turns: 3.4, slack: 0.3, pad: 0.72, stop: 44, under: 4, spare: 0.08, cd: 0.41, area: 3.2, split: 0.35,
  springs: { front: [1.2, 0.1, 0.09, 60], rear: [1.45, 0.08, 0.12, 105], roll: 5.8, damp: 0.95, anti: 0.9 }, esc: 9,
};
const SALOON = {
  front: 0.59, cg: 0.55, circle: 11.2, turns: 2.7, tyre: "highway", pad: 0.84, stop: 39, under: 2.8, spare: 0.1, cd: 0.29, area: 2.25,
  split: 1, centre: "open", frontDiff: "open", rearDiff: "open",
  springs: { front: [1.3, 0.08, 0.075, 42], rear: [1.45, 0.085, 0.085, 42], roll: 4, damp: 1, anti: 1 },
  shift: 0.24, stall: 1.8, lag: 0.08, slip: 0.8, esc: 7, nm: 0.93,
};
export const TYPICAL_HANDLING = {
  suv: SUV,
  luxury_suv: { ...SUV, front: 0.52, cg: 0.75, circle: 12.4, pad: 0.76, stop: 41 },
  pickup: PICKUP,
  sedan: SALOON,
  taxi: { ...SALOON, pad: 0.8, stop: 41, under: 3.2 },
  hatchback: { ...SALOON, front: 0.62, cg: 0.54, circle: 10.6, area: 2.15, cd: 0.31 },
  coupe: {
    ...SALOON, front: 0.52, cg: 0.48, circle: 11.5, turns: 2.4, tyre: "summer", pad: 0.97, stop: 35, under: 1.8, spare: 0.03, split: 0, rearDiff: "lsd",
    springs: { front: [1.6, 0.07, 0.06, 44], rear: [1.75, 0.075, 0.07, 46], roll: 2.8, damp: 1, anti: 1 }, slip: 1.8, esc: 18, shift: 0.08, stall: 2,
  },
  van: {
    ...PICKUP, front: 0.55, cg: 0.8, pad: 0.67, stop: 47, cd: 0.4, area: 3.7, split: 0,
    springs: { front: [1.22, 0.08, 0.08, 60], rear: [1.5, 0.075, 0.13, 105], roll: 6.8, damp: 0.85, anti: 0.9 }, shift: 0.4,
  },
  bus: { ...PICKUP, front: 0.35, cg: 1.1, circle: 21, turns: 5, pad: 0.45, stop: 60, cd: 0.6, area: 7.5, split: 0, shift: 0.5 },
  truck: { ...PICKUP, front: 0.4, cg: 1.15, circle: 18, turns: 5, pad: 0.45, stop: 62, cd: 0.7, area: 8, split: 0, shift: 0.6 },
};

/** What of an entry the game needs (catalog.json's): not its words, its road tests, nor what's as it'd be if not said (an open differential). */
export function forGame({ says, real, ...h }) {
  for (const k of ["frontDiff", "rearDiff"]) if (h[k] === "open") delete h[k];
  return h;
}

/** A model's handling: its own, or its category's. By its rear/front drive where the table's a category's. */
export function handlingOf(model, category, drive) {
  const own = model && HANDLING[model];
  if (own) return own;
  const t = TYPICAL_HANDLING[category];
  if (!t) return undefined;
  const split = drive === "rwd" ? 0 : drive === "fwd" ? 1 : drive === "awd" && t.split === 1 ? 0.6 : t.split > 0 && t.split < 1 ? t.split : 0.4;
  return { ...t, split };
}

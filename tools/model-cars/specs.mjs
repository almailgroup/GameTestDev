// Real vehicles' numbers, by make and model (the makers' published figures, rounded; where a
// figure varies by market or trim, the GCC's or the trim the model shows), and each kind's typical
// ones for a model no one has looked up. And how the game's driving numbers come from them.
//
//   kw, nm     the engine's most power and torque (for a hybrid or an electric, the system's)
//   kg         kerb mass
//   length, wheelbase   m
//   gears      the gearbox's forward ratios (an automatic's), reverse, the final drive
//   to100      0–100 km/h, s;  top   km/h (as governed)
//   drive      "4wd" | "awd" | "rwd" | "fwd"
//   engine     the torque's shape over the revs: "turbo" (flat from low down), "v8" (a big
//              naturally aspirated one), "sc" (supercharged: strong everywhere), "petrol" (a plain
//              small one), "hybrid" (a turbo with a motor filling in low down), "electric", "diesel"
//   redline    rpm
//   springs    which suspension (src/engine/vehicle/specs.ts's presets): "suv" (wishbones in front, a
//              coil-sprung live axle behind), "suv_irs" (independent at both ends), "pickup" (a live
//              axle on leaves), "pickup_coil" (on coils), "saloon", "sports", "van", "air" (air springs), "heavy"

const AT10 = [4.696, 2.985, 2.146, 1.769, 1.52, 1.275, 1.0, 0.854, 0.689, 0.636];
const TOY10 = [4.923, 3.153, 2.349, 1.879, 1.462, 1.193, 1.0, 0.792, 0.64, 0.598];
const ZF8 = [4.71, 3.14, 2.11, 1.67, 1.29, 1.0, 0.84, 0.67];
const MB9 = [5.35, 3.24, 2.25, 1.64, 1.21, 1.0, 0.87, 0.72, 0.6];
const GM10 = [4.69, 2.99, 2.15, 1.77, 1.52, 1.28, 1.0, 0.85, 0.69, 0.64];

/** the vehicles known, matched by their page's name (and tags) */
export const KNOWN = [
  { match: /land.?cruiser.?300|lc.?300/, make: "Toyota", model: "Land Cruiser 300 VX.R", label: "full-size SUV", kw: 305, nm: 700, kg: 2630, length: 4.985, wheelbase: 2.85, gears: TOY10, reverse: 4.0, final: 3.31, to100: 6.7, top: 210, drive: "4wd", engine: "turbo", redline: 6000, springs: "suv", game: { nm: 650 } },
  { match: /land.?cruiser.?250|lc.?250|prado/, make: "Toyota", model: "Land Cruiser 250", label: "mid-size SUV", kw: 243, nm: 630, kg: 2470, length: 4.925, wheelbase: 2.85, gears: ZF8, reverse: 3.6, final: 3.31, to100: 7.6, top: 175, drive: "4wd", engine: "hybrid", redline: 6000, springs: "suv" },
  { match: /qx80|qx56/, make: "Infiniti", model: "QX80", label: "luxury full-size SUV", kw: 298, nm: 560, kg: 2700, length: 5.34, wheelbase: 3.075, gears: [4.887, 3.17, 2.027, 1.412, 1.0, 0.864, 0.775], reverse: 3.858, final: 3.357, to100: 6.7, top: 210, drive: "4wd", engine: "v8", redline: 6400, springs: "suv_irs", game: { nm: 550 } },
  { match: /lx.?700h|lx700/, make: "Lexus", model: "LX700h", label: "hybrid luxury SUV", kw: 341, nm: 790, kg: 2800, length: 5.1, wheelbase: 2.85, gears: TOY10, reverse: 4.0, final: 3.31, to100: 6.5, top: 210, drive: "4wd", engine: "hybrid", redline: 6000, springs: "suv", game: { nm: 680 } },
  { match: /cybertruck/, make: "Tesla", model: "Cybertruck", label: "electric pickup", kw: 447, nm: 900, kg: 3104, length: 5.683, wheelbase: 3.807, gears: [1.0], reverse: 1.0, final: 12, to100: 4.3, top: 180, drive: "awd", engine: "electric", redline: 15000, springs: "air" },
  { match: /gladiator/, make: "Jeep", model: "Gladiator", label: "mid-size pickup", kw: 213, nm: 353, kg: 2200, length: 5.539, wheelbase: 3.487, gears: ZF8, reverse: 3.295, final: 4.1, to100: 8.0, top: 170, drive: "4wd", engine: "petrol", redline: 6400, springs: "pickup_coil" },
  { match: /ram.?1500.?trx|\btrx\b/, make: "Ram", model: "1500 TRX", label: "performance pickup", kw: 523, nm: 881, kg: 2914, length: 5.916, wheelbase: 3.686, gears: ZF8, reverse: 3.53, final: 3.55, to100: 4.5, top: 190, drive: "4wd", engine: "sc", redline: 6200, springs: "pickup_coil" },
  { match: /g.?63|g-?class|g.?wagon/, make: "Mercedes-AMG", model: "G 63", label: "luxury off-roader", kw: 430, nm: 850, kg: 2640, length: 4.873, wheelbase: 2.89, gears: MB9, reverse: 4.8, final: 3.7, to100: 4.4, top: 220, drive: "4wd", engine: "turbo", redline: 6500, springs: "suv" },
  { match: /maybach|s-?class/, make: "Mercedes-Maybach", model: "S 580", label: "luxury saloon", kw: 370, nm: 700, kg: 2370, length: 5.469, wheelbase: 3.396, gears: MB9, reverse: 4.8, final: 2.82, to100: 4.8, top: 250, drive: "awd", engine: "turbo", redline: 6500, springs: "air_saloon" },
  { match: /express|savana/, make: "Chevrolet", model: "Express 2500", label: "cargo van", kw: 213, nm: 441, kg: 2450, length: 5.69, wheelbase: 3.43, gears: [3.06, 1.63, 1.0, 0.7], reverse: 2.29, final: 3.73, to100: 10.5, top: 160, drive: "rwd", engine: "v8", redline: 5600, springs: "van" },
  { match: /f-?150.?raptor.?r\b|raptor.?r\b/, make: "Ford", model: "F-150 Raptor R", label: "performance pickup", kw: 537, nm: 868, kg: 2722, length: 5.89, wheelbase: 3.68, gears: AT10, reverse: 4.866, final: 4.1, to100: 3.9, top: 180, drive: "4wd", engine: "sc", redline: 6500, springs: "pickup_coil" },
  { match: /f-?150.?raptor|raptor/, make: "Ford", model: "F-150 Raptor", label: "off-road pickup", kw: 335, nm: 691, kg: 2600, length: 5.89, wheelbase: 3.71, gears: AT10, reverse: 4.866, final: 4.1, to100: 5.6, top: 172, drive: "4wd", engine: "turbo", redline: 6000, springs: "pickup" },
  { match: /rav.?4/, make: "Toyota", model: "RAV4 Hybrid", label: "compact SUV", kw: 163, nm: 330, kg: 1700, length: 4.6, wheelbase: 2.69, gears: [2.8, 1.8, 1.25, 0.95, 0.72], reverse: 2.8, final: 3.9, to100: 7.8, top: 180, drive: "awd", engine: "hybrid", redline: 6000, springs: "saloon" },
  { match: /escalade/, make: "Cadillac", model: "Escalade", label: "luxury full-size SUV", kw: 313, nm: 624, kg: 2650, length: 5.382, wheelbase: 3.071, gears: GM10, reverse: 4.87, final: 3.23, to100: 5.9, top: 200, drive: "4wd", engine: "v8", redline: 6000, springs: "suv_irs" },
  { match: /silverado|sierra/, make: "Chevrolet", model: "Silverado 1500 Trail Boss", label: "full-size pickup", kw: 265, nm: 519, kg: 2300, length: 5.885, wheelbase: 3.745, gears: ZF8, reverse: 3.82, final: 3.23, to100: 7.0, top: 170, drive: "4wd", engine: "v8", redline: 6000, springs: "pickup" },
  { match: /hellcat|charger/, make: "Dodge", model: "Charger SRT Hellcat", label: "muscle saloon", kw: 527, nm: 881, kg: 2075, length: 5.1, wheelbase: 3.05, gears: ZF8, reverse: 3.3, final: 2.62, to100: 3.7, top: 320, drive: "rwd", engine: "sc", redline: 6200, springs: "sports" },
  { match: /f-?150/, make: "Ford", model: "F-150 XLT", label: "full-size pickup", kw: 231, nm: 496, kg: 2300, length: 5.89, wheelbase: 3.67, gears: [4.17, 2.34, 1.52, 1.14, 0.86, 0.69], reverse: 3.4, final: 3.55, to100: 8.5, top: 170, drive: "rwd", engine: "v8", redline: 5600, springs: "pickup" },
  // (common in Kuwait: here for when one is added)
  { match: /patrol/, make: "Nissan", model: "Patrol", label: "full-size SUV", kw: 298, nm: 560, kg: 2750, length: 5.315, wheelbase: 3.075, gears: [4.887, 3.17, 2.027, 1.412, 1.0, 0.864, 0.775], reverse: 3.858, final: 3.357, to100: 6.6, top: 210, drive: "4wd", engine: "v8", redline: 6400, springs: "suv_irs" },
  { match: /tahoe|yukon|suburban/, make: "Chevrolet", model: "Tahoe", label: "full-size SUV", kw: 265, nm: 519, kg: 2550, length: 5.352, wheelbase: 3.071, gears: GM10, reverse: 4.87, final: 3.23, to100: 7.2, top: 180, drive: "4wd", engine: "v8", redline: 6000, springs: "suv_irs" },
  { match: /hilux/, make: "Toyota", model: "Hilux", label: "pickup", kw: 150, nm: 500, kg: 2100, length: 5.325, wheelbase: 3.085, gears: [3.6, 2.09, 1.49, 1.0, 0.69, 0.58], reverse: 3.73, final: 3.58, to100: 10.0, top: 175, drive: "4wd", engine: "diesel", redline: 4400, springs: "pickup" },
  { match: /camry/, make: "Toyota", model: "Camry", label: "saloon", kw: 152, nm: 243, kg: 1550, length: 4.885, wheelbase: 2.825, gears: ZF8, reverse: 3.3, final: 2.8, to100: 8.3, top: 210, drive: "fwd", engine: "petrol", redline: 6600, springs: "saloon" },
  { match: /corolla/, make: "Toyota", model: "Corolla", label: "compact saloon", kw: 125, nm: 200, kg: 1350, length: 4.63, wheelbase: 2.7, gears: [3.5, 2.1, 1.45, 1.1, 0.87, 0.7], reverse: 3.3, final: 4.0, to100: 9.2, top: 195, drive: "fwd", engine: "petrol", redline: 6600, springs: "saloon" },
  { match: /mustang/, make: "Ford", model: "Mustang GT", label: "sports coupe", kw: 336, nm: 556, kg: 1750, length: 4.81, wheelbase: 2.72, gears: AT10, reverse: 4.866, final: 3.55, to100: 4.3, top: 250, drive: "rwd", engine: "v8", redline: 7500, springs: "sports" },
  { match: /hiace/, make: "Toyota", model: "Hiace", label: "van", kw: 130, nm: 420, kg: 2300, length: 5.265, wheelbase: 3.21, gears: [3.6, 2.09, 1.49, 1.0, 0.69, 0.58], reverse: 3.7, final: 4.1, to100: 14, top: 160, drive: "rwd", engine: "diesel", redline: 4200, springs: "van" },
  { match: /coaster/, make: "Toyota", model: "Coaster", label: "minibus", kw: 110, nm: 420, kg: 5500, length: 7.0, wheelbase: 3.935, gears: [5.0, 2.86, 1.58, 1.0, 0.72], reverse: 5.0, final: 4.88, to100: 25, top: 110, drive: "rwd", engine: "diesel", redline: 3400, springs: "heavy" },
];

/** each kind's typical numbers (a model no one has looked up) */
export const TYPICAL = {
  suv: { label: "SUV", kw: 220, nm: 420, kg: 2200, gears: ZF8, reverse: 3.5, final: 3.55, to100: 8.0, top: 190, drive: "4wd", engine: "turbo", redline: 6000, springs: "suv" },
  luxury_suv: { label: "luxury SUV", kw: 300, nm: 600, kg: 2600, gears: MB9, reverse: 4.0, final: 3.4, to100: 6.0, top: 210, drive: "4wd", engine: "turbo", redline: 6200, springs: "suv_irs" },
  pickup: { label: "pickup", kw: 220, nm: 450, kg: 2300, gears: ZF8, reverse: 3.5, final: 3.73, to100: 8.5, top: 170, drive: "4wd", engine: "v8", redline: 5800, springs: "pickup" },
  sedan: { label: "saloon", kw: 150, nm: 250, kg: 1550, gears: ZF8, reverse: 3.3, final: 2.9, to100: 8.5, top: 210, drive: "fwd", engine: "petrol", redline: 6600, springs: "saloon" },
  hatchback: { label: "hatchback", kw: 100, nm: 180, kg: 1250, gears: [3.5, 2.1, 1.45, 1.1, 0.87, 0.7], reverse: 3.3, final: 4.0, to100: 10, top: 190, drive: "fwd", engine: "petrol", redline: 6500, springs: "saloon" },
  coupe: { label: "sports car", kw: 350, nm: 550, kg: 1600, gears: ZF8, reverse: 3.3, final: 3.2, to100: 4.2, top: 290, drive: "rwd", engine: "turbo", redline: 7500, springs: "sports" },
  van: { label: "van", kw: 130, nm: 400, kg: 2300, gears: [3.6, 2.09, 1.49, 1.0, 0.69, 0.58], reverse: 3.7, final: 4.1, to100: 13, top: 160, drive: "rwd", engine: "diesel", redline: 4400, springs: "van" },
  taxi: { label: "taxi", kw: 150, nm: 250, kg: 1550, gears: ZF8, reverse: 3.3, final: 2.9, to100: 9, top: 200, drive: "fwd", engine: "petrol", redline: 6400, springs: "saloon" },
  bus: { label: "bus", kw: 220, nm: 1200, kg: 12000, gears: [3.5, 1.9, 1.4, 1.0, 0.75, 0.62], reverse: 3.5, final: 5.5, to100: 40, top: 100, drive: "rwd", engine: "diesel", redline: 2400, springs: "heavy" },
  truck: { label: "lorry", kw: 300, nm: 2000, kg: 9000, gears: [12, 9, 6.5, 4.8, 3.6, 2.7, 2.0, 1.5, 1.15, 1.0, 0.85, 0.73], reverse: 11, final: 3.0, to100: 35, top: 100, drive: "rwd", engine: "diesel", redline: 2200, springs: "heavy" },
  motorbike: { label: "motorbike", kw: 60, nm: 70, kg: 200, gears: [2.8, 2.0, 1.6, 1.35, 1.2, 1.1], reverse: 2.8, final: 6.5, to100: 4.5, top: 220, drive: "rwd", engine: "petrol", redline: 10500, springs: "sports" },
};

/** The real numbers of a model, by its page's name and tags: a known vehicle's, else its kind's typical ones (`known` false). */
export function lookUp(meta, category) {
  const text = ` ${[meta.name, ...(meta.tags ?? []).map(t => (typeof t === "string" ? t : t?.name))].join(" ").toLowerCase()} `;
  const k = KNOWN.find(e => e.match.test(text));
  if (k) { const { match, ...rest } = k; return { ...rest, known: true }; }
  return { ...TYPICAL[category], make: null, model: null, known: false };
}

/** how much a drag coefficient times frontal area each kind has, m² */
const DRAG = { suv: 1.2, luxury_suv: 1.15, pickup: 1.35, sedan: 0.68, hatchback: 0.65, coupe: 0.62, van: 1.45, taxi: 0.7, bus: 5.5, truck: 6.5, motorbike: 0.4 };

/**
 * The game's driving numbers (src/engine/vehicle/specs.ts reads them from the catalog) from the
 * real ones: the engine's torque a little under the real one's (the game's gearbox shifts without a
 * torque converter's or a shift's losses), its weight with a driver, its brakes for its weight, the
 * chase camera for its size.
 */
export function gameSpec(real, category, size) {
  const torque = real.game?.nm ?? Math.round(real.nm * 0.93);
  const idle = real.engine === "electric" ? 300 : real.engine === "diesel" ? 700 : 700;
  const mass = Math.round(real.kg + 80);
  const big = Math.max(0, size.length - 4.5);
  return {
    mass, torque, rpm: real.redline, idle, curve: real.engine,
    gears: real.gears, reverse: -Math.abs(real.reverse), final: real.final,
    shiftUp: Math.round(real.redline * (real.engine === "electric" ? 0.93 : 0.9)), shiftDown: Math.round(real.redline * (real.engine === "electric" ? 0.04 : 0.3)),
    drive: real.drive === "fwd" ? "front" : real.drive === "rwd" ? "rear" : "all",
    lsd: real.drive === "rwd" ? 1.5 : 1.3,
    topSpeed: Math.round((real.top / 3.6) * 10) / 10,
    brake: Math.round(mass * 1.25), handbrake: Math.round(mass * 1.65),
    grip: category === "coupe" ? 1.12 : real.springs === "sports" ? 1.08 : 1.05,
    drag: DRAG[category] ?? 1.0, rolling: 0.013,
    springs: real.springs,
    engineInertia: real.engine === "electric" ? 0.08 : Math.round((0.12 + real.nm / 4000) * 100) / 100,
    steer: category === "bus" || category === "truck" ? 0.55 : category === "coupe" || category === "hatchback" ? 0.62 : 0.6,
    chase: { distance: Math.round((6.8 + big * 1.1) * 10) / 10, height: Math.round((2.2 + Math.max(0, size.height - 1.4) * 0.8) * 100) / 100 },
  };
}

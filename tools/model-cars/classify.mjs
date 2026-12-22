// What kind of vehicle a model is: from what its page says (its name, tags, categories and
// description) and from its shape as measured (length, height, how many wheels, the roof's line
// along it: a pickup's cab and open bed, a van's long flat roof). Each says how sure it is; the
// kind with most in its favour wins.
//
// The kinds (src/world/traffic/catalog.ts's CATEGORIES): suv, luxury_suv, pickup, sedan, hatchback,
// coupe (sports and supercars), van, taxi, bus, truck (lorries, tankers), motorbike.

export const CATEGORIES = ["suv", "luxury_suv", "pickup", "sedan", "hatchback", "coupe", "van", "taxi", "bus", "truck", "motorbike"];

/** words that say a kind; weighed by where they're found (the name most, the description least) */
const WORDS = {
  motorbike: /\b(motorcycle|motorbike|moto|dirt.?bike|scooter|moped|superbike|chopper|harley|ducati|kawasaki|ninja|yamaha.?r1|cbr\d*|gsx|vespa|bmw.?s.?1000|panigale)\b/,
  bus: /\b(bus|coach|minibus|school.?bus|double.?decker|shuttle.?bus|city.?bus|coaster)\b/,
  truck: /\b(lorry|semi.?truck|semi|tractor.?unit|tanker|dump.?truck|tipper|cement|mixer|flatbed.?truck|box.?truck|18.?wheeler|big.?rig|actros|scania|volvo.?fh|man.?tgx|kenworth|peterbilt|freightliner|isuzu.?n.?series|fuso|hino)\b/,
  van: /\b(van|cargo.?van|panel.?van|minivan|mini.?van|camper|transit|sprinter|hiace|h-?1|staria|savana|express.?van|vito|caddy|ambulance|kombi)\b/,
  taxi: /\b(taxi|cab|yellow.?cab|hackney)\b(?!.?(over|in))/,
  pickup: /\b(pick.?up|pickup.?truck|ute|hilux|tacoma|tundra|f-?150|f-?250|raptor|ram.?1500|ram.?2500|trx|silverado|sierra|navara|ranger|d-?max|cybertruck|l200|triton|gladiator|colorado|titan|frontier|amarok)\b/,
  luxury_suv: /\b(g-?class|g.?63|g.?wagon|g.?500|range.?rover|escalade|navigator|qx80|qx56|lx.?\d{3}h?|lx570|lx600|gls|x7|cullinan|bentayga|urus|dbx|maybach.?gls|lc.?300.?(vx|gr)|land.?cruiser.?vxr)\b/,
  suv: /\b(suv|crossover|4x4|four.?by.?four|offroad|off.?road|jeep|wrangler|land.?cruiser|prado|patrol|pajero|tahoe|suburban|yukon|explorer|expedition|4runner|fortuner|rav.?4|nx.?\d{3}h?|cr-?v|x5|q7|q8|cayenne|touareg|tucson|santa.?fe|sportage|sorento|xc90|defender|discovery|bronco|durango|grand.?cherokee|highlander|gx\d*|lc.?250)\b/,
  coupe: /\b(coupe|coupé|sports?.?car|supercar|hypercar|roadster|convertible|cabrio(let)?|spyder|spider|gt3|gt-?r|911|ferrari|lamborghini|huracan|aventador|mclaren|bugatti|corvette|mustang|camaro|supra|aston.?martin|hellcat.?coupe|challenger|amg.?gt|r8|nsx|race.?car)\b/,
  hatchback: /\b(hatchback|hatch|golf|polo|yaris|fiesta|focus|i20|i30|mini.?cooper|swift|jazz|fit|clio|corsa|208|micra)\b/,
  sedan: /\b(sedan|saloon|limousine|limo|camry|corolla|accord|civic.?sedan|altima|maxima|sonata|elantra|accent|charger|s-?class|e-?class|c-?class|5.?series|7.?series|3.?series|a4|a6|a8|ls\d*|es\d*|crown|malibu|impala|taurus|crown.?victoria|maybach)\b/,
};
/** words that say "not this kind" whatever else does */
const NOT = { pickup: /\b(toy|rc)\b/, taxi: /\b(crew.?cab|cab.?over|cabin)\b/ };
/** luxury makers: an SUV of theirs is a luxury one */
const LUXURY = /\b(mercedes|maybach|amg|bmw.?x7|rolls|bentley|lamborghini|cadillac|lincoln|lexus|infiniti|range.?rover|porsche|aston|maserati|genesis)\b/;

/**
 * The kind of a model, and how it was worked out.
 * `meta`: { name, tags: string[], categories: string[], description }; `shape` (optional, measured):
 * { length, width, height, wheels (how many), profile (the roof's height along the car, back to
 * front, as shares of the highest) }.
 */
export function classify(meta, shape = null) {
  const score = Object.fromEntries(CATEGORIES.map(c => [c, 0]));
  const why = [];
  const text = (s, w, where) => {
    if (!s) return;
    const t = ` ${String(s).toLowerCase().replace(/[_]/g, " ")} `;
    for (const [c, re] of Object.entries(WORDS)) {
      if (NOT[c]?.test(t)) continue;
      const m = t.match(new RegExp(re.source, "g"));
      if (m) { score[c] += w * Math.min(2, m.length); why.push(`${where}: ${c} (${[...new Set(m)].join(", ")})`); }
    }
    if (LUXURY.test(t)) { score.luxury_suv += w * 0.5 * (score.suv > 0 ? 1 : 0.4); score.sedan += w * 0.1; }
  };
  text(meta.name, 3, "name");
  for (const t of meta.tags ?? []) text(typeof t === "string" ? t : t?.name, 2, "tag");
  for (const c of meta.categories ?? []) text(typeof c === "string" ? c : c?.name, 1, "category");
  // (only the description's first part: the rest is often the modeller's links and thanks)
  text(String(meta.description ?? "").slice(0, 400), 0.5, "description");
  // a luxury SUV is an SUV first
  if (score.luxury_suv > 0) score.luxury_suv += score.suv * 0.5;
  // (and a taxi a saloon (or a van) first: its shape says saloon, its page says what it's for)
  if (score.taxi > 0) score.taxi += Math.max(score.sedan, score.van) * 0.5 + 2;
  if (shape) {
    const { length: L, height: H, wheels: n = 4, profile } = shape;
    const add = (c, w, s) => { score[c] += w; why.push(`shape: ${c} (${s})`); };
    if (n === 2) add("motorbike", 8, "two wheels");
    else {
      score.motorbike -= 6;
      if (L > 9 && H > 2.6) add("bus", 4, "over 9 m long and 2.6 m high");
      if (n > 4 || L > 7.2 || (H > 2.6 && L > 6)) add("truck", n > 4 ? 4 : 2.5, n > 4 ? `${n} wheels` : "long or tall");
      if (L < 7 && H > 1.95 && H < 2.9 && flatRoof(profile)) add("van", 2.5, "tall and its roof flat to the back");
      if (L < 7 && bed(profile)) add("pickup", 3.5, "a cab and an open bed");
      if (L >= 4.1 && L < 5.6 && H >= 1.58 && H < 2.1 && !bed(profile)) add("suv", 2, "tall and wagon-shaped");
      if (L < 4.35 && H >= 1.38 && H < 1.68) add("hatchback", 1.5, "short");
      if (H < 1.33 && L < 5.2) add("coupe", 2, "low");
      if (L >= 4.4 && L < 5.6 && H >= 1.33 && H < 1.58 && !bed(profile)) add("sedan", 1.5, "long and low");
      if (L > 7.2) { score.suv -= 3; score.sedan -= 3; score.pickup -= 2; }
      if (H < 1.5) { score.suv -= 2; score.luxury_suv -= 2; score.van -= 3; score.bus -= 5; }
    }
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const category = ranked[0][1] > 0 ? ranked[0][0] : shape && shape.height > 1.6 ? "suv" : "sedan";
  return { category, score, why, sure: ranked[0][1] - ranked[1][1] };
}

/** the roof stays near its highest from the back to just behind a short bonnet (a van's, a bus's;
 * an SUV's roof is flat too, but ends well before its longer bonnet: about two thirds of the way) */
function flatRoof(p) {
  if (!p?.length) return false;
  const high = p.filter(v => v >= 0.84).length / p.length;
  const back = p.slice(0, Math.ceil(p.length * 0.4)).sort((a, b) => a - b);
  return high >= 0.78 && back[Math.floor(back.length / 2)] > 0.9;
}

/** an open bed behind a cab: the back third's top well under the cab's, and the cab's roof high
 * (not the highest of all where an aerial stands a good way over it) */
function bed(p) {
  if (!p?.length) return false;
  const n = p.length, back = p.slice(0, Math.floor(n * 0.3)), cab = p.slice(Math.floor(n * 0.4), Math.floor(n * 0.75));
  return Math.max(...back) < 0.76 && Math.max(...back) - Math.min(...back) < 0.08 && Math.max(...cab) > 0.85;
}

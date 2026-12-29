import { devOption } from "../../core/dev";
import { options, type Options } from "../../core/options";
import { fromSeed, type BodyParams } from "../params";
import { DRESSES, type Dress } from "./dresses";
import { deeper, DESIGNS, laidAs, OMANI, type Headway } from "./gulf";
import { personFor, personWith, type BeardKind, type DressName, type Fixed } from "./look";

/**
 * What the player's own body is: a person of Kuwait in any of the kit's dresses (look.ts), or Epic's
 * orange mannequin. A Kuwaiti man of about thirty in a white dishdasha, ghutra and agal, described by
 * hand as the people with names are (HERO), with a steel watch (and a pen in his pocket, seen when his ghutra is thrown back); the wardrobe in the menu (the `you.` options) changes what he wears, `?player=suit` (or any other
 * dress's name, or `mannequin`) tries another, and `player.apply(playerBody(...))` changes it while playing.
 * Another seed is somebody else altogether.
 */
export type PlayerWears = "mannequin" | DressName;

export const PLAYER_WEARS: PlayerWears = "dishdasha";
/** Who the player is until they pick someone else (a seed, as everyone out has). */
export const PLAYER_SEED = 1459;

export const isDress = (s: string | null): s is DressName => !!s && Object.hasOwn(DRESSES, s);

/** what the menu's wardrobe offers: the dishdasha (what's on the head is its own choice) and everyday clothes */
export const OUTFITS = ["dishdasha", "shirt", "polo", "teeJeans", "office", "suit", "sweater", "sport"] as const;
export type Outfit = (typeof OUTFITS)[number];
export const HEADS = ["ghutra", "shemagh", "cap", "kumma", "massar", "bare"] as const;
/** how his dishdasha is cut: Kuwait's stand collar; the Emirates' plain neck with a long tassel; Oman's, its short one to the side, a coloured thread round it */
export const CUTS = ["kuwait", "uae", "oman"] as const;
/** a headcloth's own cloth, by what's on the head ("own": plain white, the usual red check) */
export const CLOTHS = {
  ghutra: ["own", "selfCheck", "selfStripe", "cream", "wool_brown", "wool_grey", "wool_navy", "wool_olive", "wool_beige"],
  shemagh: ["own", "shemaghBold", "shemaghBorder", "shemaghWorked"],
} as const;
export type HeadclothDesign = (typeof CLOTHS)["ghutra" | "shemagh"][number];
export const DRAPES = ["classic", "soft", "peak", "flat", "back", "side", "over", "up", "cross", "wrap", "cobra", "loose", "turban"] as const;
export const AGALS = ["own", "thin", "thick", "cords", "gold"] as const;
/** a dishdasha's colours: white for the summer; cream, grey, navy, brown and olive for the cooler months */
export const ROBES = { white: "#f0efec", cream: "#ddd6c4", grey: "#8d9093", navy: "#262c40", brown: "#5c4838", olive: "#4b5046" } as const;
export const SHOES = ["own", "sandals", "shoes", "trainers"] as const;
export const BEARDS = ["trimmed", "full", "tache", "goatee", "stubble", "none"] as const satisfies readonly BeardKind[];
export const EYEWEAR = ["none", "glasses", "shades"] as const;

/** how the player has himself, beyond the dress: everything the wardrobe sets */
export interface PlayerStyle {
  head?: (typeof HEADS)[number];
  cut?: (typeof CUTS)[number];
  cloth?: HeadclothDesign;
  drape?: (typeof DRAPES)[number];
  agal?: (typeof AGALS)[number];
  colour?: keyof typeof ROBES;
  /** which of an everyday outfit's sets of colours, from 0 */
  set?: number;
  shoes?: (typeof SHOES)[number];
  watch?: boolean;
  beard?: BeardKind;
  eyewear?: (typeof EYEWEAR)[number];
}

/** the setting, or what the address asks for */
export function playerWears(search = typeof location === "undefined" ? "" : location.search, o: Options = options): PlayerWears {
  const asked = devOption("player", search);
  if (asked === "mannequin" || isDress(asked)) return asked;
  const wears = o.get("you.wears");
  return wears === "dishdasha" ? ({ ghutra: "dishdasha", shemagh: "dishdashaShemagh", cap: "dishdashaCap", kumma: "dishdashaCap", massar: "dishdashaCap", bare: "dishdashaBare" } as const)[o.get("you.head")] : wears;
}
/** is this one the wardrobe has (and none that only the address can ask for)? */
export const inWardrobe = (w: PlayerWears): boolean => /^dishdasha/.test(w) || (OUTFITS as readonly string[]).includes(w);
/** what the wardrobe says besides */
export function playerStyle(o: Options = options): PlayerStyle {
  return { head: o.get("you.head"), cut: o.get("you.cut"), cloth: o.get("you.cloth"), drape: o.get("you.drape"), agal: o.get("you.agal"), colour: o.get("you.colour"), set: Number(o.get("you.set")) - 1, shoes: o.get("you.shoes"), watch: o.get("you.watch"), beard: o.get("you.beard"), eyewear: o.get("you.eyewear") };
}

/**
 * The player, as he's described: thirty-one, a strong jaw and a level brow, a little uneven as faces are,
 * olive skin, dark brown eyes, black hair and a trimmed beard.
 */
export const HERO: Fixed = {
  face: { jaw: 0.85, round: 0, full: 0, long: 0, forehead: 0, pointed: 0, browLow: 0.1, brow: 0.55, chin: 0.4, nose: 0.4, eyes: 0.2, cheeks: 0.3, hooded: 0.1, askewBrow: 0.18, askewMouth: -0.12, squint: 0.15, smile: 0.1, press: 0.2 },
  tile: 0, skin: [0.4, 0.7], eyes: "brown", hairColour: "#1f1b19", grey: 0, hair: "hair_fade|hair_crop", beard: "trimmed", glasses: "none",
};
const HERO_YEARS = 31;

/** what goes on the feet: its colours, its piece */
const FEET = { sandals: ["shoe #3a2416", "sandals_m"], shoes: ["shoe #15120f", "oxford_m|shoes_m"], trainers: ["shoe #e6e6e4/#d5d2ca", "sneakers_m"] } as const;
const HEADED = { ghutra: "head #ebeae7 ; gear #1c1c1e", shemagh: "head #e8e5e0/#98161e:shemagh ; gear #1c1c1e", cap: "head #e9e7e2", kumma: `head ${OMANI.kumma}`, massar: `head ${OMANI.massar}`, bare: "" } as const;
/** how he has it on his head: the four he always had, just as they're made; the others laid as the Gulf's men lay them */
const DRAPED: Partial<Record<(typeof DRAPES)[number], string>> = { classic: "ghutra", back: "ghutra_back|ghutra", over: "ghutra_over|ghutra", peak: "ghutra_peak|ghutra" };
/** how thick a cord is (laid.ts) */
const CORDS = { own: 0, cords: 0, gold: 0, thin: 0.8, thick: 1.36 } as const;
const SHOD = ["sandals", "shoes", "sneakers", "oxford", "monk", "slides", "boots"] as const;

/** what's laid over the hero for a dress and a style: the colours, what's on the head and the feet, what's carried */
function dressed(wears: DressName, s: PlayerStyle): Fixed {
  const d: Dress = DRESSES[wears], robed = /^dishdasha/.test(wears), shoes = s.shoes ?? "own";
  const out: Fixed & { wears: string[]; not: string[] } = { ...HERO, beard: s.beard ?? HERO.beard, glasses: s.eyewear ?? "none", wears: [], not: ["backpack", "crossbag", "lanyard", "misbaha", "ring", "shades_up", "watch", "pen", "phone"] };
  if (robed) {
    const head = wears === "dishdasha" ? "ghutra" : wears === "dishdashaShemagh" ? "shemagh" : wears === "dishdashaCap" ? (s.head === "kumma" || s.head === "massar" ? s.head : "cap") : "bare", cut = s.cut ?? "kuwait", robe = ROBES[s.colour ?? "white"];
    const feet = FEET[shoes === "own" ? "sandals" : shoes];
    out.way = [`top ${robe}`, HEADED[head], cut === "kuwait" ? "" : `trim ${cut === "uae" ? deeper(robe) : OMANI.thread}`, feet[0]].filter(Boolean).join(" ; ");
    out.wears.push(feet[1]);
    // (the dress's own headcloth off, his on: its ends forward over the chest, which is clean from behind, where
    // he's seen from most; thrown back, across or pressed to a peak if he says)
    out.not.push("ghutra", "agal", "gahfiya");
    if (head === "ghutra" || head === "shemagh") {
      const drape = s.drape ?? "classic", as = DRAPED[drape] ? null : laidAs(drape as Headway), agal = s.agal ?? "own", cord = CORDS[agal];
      out.wears.push(as?.piece ?? DRAPED[drape]!);
      if (as) out.laid = as.laid;
      // (a design of the other sort's, kept from before: the plain one)
      const design = s.cloth && s.cloth !== "own" && (CLOTHS[head] as readonly string[]).includes(s.cloth) ? (DESIGNS as Record<string, string>)[s.cloth] : undefined;
      if (design) out.way = out.way.replace(/head [^;]*(?= ;)/, `head ${design}`);
      if (drape !== "loose" && drape !== "turban") {
        out.wears.push("agal", ...(agal === "cords" ? ["agal_tail?agal_tail"] : []));
        if (cord) out.laid = { ...out.laid, cord: [0, 0, 0, cord] };
        // (the robe those go with has a turned-down collar)
        if (cut === "kuwait" && (agal === "cords" || drape === "cobra")) out.wears.push("collar_sa?collar_sa");
        if (agal === "gold") out.way = out.way.replace("gear #1c1c1e", "gear #1c1c1e/#b8943c");
      }
    }
    else if (head === "cap") out.wears.push("gahfiya");
    else if (head === "kumma") out.wears.push("gahfiya_kumma|gahfiya");
    else if (head === "massar") { const as = laidAs("turban"); out.wears.push(as.piece); out.laid = as.laid; }
    if (cut !== "kuwait") out.wears.push(cut === "uae" ? "neck_ae?neck_ae" : "neck_om?neck_om");
    out.wears.push("pen");
  } else {
    const way = d.ways[(((s.set ?? 0) % d.ways.length) + d.ways.length) % d.ways.length]!;
    out.way = shoes === "own" ? way : `${way.split(";").filter(e => !/^\s*shoe\b/.test(e)).join(";")} ; ${FEET[shoes][0]}`;
    if (shoes !== "own") { out.not.push(...SHOD); out.wears.push(FEET[shoes][1]); }
  }
  if (s.watch ?? true) out.wears.push("watch_m");
  return out;
}

/**
 * The player's body. The mannequin has Epic's own shape (Manny is 1.80 m, average build), and so has
 * a man in clothes: reaching, climbing and getting into cars were tuned on it. Without the
 * mannequin's file (`mannequin` false) it's somebody from the seed. The player's own seed in a man's
 * dress is the hero, as the wardrobe has him (`style`: none said, as he comes).
 */
export function playerBody(wears: PlayerWears, seed: number, mannequin: boolean, style: PlayerStyle = {}): BodyParams {
  const plain = { weight: 0, muscle: 0.3, shoulders: 0, legs: 0, arms: 0, head: 0, belly: 0, frame: 0, aged: 0 };
  if (wears !== "mannequin") {
    const hero = seed === PLAYER_SEED && DRESSES[wears].sex === "male";
    const p = hero ? personWith(seed, { dress: wears, group: "gulf", years: HERO_YEARS }, dressed(wears, style)) : personFor(seed, { dress: wears });
    return { ...p, ...plain, height: p.sex === "male" ? 180 : 170 };
  }
  return mannequin ? { ...fromSeed(seed), mannequin: true, sex: "male", height: 180, ...plain } : fromSeed(seed);
}

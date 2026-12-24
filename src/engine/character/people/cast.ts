import type { BodyParams, Sex } from "../params";
import { personaOf, type PersonaKind } from "../persona";
import type { DressName } from "./dresses";
import { ageOf, personWith, type Fixed, type Group, type Place, type Where } from "./look";

/**
 * The people with names: the ones you come to know because they're always there. The baker in Hawalli at
 * dawn, the old man with his prayer beads outside the mosque in Jahra, the banker in Sharq, the fisherman
 * at the dhow harbour. Each is described by hand (where they're from, how old, their build, what their face
 * is known by, hair and beard, what they wear and carry, what sort of person they are, their trade) and
 * stands at their own places at their own hours among everybody else (world/real/residents.ts puts them
 * there), the same person every time you come back.
 *
 * They're made the way everybody is (look.ts), with what's said here laid over what their seed would have
 * given, so each is a whole person and none is a costume. Nobody here is a real person; the names are
 * ordinary first names, and "Abu" and "Umm" as people are called by their eldest child's.
 */

/** where one of them is found, and when: latitude, longitude, from this hour to that (of the day, 0 … 24; over midnight if `to` is less, or past 24), within so many metres */
export type Spot = readonly [lat: number, lon: number, from: number, to: number, within?: number];

export interface Member extends Fixed {
  id: string;
  name: string;
  /** what they do, as you'd say it: "the baker" */
  trade: string;
  group: Group;
  sex: Sex;
  years: number;
  dress: DressName;
  /** the one word for who they are (persona.ts) */
  is: PersonaKind;
  at: readonly Spot[];
  /** the kind of place it is where they stand (none: whatever's there) */
  place?: Place;
  /** a line about them */
  about: string;
}

// the places (latitude, longitude)
const MUBARAKIYA = [29.3759, 47.9735], GRAND_MOSQUE = [29.3791, 47.9741], SHARQ = [29.3792, 47.9933], BOURSA = [29.3777, 47.979], HARBOUR = [29.3893, 47.9862];
const SOUQ_SHARQ = [29.39, 47.9835], TOWERS = [29.3897, 48.0033], COURTS = [29.3745, 47.9773], FAHAD_SALEM = [29.37, 47.969], MIRQAB = [29.369, 47.983];
const MARINA = [29.3422, 48.0655], SALEM_MUBARAK = [29.3394, 48.076], SCIENTIFIC = [29.3407, 48.0946], HAWALLI = [29.3328, 48.0286], TUNIS = [29.3375, 48.02];
const JABRIYA = [29.3247, 48.037], AVENUES = [29.303, 47.9365], FRIDAY_MARKET = [29.308, 47.948], SHUWAIKH = [29.3275, 47.94], PORT = [29.352, 47.928];
const CAMPUS = [29.3247, 47.9611], FARWANIYA = [29.2775, 47.9586], JLEEB = [29.2556, 47.9358], KHAITAN = [29.2817, 47.9781], AIRPORT = [29.24, 47.971];
const JAHRA = [29.3375, 47.6581], FAHAHEEL = [29.0825, 48.134], KOUT = [29.078, 48.139], AHMADI = [29.0769, 48.0839], MAHBOULA = [29.145, 48.13];
const SALWA = [29.296, 48.078], RUMAITHIYA = [29.3136, 48.0744], MISHREF = [29.277, 48.066], SURRA = [29.314, 48.005], QORTUBA = [29.312, 47.983];
const KAIFAN = [29.336, 47.957], DASMA = [29.365, 48.001], SHAAB = [29.356, 48.026], GREEN_ISLAND = [29.3636, 48.0258], KABD = [29.14, 47.73], WAFRA = [28.64, 48.07];
const at = (p: readonly number[], from: number, to: number, within?: number): Spot => (within === undefined ? [p[0]!, p[1]!, from, to] : [p[0]!, p[1]!, from, to, within]);

const WHITE_ROBE = "top #e7e6e3 ; head #ebeae7 ; gear #1c1c1e";

export const CAST: readonly Member[] = [
  // ---- the souq, the old city
  {
    id: "spice-seller", name: "Abbas", trade: "the spice seller", group: "gulf", sex: "male", years: 58, dress: "dishdashaCap", is: "lively", place: "souq",
    at: [at(MUBARAKIYA, 9, 13), at(MUBARAKIYA, 16, 22)], about: "Forty years behind the same sacks of dried lime and saffron; knows every customer's mother.",
    height: 168, build: { belly: 0.8, heavy: 0.25, frame: 0.3 }, face: { nose: 1.2, brow: 0.6, round: 0.5, smile: 0.5 }, skin: [0.46, 0.7], eyes: "brown", beard: "trimmed", grey: 0.7,
    way: "top #e4e1da ; head #e4e0d7 ; shoe #3a2416 sandals_m", winterWay: "top #7b6a55 ; head #e4e0d7 ; shoe #3a2416 sandals_m", glasses: "none",
  },
  {
    id: "grandmother-mubarakiya", name: "Umm Khalid", trade: "a grandmother, shopping", group: "gulf", sex: "female", years: 68, dress: "abaya", is: "steady", place: "souq",
    at: [at(MUBARAKIYA, 16.5, 21)], about: "Buys her own fish and her own cardamom, and will not be hurried by anyone.",
    height: 152, build: { heavy: 0.7, belly: 0.4, aged: 0.7, frame: 0.2 }, face: { round: 1.1, bags: 0.9, nose: 0.6, lips: -0.4 }, skin: [0.38, 0.6], eyes: "dark",
    way: "over #26262a ; head #26262a ; shoe #141416 flats_f", wears: ["hijab_b", "handbag_f"], not: ["hijab_a", "underscarf", "shayla", "shoulderbag", "crossbag"], glasses: "glasses", madeUp: false,
  },
  {
    id: "date-seller", name: "Abu Jassim", trade: "the date seller", group: "gulf", sex: "male", years: 66, dress: "dishdashaShemagh", is: "easygoing", place: "souq",
    at: [at(MUBARAKIYA, 8, 12.5), at(MUBARAKIYA, 16, 21)], about: "Offers a date before he offers a price.",
    height: 171, build: { thin: 0.5, aged: 0.6, frame: -0.2 }, face: { long: 1.1, cheeks: 0.9, nose: 0.8, hooded: 0.7 }, skin: [0.5, 0.8], eyes: "dark", beard: "full", grey: 0.9,
    way: "top #dcd7c9 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #6a4526 sandals_m", winterWay: "top #5a4636 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #2a1b12 shoes_m", wears: ["misbaha"],
  },
  {
    id: "jeweller", name: "Suresh", trade: "the jeweller in the gold souq", group: "southAsian", sex: "male", years: 50, dress: "office", is: "careful", place: "souq",
    at: [at(MUBARAKIYA, 9.5, 13, 160), at(MUBARAKIYA, 16.5, 21.5, 160)], about: "Weighs a bangle twice and remembers which daughter it was for.",
    height: 166, build: { belly: 0.7, heavy: 0.15 }, face: { noseTip: 1.1, wideEyes: 0.8, jaw: -0.5, press: 0.4 }, skin: [0.58, 0.7], eyes: "dark", beard: "tache", hair: "hair_b", grey: 0.35,
    way: "top #f0eee8 ; low #3b3e44 ; shoe #15120f shoes_m", glasses: "glasses", wears: ["watch_m", "ring"],
  },
  {
    id: "tea-boy", name: "Babu", trade: "the tea boy", group: "southAsian", sex: "male", years: 22, dress: "retail", is: "lively", place: "souq",
    at: [at(MUBARAKIYA, 7, 13), at(MUBARAKIYA, 16, 23)], about: "Runs glasses of tea across the souq on a tray and never spills one.",
    height: 163, build: { thin: 0.8, frame: -0.5 }, face: { eyes: 1.1, smile: 0.6, chin: -0.5, ears: 0.6 }, skin: [0.66, 0.5], eyes: "dark", beard: "none", hair: "hair_fringe",
    way: "top #5b1f24 ; low #1d1f24 ; shoe #1c1613 sandals_m", not: ["lanyard"], glasses: "none",
  },
  {
    id: "perfumer", name: "Yousef", trade: "the perfumer", group: "gulf", sex: "male", years: 33, dress: "dishdasha", is: "proud", place: "souq",
    at: [at(MUBARAKIYA, 10, 13), at(MUBARAKIYA, 17, 22.5)], about: "Mixes oud and rose by nose, and dresses as if every day were Eid.",
    height: 179, build: { heavy: 0.1, frame: 0.4 }, face: { brow: 0.9, jaw: 1, eyes: 0.5 }, skin: [0.36, 0.8], eyes: "light", beard: "trimmed",
    way: `${WHITE_ROBE} ; shoe #15120f oxford_m|shoes_m`, winterWay: "top #23283a ; head #ebeae7 ; gear #1c1c1e ; shoe #15120f oxford_m|shoes_m", wears: ["watch_m", "pen"], not: ["ghutra", "agal"], glasses: "none",
  },
  {
    id: "imam", name: "Sheikh Abdulrahman", trade: "the imam", group: "gulf", sex: "male", years: 54, dress: "dishdasha", is: "careful", place: "mosque",
    at: [at(GRAND_MOSQUE, 4, 6.5), at(GRAND_MOSQUE, 11.5, 13), at(GRAND_MOSQUE, 15, 20.5)], about: "Soft-spoken, early for every prayer, with time for anyone who stops him.",
    height: 174, build: { heavy: 0.3, belly: 0.3 }, face: { nose: 0.9, brow: 0.5, bags: 0.6, long: 0.5 }, skin: [0.4, 0.7], eyes: "brown", beard: "full", grey: 0.45,
    // (a ghutra laid on without the cord)
    way: "top #e9e8e5 ; head #ebeae7 ; shoe #3a2416 sandals_m", winterWay: "top #8a8d90 ; head #ebeae7 ; shoe #3a2416 sandals_m", not: ["agal", "ghutra"], wears: ["ghutra", "misbaha"], glasses: "glasses",
  },
  {
    id: "street-cleaner", name: "Monir", trade: "the street cleaner", group: "southAsian", sex: "male", years: 31, dress: "cleaner", is: "steady",
    at: [at(FAHAD_SALEM, 5, 12, 220)], about: "Has swept the same street since before the shops open, and sends most of his pay home.",
    height: 164, build: { thin: 0.6, muscle: 0.5 }, face: { cheeks: 1, noseWide: 0.6, lips: 0.5 }, skin: [0.72, 0.4], eyes: "dark", beard: "stubble",
    way: "top #d8a21a ; head #d8a21a ; shoe #2a1b12", glasses: "none",
  },
  {
    id: "taxi-driver", name: "Latif", trade: "the taxi driver", group: "southAsian", sex: "male", years: 55, dress: "kameez", is: "easygoing",
    at: [at(MIRQAB, 16, 28, 200)], about: "Leans on his cab at the night stand, twenty years of the city's shortcuts in his head.",
    height: 176, build: { belly: 0.6, heavy: 0.3, frame: 0.5 }, face: { nose: 1.2, brow: 0.7, long: 0.4, bags: 0.7 }, skin: [0.44, 0.5], eyes: "hazel", beard: "full", grey: 0.6, hair: "hair_crop",
    way: "top #7f8a94 ; low #7f8a94 ; shoe #3a2416", wears: ["kufi|gahfiya"], glasses: "none",
  },
  {
    id: "lawyer", name: "Tarek", trade: "the lawyer", group: "arab", sex: "male", years: 46, dress: "suit", is: "proud",
    at: [at(COURTS, 8, 14.5)], about: "Always on the phone on the court steps, always with a file under his arm.",
    height: 177, build: { heavy: 0.35, belly: 0.35, frame: 0.3 }, face: { jaw: 1.1, noseWide: 0.5, browLow: 0.6, press: 0.4 }, skin: [0.36, 0.5], eyes: "brown", beard: "none", hair: "hair_b", grey: 0.3,
    way: "over #1e2636 ; low #1e2636 ; top #f0f1f3 ; trim #5b1f24 ; shoe #15120f oxford_m|shoes_m", wears: ["watch_m", "phone"], glasses: "glasses",
  },
  // ---- Sharq: the towers, the harbour
  {
    id: "banker", name: "Faisal", trade: "the banker", group: "gulf", sex: "male", years: 41, dress: "dishdasha", is: "careful", place: "offices",
    at: [at(SHARQ, 7.5, 16)], about: "Pressed, punctual, and never seen without his pen.",
    height: 178, build: { heavy: 0.3, frame: 0.2 }, face: { chin: 0.9, hooded: 0.6, nose: 0.6, press: 0.35 }, skin: [0.34, 0.6], eyes: "brown", beard: "trimmed",
    way: `${WHITE_ROBE} ; shoe #15120f oxford_m|shoes_m`, winterWay: "top #6f7378 ; head #ebeae7 ; gear #1c1c1e ; shoe #15120f oxford_m|shoes_m", not: ["ghutra"], wears: ["ghutra_peak|ghutra", "watch_m", "pen"], glasses: "glasses",
  },
  {
    id: "businessman", name: "Bader", trade: "a businessman", group: "gulf", sex: "male", years: 51, dress: "dishdasha", is: "proud", place: "offices",
    at: [at(SHARQ, 9, 13, 180), at(AVENUES, 19, 23)], about: "Three phones, one handshake for everybody, and a diwaniya every Tuesday.",
    height: 175, build: { heavy: 0.8, belly: 0.4, frame: 0.6 }, face: { round: 1, full: 0.8, nose: 0.7, smile: 0.4 }, skin: [0.4, 0.7], eyes: "dark", beard: "goatee", grey: 0.25,
    way: `${WHITE_ROBE} ; shoe #2a1b12 oxford_m|shoes_m`, winterWay: "top #a89879 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #2a1b12 oxford_m|shoes_m", wears: ["watch_m", "ring", "misbaha"], glasses: "shades",
  },
  {
    id: "businesswoman", name: "Latifa", trade: "a company director", group: "gulf", sex: "female", years: 44, dress: "abayaColour", is: "proud", place: "offices",
    at: [at(SHARQ, 8.5, 16.5, 160)], about: "Runs the family firm her father started, and the meeting starts when she sits.",
    height: 164, build: { heavy: 0.15 }, face: { cheeks: 0.9, eyes: 0.6, chin: 0.4 }, skin: [0.3, 0.5], eyes: "brown",
    way: "over #2c3340/#c9b48a ; head #c3b2a2 ; shoe #141416 flats_f", wears: ["handbag_f", "watch_f"], not: ["shoulderbag", "crossbag"], madeUp: true, glasses: "none",
  },
  {
    id: "young-professional", name: "Reem", trade: "an analyst", group: "gulf", sex: "female", years: 28, dress: "blouse", is: "hurried", place: "offices",
    at: [at(BOURSA, 7.5, 15.5)], about: "Coffee in one hand, the market open on her phone in the other.",
    height: 166, build: { thin: 0.3 }, face: { eyes: 1, pointed: 0.7, lips: 0.5 }, skin: [0.28, 0.4], eyes: "light", hair: "hair_long", hairColour: "#3a2a22",
    way: "top #e8ebf0 ; low #22252c ; shoe #141416", wears: ["shoulderbag_f", "phone"], not: ["handbag", "crossbag"], madeUp: true,
  },
  {
    id: "accountant", name: "Vinod", trade: "the accountant", group: "southAsian", sex: "male", years: 39, dress: "office", is: "careful", place: "offices",
    at: [at(SHARQ, 7.5, 17, 200)], about: "Eats his lunch from a steel tiffin at the same bench every day at one.",
    height: 169, build: { belly: 0.5 }, face: { wideEyes: 0.9, noseTip: 0.7, chin: -0.5 }, skin: [0.62, 0.6], eyes: "dark", beard: "tache", hair: "hair_b",
    way: "top #cfdbe8/#f6f6f4:stripes ; low #22252c ; shoe #15120f shoes_m", wears: ["lanyard", "backpack"], glasses: "glasses",
  },
  {
    id: "engineer-f", name: "Heba", trade: "a civil engineer", group: "arab", sex: "female", years: 32, dress: "tunicHijab", is: "hurried", place: "offices",
    at: [at(SHARQ, 7, 15.5, 220)], about: "Rolled drawings under her arm, late for a site visit, laughing about it.",
    height: 161, build: { heavy: 0.2 }, face: { round: 0.9, lips: 0.6, noseWide: 0.4, smile: 0.5 }, skin: [0.32, 0.6], eyes: "hazel",
    way: "top #2b3550 ; low #3a3f47 trousers_f ; head #c3b2a2 ; shoe #e6e6e4/#d5d2ca sneakers_f", wears: ["crossbag"], not: ["handbag", "shoulderbag"],
  },
  {
    id: "it-engineer", name: "Priya", trade: "a software engineer", group: "southAsian", sex: "female", years: 28, dress: "blouse", is: "shy", place: "offices",
    at: [at(MIRQAB, 8, 17.5, 180)], about: "Headphones in on the walk from the bus, a plait down to her waist.",
    height: 156, build: { thin: 0.4 }, face: { wideEyes: 1, lips: 0.6, jaw: -0.6 }, skin: [0.6, 0.6], eyes: "dark", hair: "hair_braid",
    way: "top #c9d6cc ; low #2b2e36 ; shoe #2a1b12", wears: ["backpack", "lanyard"], not: ["handbag", "shoulderbag", "crossbag"], glasses: "glasses",
  },
  {
    id: "receptionist", name: "Rana", trade: "a receptionist", group: "arab", sex: "female", years: 26, dress: "blouse", is: "lively", place: "offices",
    at: [at(BOURSA, 7.5, 16, 160)], about: "Knows who is in, who is out and who is pretending to be out.",
    height: 163, face: { eyes: 0.9, noseUp: 0.7, mouthWide: 0.6, smile: 0.6 }, skin: [0.22, 0.2], eyes: "green", hair: "hair_wave", hairColour: "#6b4a30",
    way: "top #f0eee8/#8a5a50:print ; low #3b3e44 ; shoe #4a2f1c", wears: ["handbag_f"], not: ["shoulderbag", "crossbag"], madeUp: true,
  },
  {
    id: "bank-guard", name: "Bishnu", trade: "the guard at the bank", group: "southAsian", sex: "male", years: 29, dress: "guard", is: "steady", place: "offices",
    at: [at(SHARQ, 6, 18, 140)], about: "Stands straighter than the flagpole, and holds the door for everybody.",
    height: 162, build: { muscle: 0.6, frame: 0.3 }, face: { asian: 0.45, cheeks: 0.9, round: 0.5, noseTip: 0.4 }, skin: [0.44, 0.7], eyes: "dark", beard: "none", tile: 3,
    way: "top #cfdbe8 ; low #1e2636 ; head #1e2636 ; shoe #15120f", glasses: "none",
  },
  {
    id: "fisherman", name: "Karim", trade: "the fisherman", group: "southAsian", sex: "male", years: 52, dress: "capTee", is: "tired", place: "corniche",
    at: [at(HARBOUR, 4.5, 11)], about: "In before dawn with the catch; mends nets on the quay with a cigarette he never lights.",
    height: 167, build: { thin: 0.5, muscle: 0.6, aged: 0.3 }, face: { cheeks: 1.1, bags: 0.8, noseWide: 0.5, squint: 0.6 }, skin: [0.8, 0.3], eyes: "dark", beard: "tache", grey: 0.5,
    way: "top #7d8288 ; low #5d5a50 chinos_m ; head #2e3f5c ; shoe #1c1613 slides_m|sandals_m", glasses: "none",
  },
  {
    id: "dhow-captain", name: "Bu Salem", trade: "the old dhow captain", group: "gulf", sex: "male", years: 69, dress: "dishdashaCap", is: "easygoing", place: "corniche",
    at: [at(HARBOUR, 6, 10.5, 150), at(HARBOUR, 16, 19, 150)], about: "Dived for pearls as a boy, he says; sits on an upturned crate and watches the boats.",
    height: 170, build: { thin: 0.35, aged: 0.8, belly: 0.3 }, face: { nose: 1.3, hooded: 0.9, bags: 0.9, ears: 0.6, squint: 0.5 }, skin: [0.56, 0.8], eyes: "brown", beard: "stubble", grey: 0.95,
    way: "top #e4e1da ; head #e9e7e2 ; shoe #6a4526 sandals_m", winterWay: "top #474c42 ; head #e9e7e2 ; shoe #6a4526 sandals_m", wears: ["misbaha"], glasses: "none",
  },
  {
    id: "fish-auctioneer", name: "Mubarak", trade: "the fish auctioneer", group: "gulf", sex: "male", years: 55, dress: "dishdashaBare", is: "lively", place: "souq",
    at: [at(SOUQ_SHARQ, 5, 10), at(SOUQ_SHARQ, 16, 19)], about: "The loudest voice in the fish market, and the fastest count.",
    height: 172, build: { heavy: 0.85, belly: 0.3, frame: 0.7 }, face: { full: 0.9, mouthWide: 1.1, brow: 0.6 }, skin: [0.48, 0.7], eyes: "dark", beard: "tache", hair: "bald", grey: 0.5,
    way: "top #e2e1de ; shoe #1c1613 sandals_m", winterWay: "top #3d3a38 ; shoe #1c1613 sandals_m", glasses: "none",
  },
  {
    id: "photographer", name: "Ali", trade: "a photographer", group: "arab", sex: "male", years: 30, dress: "capTee", is: "lively", place: "corniche",
    at: [at(TOWERS, 15.5, 20)], about: "Waits every evening for the light on the Towers, and shows strangers the shot.",
    height: 180, build: { thin: 0.3 }, face: { long: 0.9, nose: 0.8, smile: 0.4 }, skin: [0.3, 0.3], eyes: "light", beard: "stubble",
    way: "top #22252b ; low #33486b jeans_m ; head #54575c ; shoe #2a2b2e/#e6e6e4 sneakers_m", wears: ["backpack", "watch_m"],
  },
  {
    id: "tourist", name: "Emma", trade: "a visitor", group: "western", sex: "female", years: 27, dress: "teeJeansF", is: "lively", place: "corniche",
    at: [at(TOWERS, 9, 12), at(MUBARAKIYA, 17, 20, 150)], about: "A map folded the wrong way, sunburnt already, delighted by everything.",
    height: 169, build: { thin: 0.2 }, face: { noseUp: 1, lips: -0.4, forehead: 0.5 }, skin: [0.08, -0.7], eyes: "blue", hair: "hair_pony", hairColour: "#ae8c58",
    way: "top #e9e7e1 ; low #5c7599 ; shoe #e6e6e4/#d5d2ca", wears: ["backpack"], not: ["handbag", "shoulderbag", "crossbag"], glasses: "shades",
  },
  // ---- Salmiya, Hawalli, Jabriya
  {
    id: "baker", name: "Hassan", trade: "the baker", group: "arab", sex: "male", years: 47, dress: "kitchen", is: "easygoing",
    at: [at(HAWALLI, 4.5, 14)], about: "Flour to the elbows by five; hands you bread too hot to hold and laughs.",
    height: 170, build: { heavy: 0.4, belly: 0.75, frame: 0.4 }, face: { round: 1.1, noseWide: 0.8, full: 0.6, smile: 0.6 }, skin: [0.42, 0.6], eyes: "brown", beard: "tache",
    way: "top #e9e7e1 ; low #5d5a50 ; head #e9e7e1 ; shoe #2a2b2e/#2a2b2e", glasses: "none",
  },
  {
    id: "pharmacist", name: "Nour", trade: "the pharmacist", group: "arab", sex: "female", years: 29, dress: "blouseHijab", is: "careful",
    at: [at(TUNIS, 9, 22)], about: "Half the street asks her before they ask a doctor.",
    height: 160, face: { eyes: 0.9, apart: 0.6, chin: -0.4 }, skin: [0.26, 0.4], eyes: "brown",
    way: "top #e8ebf0 ; low #22252c ; head #d8cdbf ; shoe #141416", wears: ["lanyard"], glasses: "glasses",
  },
  {
    id: "tailor", name: "Master Iqbal", trade: "the tailor", group: "southAsian", sex: "male", years: 60, dress: "shirt", is: "careful",
    at: [at(HAWALLI, 9, 13, 160), at(HAWALLI, 16, 21.5, 160)], about: "Measures you once with his eyes and once with the tape, and the eyes are never wrong.",
    height: 165, build: { thin: 0.45, aged: 0.5 }, face: { bags: 0.9, wideEyes: 0.6, mouthLow: 0.6 }, skin: [0.56, 0.6], eyes: "dark", beard: "trimmed", grey: 0.85, hair: "hair_crop",
    way: "top #d9cfc0 ; low #5d5a50 chinos_m ; shoe #3a2416 sandals_m", glasses: "glasses",
  },
  {
    id: "shawarma", name: "Mahmoud", trade: "the shawarma man", group: "arab", sex: "male", years: 35, dress: "kitchen", is: "hurried",
    at: [at(SALEM_MUBARAK, 11, 24)], about: "Carves, wraps and takes the next order without looking up.",
    height: 175, build: { muscle: 0.6, frame: 0.4 }, face: { jaw: 0.9, browLow: 0.8, nose: 0.5 }, skin: [0.3, 0.5], eyes: "hazel", beard: "trimmed",
    way: "top #e9e7e1 ; low #22252b ; head #e9e7e1 ; shoe #2a2b2e/#2a2b2e", glasses: "none",
  },
  {
    id: "restaurateur", name: "Georges", trade: "the restaurant owner", group: "arab", sex: "male", years: 56, dress: "shirt", is: "proud",
    at: [at(SALEM_MUBARAK, 12, 16, 160), at(SALEM_MUBARAK, 19, 24, 160)], about: "Greets regulars at the door by name and sends over something they didn't order.",
    height: 173, build: { heavy: 0.5, belly: 0.5 }, face: { nose: 0.9, brow: 0.6, mouthWide: 0.6, smile: 0.5 }, skin: [0.24, 0.3], eyes: "green", beard: "none", hair: "hair_quiff", grey: 0.8,
    way: "top #e8ebf0 ; low #2b3448 chinos_m ; shoe #4a2f1c shoes_m", wears: ["watch_m"],
  },
  {
    id: "rider", name: "Rahim", trade: "the delivery rider", group: "southAsian", sex: "male", years: 26, dress: "rider", is: "hurried",
    at: [at(SALEM_MUBARAK, 11, 15, 260), at(SALEM_MUBARAK, 18, 24.5, 260), at(HAWALLI, 15, 18, 260)], about: "Forty drops a shift, the phone strapped to his wrist, home to Sylhet next spring.",
    height: 169, build: { thin: 0.35 }, face: { long: 0.9, noseTip: 0.7, apart: 0.5 }, skin: [0.62, 0.5], eyes: "dark", beard: "trimmed",
    way: "top #e2571f/#f4f4f2 ; low #1d1f24 jeans_m ; head #e2571f ; shoe #2a2b2e/#e6e6e4", wears: ["backpack", "phone"],
  },
  {
    id: "caretaker", name: "Am Sayed", trade: "the building's caretaker", group: "arab", sex: "male", years: 61, dress: "galabeya", is: "easygoing", place: "homes",
    at: [at(SALEM_MUBARAK, 6, 22, 300)], about: "On a plastic chair by the door from morning; nothing on the street gets past him.",
    height: 169, build: { thin: 0.3, aged: 0.6, belly: 0.3 }, face: { noseWide: 0.9, lips: 0.6, bags: 0.8, african: 0.3 }, skin: [0.6, 0.6], eyes: "dark", beard: "tache", grey: 0.8,
    way: "top #6f7378 ; head #e4e0d7 ; shoe #1c1613 slides_m|sandals_m", wears: ["gahfiya"], not: ["kufi"], glasses: "none",
  },
  {
    id: "trainer", name: "Ziad", trade: "a gym trainer", group: "arab", sex: "male", years: 30, dress: "sport", is: "proud", place: "corniche",
    at: [at(MARINA, 6, 9), at(MARINA, 17, 21)], about: "Runs the seafront before work and counts everyone else's repetitions after.",
    height: 183, build: { muscle: 1, frame: 0.9 }, face: { jaw: 1.2, chin: 0.6 }, skin: [0.3, 0.5], eyes: "brown", beard: "stubble", hair: "hair_fade|hair_crop",
    way: "top #22252b ; low #2b3448 ; shoe #2a2b2e/#c8402c", wears: ["watch_m"], glasses: "none",
  },
  {
    id: "jogger", name: "Tom", trade: "a teacher out for a run", group: "western", sex: "male", years: 29, dress: "sport", is: "lively", place: "corniche",
    at: [at(SCIENTIFIC, 5, 7.5), at(SCIENTIFIC, 17, 19.5)], about: "Red in the face by the second kilometre, waves at every other runner.",
    height: 184, build: { thin: 0.3, muscle: 0.4 }, face: { long: 0.8, noseUp: 0.6, ears: 0.7 }, skin: [0.06, -0.8], eyes: "blue", beard: "stubble", hair: "hair_fringe", hairColour: "#8e4a28",
    way: "top #1f5fa0 ; low #1d1f24 ; shoe #e6e6e4/#1f5fa0", glasses: "none",
  },
  {
    id: "walker", name: "Noura", trade: "out for her evening walk", group: "gulf", sex: "female", years: 31, dress: "sportHijab", is: "lively", place: "corniche",
    at: [at(SHAAB, 17, 21), at(GREEN_ISLAND, 6, 8)], about: "Ten thousand steps along the Gulf Road, her sister on the phone the whole way.",
    height: 162, build: { heavy: 0.25 }, face: { cheeks: 0.8, eyes: 0.7, smile: 0.5 }, skin: [0.32, 0.6], eyes: "brown",
    way: "top #2c7a6e ; low #17181b ; head #22252b ; shoe #e6e6e4/#2a2b2e", wears: ["phone"],
  },
  {
    id: "teacher", name: "Maryam", trade: "the schoolteacher", group: "arab", sex: "female", years: 38, dress: "blouseHijab", is: "careful", place: "homes",
    at: [at(JABRIYA, 6.5, 14.5)], about: "Marks books on the bench at the gate, and knows three generations of some families.",
    height: 159, build: { heavy: 0.3 }, face: { round: 0.8, wideEyes: 0.7, mouthWide: 0.5, smile: 0.4 }, skin: [0.3, 0.5], eyes: "brown",
    way: "top #cfdbe8 ; low #1e2636 ; head #394a5c ; shoe #2a1b12", wears: ["shoulderbag_f", "lanyard"], not: ["handbag", "crossbag"], glasses: "glasses",
  },
  {
    id: "nurse", name: "Liza", trade: "a nurse", group: "seAsian", sex: "female", years: 34, dress: "scrubsF", is: "lively", place: "offices",
    at: [at(JABRIYA, 6, 8, 260), at(JABRIYA, 18.5, 20.5, 260)], about: "Twelve-hour shifts, and still the one who organises everybody's birthday.",
    height: 153, face: { round: 0.8, noseUp: 0.6, smile: 0.7 }, skin: [0.36, 0.7], eyes: "dark", hair: "hair_bun",
    way: "top #2f8a8a ; low #2f8a8a ; shoe #e6e6e4/#d5d2ca", wears: ["lanyard", "watch_f"],
  },
  {
    id: "nurse-2", name: "Anitha", trade: "a head nurse", group: "southAsian", sex: "female", years: 43, dress: "scrubsF", is: "steady", place: "offices",
    at: [at(FARWANIYA, 6, 8.5, 260), at(FARWANIYA, 14, 16, 260)], about: "Twenty years on the wards; the young doctors ask her first.",
    height: 157, build: { heavy: 0.4, belly: 0.2 }, face: { wideEyes: 0.9, noseTip: 0.6, lips: 0.5 }, skin: [0.64, 0.6], eyes: "dark", hair: "hair_bun", grey: 0.15,
    way: "top #3f6fa8 ; low #3f6fa8 ; shoe #e6e6e4/#8b8f94", wears: ["lanyard"], glasses: "glasses",
  },
  // ---- the malls
  {
    id: "mall-guard", name: "Samuel", trade: "the guard at the mall", group: "african", sex: "male", years: 31, dress: "guard", is: "steady", place: "mall",
    at: [at(AVENUES, 9, 23)], about: "Tall enough to see over the whole atrium, and gentle with lost children.",
    height: 190, build: { muscle: 0.7, frame: 0.6 }, face: { african: 0.9, jaw: 0.8, noseWide: 0.5, forehead: 0.5 }, skin: [0.9, 0], eyes: "dark", beard: "none", hair: "hair_tight|hair_curls",
    way: "top #e8ebf0 ; low #22252c ; head #22252c ; shoe #15120f", glasses: "none",
  },
  {
    id: "barista", name: "Jun", trade: "the barista", group: "seAsian", sex: "male", years: 24, dress: "retail", is: "lively", place: "mall",
    at: [at(AVENUES, 8, 17, 200)], about: "Remembers your order from last month and draws a leaf in the foam.",
    height: 165, build: { thin: 0.4 }, face: { asian: 0.8, mouthWide: 0.8, smile: 0.7 }, skin: [0.34, 0.8], eyes: "dark", beard: "none", hair: "hair_fringe", tile: 3,
    way: "top #22252b ; low #1d1f24 ; shoe #2a2b2e/#e6e6e4 sneakers_m", glasses: "none",
  },
  {
    id: "shop-assistant", name: "Grace", trade: "a shop assistant", group: "seAsian", sex: "female", years: 30, dress: "blouse", is: "shy", place: "mall",
    at: [at(MARINA, 10, 22)], about: "Folds the same shelf of shirts all day and sings under her breath.",
    height: 152, face: { asian: 0.7, cheeks: 0.8, lips: 0.4 }, skin: [0.38, 0.8], eyes: "dark", hair: "hair_pony", tile: 2,
    way: "top #22252b ; low #22252c ; shoe #141416", wears: ["lanyard"], not: ["handbag", "shoulderbag", "crossbag"],
  },
  {
    id: "shopper", name: "Dana", trade: "out with her friends", group: "gulf", sex: "female", years: 23, dress: "abayaOpen", is: "lively", place: "mall",
    at: [at(AVENUES, 17, 23.5), at(MARINA, 13.5, 16.5, 160)], about: "Never without an iced coffee and three shopping bags.",
    height: 165, build: { thin: 0.3 }, face: { eyes: 1.1, lips: 0.7, pointed: 0.6 }, skin: [0.26, 0.4], eyes: "hazel",
    way: "over #29292d ; head #54484a ; top #e9e7e1 ; low #48618a ; shoe #e6e6e4/#d5d2ca sneakers_f", wears: ["handbag_f", "phone"], not: ["shoulderbag", "crossbag"], madeUp: true,
  },
  {
    id: "student-m", name: "Abdullah", trade: "a student", group: "gulf", sex: "male", years: 19, dress: "capTee", is: "shy", place: "mall",
    at: [at(MARINA, 17, 23), at(CAMPUS, 8, 14, 200)], about: "All elbows and trainers, and already taller than his father.",
    height: 186, build: { thin: 0.7, frame: -0.3 }, face: { long: 1, ears: 0.8, chin: -0.4 }, skin: [0.36, 0.7], eyes: "dark", beard: "stubble",
    way: "top #e9e7e1 ; low #22293a jeans_m ; head #22252b ; shoe #e6e6e4/#2a2b2e sneakers_m", wears: ["backpack"], glasses: "none",
  },
  {
    id: "student-f", name: "Fatima", trade: "a student", group: "gulf", sex: "female", years: 20, dress: "abayaColour", is: "hurried",
    at: [at(CAMPUS, 7.5, 15)], about: "Runs between lectures with her notes in her arms and her bag sliding off her shoulder.",
    height: 158, face: { wideEyes: 0.9, round: 0.6, smile: 0.4 }, skin: [0.34, 0.6], eyes: "brown",
    way: "over #3d4a44/#c9b48a ; head #c3b2a2 ; shoe #e6e6e4/#d5d2ca sneakers_f", wears: ["backpack"], not: ["handbag", "shoulderbag", "crossbag"], glasses: "glasses",
  },
  {
    id: "professor", name: "Dr Nabil", trade: "the professor", group: "arab", sex: "male", years: 58, dress: "suit", is: "easygoing",
    at: [at(CAMPUS, 8, 15, 180)], about: "Chalk on his sleeve, a paper in every pocket, and no idea where he parked.",
    height: 171, build: { belly: 0.5, aged: 0.4 }, face: { forehead: 1.1, nose: 0.6, bags: 0.6, smile: 0.4 }, skin: [0.22, 0.2], eyes: "grey", beard: "goatee", hair: "hair_b", grey: 0.85,
    way: "over #3a332e ; low #3a332e ; top #ece6d8 ; trim #4a5236 ; shoe #4a2f1c oxford_m|shoes_m", wears: ["pen"], glasses: "glasses",
  },
  // ---- the works: Shuwaikh, the port, the Friday market
  {
    id: "mechanic", name: "Sajid", trade: "the mechanic", group: "southAsian", sex: "male", years: 44, dress: "coverall", is: "steady", place: "works",
    at: [at(SHUWAIKH, 7, 13), at(SHUWAIKH, 15.5, 20)], about: "Diagnoses an engine by ear from across the yard and wipes his hands before he shakes yours.",
    height: 172, build: { heavy: 0.35, muscle: 0.7, frame: 0.6 }, face: { brow: 0.9, jaw: 0.8, nose: 0.6 }, skin: [0.54, 0.5], eyes: "brown", beard: "tache",
    way: "top #2b4a78 ; head #2b3448 ; shoe #15120f", not: ["hardhat"], wears: ["cap_m"], glasses: "none",
  },
  {
    id: "car-washer", name: "Dawit", trade: "at the car wash", group: "african", sex: "male", years: 25, dress: "attendant", is: "lively", place: "works",
    at: [at(SHUWAIKH, 8, 21, 240)], about: "Sings while he works and leaves every windscreen without a streak.",
    height: 178, build: { thin: 0.6 }, face: { african: 0.6, long: 0.9, cheeks: 0.7, forehead: 0.6, smile: 0.6 }, skin: [0.78, 0.2], eyes: "dark", beard: "none",
    way: "top #1f5fa0/#f0f0ee ; low #2b3448 ; head #1f5fa0 ; shoe #15120f", glasses: "none",
  },
  {
    id: "foreman", name: "Abu Ali", trade: "the site foreman", group: "arab", sex: "male", years: 52, dress: "hiVis", is: "hurried", place: "works",
    at: [at(PORT, 5.5, 15)], about: "A radio in one hand, plans in the other, shouting cheerfully at a crane.",
    height: 172, build: { heavy: 0.5, belly: 0.6, frame: 0.5 }, face: { noseWide: 0.8, brow: 0.7, mouthWide: 0.6, frown: 0.4 }, skin: [0.44, 0.6], eyes: "brown", beard: "tache", grey: 0.5,
    way: "top #7f8a94 ; low #3a3f47 chinos_m ; over #c6e01c/#d9dcde ; head #f0f0ee ; shoe #2a1b12", not: ["cap_m"], wears: ["hardhat_m"], glasses: "shades",
  },
  {
    id: "scaffolder", name: "Kwame", trade: "a scaffolder", group: "african", sex: "male", years: 34, dress: "hiVis", is: "steady", place: "works",
    at: [at(PORT, 5.5, 15, 200)], about: "Walks a plank four floors up as if it were a pavement.",
    height: 181, build: { muscle: 0.9, frame: 0.7 }, face: { african: 1, noseWide: 0.6, lips: 0.6, jaw: 0.6 }, skin: [0.94, -0.1], eyes: "dark", beard: "goatee",
    way: "top #2b3448 ; low #2a3a58 jeans_m ; over #ff6a1a/#d9dcde ; head #e8c22a ; shoe #1a1a1c", not: ["cap_m"], wears: ["hardhat_m"], glasses: "none",
  },
  {
    id: "labourer", name: "Selvam", trade: "a labourer", group: "southAsian", sex: "male", years: 29, dress: "coverall", is: "tired", place: "works",
    at: [at(SHUWAIKH, 5, 12, 300), at(SHUWAIKH, 15, 18, 300)], about: "Sits in the shade of the wall at noon with his lunch tin and a phone full of pictures of his son.",
    height: 163, build: { thin: 0.7, muscle: 0.5 }, face: { noseTip: 0.8, lips: 0.7, wideEyes: 0.5, african: 0.2 }, skin: [0.84, 0.3], eyes: "dark", beard: "tache",
    way: "top #b5562a ; head #f0f0ee ; shoe #15120f", glasses: "none",
  },
  {
    id: "market-trader", name: "Hadi", trade: "a trader at the Friday market", group: "arab", sex: "male", years: 43, dress: "polo", is: "lively", place: "souq",
    at: [at(FRIDAY_MARKET, 8, 13), at(FRIDAY_MARKET, 16, 22)], about: "Sells carpets, heaters, birdcages, whatever came in; every price is 'for you only'.",
    height: 168, build: { heavy: 0.6, belly: 0.5, frame: 0.5 }, face: { round: 0.9, browLow: 0.6, mouthWide: 0.7, smile: 0.5 }, skin: [0.34, 0.5], eyes: "brown", beard: "stubble",
    way: "top #39523e ; low #5d5a50 chinos_m ; shoe #3a2416 sandals_m",
  },
  {
    id: "market-woman", name: "Umm Mishal", trade: "selling at the Friday market", group: "gulf", sex: "female", years: 63, dress: "niqab", is: "proud", place: "souq",
    at: [at(FRIDAY_MARKET, 8, 12.5, 160), at(FRIDAY_MARKET, 16, 21, 160)], about: "Sits behind her baskets of dried yoghurt and ghee, and wins every argument about the price.",
    height: 154, build: { heavy: 0.5, belly: 0.3, aged: 0.6 }, skin: [0.5, 0.8], eyes: "dark",
    way: "over #242426 ; head #242426 ; shoe #141416 flats_f", not: ["handbag", "shoulderbag", "crossbag"],
  },
  {
    id: "bird-seller", name: "Naseer", trade: "the bird seller", group: "southAsian", sex: "male", years: 37, dress: "kameez", is: "shy", place: "souq",
    at: [at(FRIDAY_MARKET, 7.5, 13, 220), at(FRIDAY_MARKET, 16, 20, 220)], about: "Speaks more to his pigeons than to his customers.",
    height: 174, build: { thin: 0.5 }, face: { nose: 1.1, long: 0.7, cheeks: 0.6 }, skin: [0.4, 0.4], eyes: "green", beard: "full", hair: "hair_curls",
    way: "top #5d5a50 ; low #5d5a50 ; shoe #6a4526", glasses: "none",
  },
  // ---- Farwaniya, Jleeb, Khaitan, the airport
  {
    id: "barber", name: "Murat", trade: "the barber", group: "arab", sex: "male", years: 34, dress: "shirt", is: "proud",
    at: [at(FARWANIYA, 10, 23)], about: "His own hair is his shop sign; smokes in the doorway between customers.",
    height: 176, build: { muscle: 0.4 }, face: { jaw: 0.9, brow: 0.6, noseUp: -0.6 }, skin: [0.26, 0.3], eyes: "hazel", beard: "trimmed", hair: "hair_quiff",
    way: "top #22252b ; low #1d1f26 jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m", wears: ["watch_m"], glasses: "none",
  },
  {
    id: "grocer", name: "Kareem", trade: "the grocer", group: "southAsian", sex: "male", years: 42, dress: "shirt", is: "easygoing",
    at: [at(JLEEB, 6, 24)], about: "Keeps a ledger of who owes what, and never asks for it.",
    height: 168, build: { belly: 0.7, heavy: 0.2 }, face: { round: 0.9, lips: 0.6, noseTip: 0.6, smile: 0.5 }, skin: [0.7, 0.5], eyes: "dark", beard: "tache", hair: "hair_curls",
    way: "top #5a7192/#f2f2ef:plaid ; low #5d5a50 chinos_m ; shoe #1c1613 slides_m|sandals_m",
  },
  {
    id: "mother", name: "Sana", trade: "a mother, with the shopping", group: "southAsian", sex: "female", years: 33, dress: "salwar", is: "hurried",
    at: [at(FARWANIYA, 16, 21, 220), at(KHAITAN, 9, 12)], about: "Two bags in each hand, home before the school bus.",
    height: 158, build: { heavy: 0.3 }, face: { nose: 0.7, wideEyes: 0.8, long: 0.5 }, skin: [0.46, 0.6], eyes: "brown", hair: "hair_braid",
    way: "top #2c7a6e ; low #efe8d8 ; over #c0602a/#e8d9a8 ; shoe #2a1b12", madeUp: false,
  },
  {
    id: "waiter", name: "Santosh", trade: "a waiter", group: "southAsian", sex: "male", years: 22, dress: "retail", is: "shy",
    at: [at(KHAITAN, 11, 24)], about: "Six months in the country, learning Arabic from the regulars one order at a time.",
    height: 164, build: { thin: 0.5 }, face: { asian: 0.4, round: 0.7, eyes: -0.5, cheeks: 0.6 }, skin: [0.46, 0.7], eyes: "dark", beard: "none", hair: "hair_fringe", tile: 3,
    way: "top #22252b ; low #1d1f24 ; shoe #15120f shoes_m", glasses: "none",
  },
  {
    id: "porter", name: "Sunil", trade: "a porter at the airport", group: "southAsian", sex: "male", years: 36, dress: "retail", is: "steady",
    at: [at(AIRPORT, 0, 24, 300)], about: "Can tell from the luggage which flight you came on.",
    height: 170, build: { muscle: 0.5, frame: 0.3 }, face: { jaw: 0.8, noseWide: 0.6, apart: 0.5 }, skin: [0.6, 0.5], eyes: "dark", beard: "stubble",
    way: "top #2e3f5c ; low #23262d ; shoe #2a2b2e/#2a2b2e sneakers_m",
  },
  {
    id: "traveller", name: "Hessa", trade: "seeing her son off", group: "gulf", sex: "female", years: 49, dress: "abaya", is: "tired",
    at: [at(AIRPORT, 5, 9, 260), at(AIRPORT, 19, 23, 260)], about: "At departures an hour early with a bag of food he will not be allowed to carry on.",
    height: 160, build: { heavy: 0.5, belly: 0.3 }, face: { bags: 0.8, round: 0.6, frown: 0.3 }, skin: [0.4, 0.6], eyes: "dark",
    way: "over #2c2c31 ; head #26262a ; shoe #141416 flats_f", wears: ["handbag_f"], not: ["shoulderbag", "crossbag"],
  },
  // ---- the suburbs
  {
    id: "elder", name: "Abu Nasser", trade: "an elder, off to the diwaniya", group: "gulf", sex: "male", years: 71, dress: "dishdashaShemagh", is: "proud", place: "homes",
    at: [at(KAIFAN, 16.5, 23)], about: "Walks to the diwaniya at the same minute every evening; the neighbourhood sets its clocks by him.",
    height: 173, build: { belly: 0.6, aged: 0.8, frame: 0.2 }, face: { nose: 1.2, brow: 0.8, bags: 0.8, jaw: 0.5 }, skin: [0.42, 0.7], eyes: "brown", beard: "trimmed", grey: 1,
    way: "top #d6d0c1 ; head #e8e5e0/#9a1b20:shemagh ; gear #1c1c1e ; shoe #2a1b12 oxford_m|shoes_m", winterWay: "top #23283a ; head #e8e5e0/#9a1b20:shemagh ; gear #1c1c1e ; shoe #2a1b12 oxford_m|shoes_m", wears: ["misbaha", "watch_m", "bisht"], glasses: "glasses",
  },
  {
    id: "nanny", name: "Marites", trade: "a nanny", group: "seAsian", sex: "female", years: 45, dress: "uniformF", is: "steady", place: "homes",
    at: [at(MISHREF, 16, 19.5), at(MISHREF, 7, 8.5)], about: "Has raised three of the family's children and is halfway through the fourth.",
    height: 151, build: { heavy: 0.35, belly: 0.2 }, face: { asian: 0.7, round: 0.9, noseWide: 0.5, smile: 0.5 }, skin: [0.4, 0.8], eyes: "dark", hair: "hair_bun", grey: 0.2, tile: 1,
    way: "top #9ab8c8 ; low #9ab8c8 ; shoe #e6e6e4/#d5d2ca sneakers_f", not: ["handbag", "shoulderbag", "crossbag"],
  },
  {
    id: "housekeeper", name: "Tigist", trade: "a housekeeper", group: "african", sex: "female", years: 27, dress: "uniformHijab", is: "shy", place: "homes",
    at: [at(SURRA, 7, 11), at(SURRA, 16, 18)], about: "Walks to the co-op with the list in her hand and her eyes on the pavement.",
    height: 163, build: { thin: 0.5 }, face: { african: 0.55, long: 0.9, cheeks: 0.9, eyes: 0.6 }, skin: [0.72, 0.3], eyes: "dark",
    way: "top #c8a8b0 ; low #c8a8b0 ; head #d8cdbf ; shoe #141416 flats_f", not: ["handbag", "shoulderbag", "crossbag"],
  },
  {
    id: "driver", name: "Rajan", trade: "the family's driver", group: "southAsian", sex: "male", years: 49, dress: "shirt", is: "careful", place: "homes",
    at: [at(QORTUBA, 6.5, 9), at(QORTUBA, 13, 16)], about: "Polishes the car while he waits, and has never once been late for the school run.",
    height: 167, build: { belly: 0.4 }, face: { noseTip: 0.9, bags: 0.6, mouthLow: 0.5 }, skin: [0.66, 0.5], eyes: "dark", beard: "tache", hair: "hair_b", grey: 0.4,
    way: "top #aebfd2 ; low #2b3448 chinos_m ; shoe #15120f shoes_m", glasses: "shades",
  },
  {
    id: "retired-teacher", name: "Abu Yaqoub", trade: "a retired headmaster", group: "gulf", sex: "male", years: 64, dress: "dishdashaBare", is: "careful", place: "homes",
    at: [at(RUMAITHIYA, 6, 8.5), at(RUMAITHIYA, 17, 19.5)], about: "Walks four times round the park each morning correcting the grammar on the signs.",
    height: 169, build: { thin: 0.3, aged: 0.6 }, face: { forehead: 0.9, long: 0.7, bags: 0.6, press: 0.4 }, skin: [0.36, 0.5], eyes: "brown", beard: "tache", hair: "hair_b", grey: 0.9,
    way: "top #e6e4de ; shoe #3a2416 sandals_m", winterWay: "top #6f7378 ; shoe #2a1b12 shoes_m", glasses: "glasses", wears: ["cane", "watch_m"],
  },
  {
    id: "school-teacher-w", name: "Sarah", trade: "a teacher at the English school", group: "western", sex: "female", years: 35, dress: "dress", is: "hurried", place: "homes",
    at: [at(SALWA, 6.5, 15)], about: "A tote bag of exercise books, a lanyard of keys, and always running for the bell.",
    height: 170, build: { thin: 0.2 }, face: { long: 0.7, noseUp: 0.6, lips: -0.5, forehead: 0.4 }, skin: [0.1, -0.6], eyes: "grey", hair: "hair_bob", hairColour: "#86653d",
    way: "top #2f5a60 ; shoe #2a1b12 flats_f", wears: ["shoulderbag_f", "lanyard"], not: ["handbag", "crossbag"], glasses: "glasses",
  },
  {
    id: "grandmother-saree", name: "Lakshmi", trade: "a grandmother, visiting", group: "southAsian", sex: "female", years: 65, dress: "saree", is: "easygoing",
    at: [at(SALEM_MUBARAK, 9.5, 12, 320), at(MAHBOULA, 17, 20, 240)], about: "Here for the winter to see the grandchildren; feeds the cats in the car park.",
    height: 150, build: { heavy: 0.4, belly: 0.4, aged: 0.6 }, face: { round: 0.8, noseTip: 0.8, bags: 0.6, smile: 0.5 }, skin: [0.62, 0.6], eyes: "dark", hair: "hair_bun", grey: 0.8,
    way: "over #2f6a8a/#e8c96a ; top #2f6a8a ; shoe #2a1b12", glasses: "glasses", madeUp: false,
  },
  {
    id: "sweets-maker", name: "Abu Omar", trade: "the sweets maker", group: "arab", sex: "male", years: 60, dress: "kitchen", is: "steady",
    at: [at(TUNIS, 8, 23, 180)], about: "Kunafa off the tray at six every evening; the queue starts at half past five.",
    height: 167, build: { heavy: 0.5, belly: 0.6, aged: 0.4 }, face: { nose: 0.9, round: 0.6, hooded: 0.7 }, skin: [0.28, 0.3], eyes: "hazel", beard: "tache", grey: 0.9,
    way: "top #e4e1da ; low #5d5a50 ; head #e4e1da ; shoe #2a1b12", glasses: "none",
  },
  {
    id: "cook", name: "Antonio", trade: "a cook", group: "seAsian", sex: "male", years: 40, dress: "kitchen", is: "hurried",
    at: [at(MARINA, 10, 23, 200)], about: "Out by the back door for five minutes of air between the lunch rush and the dinner one.",
    height: 163, build: { heavy: 0.3, belly: 0.4 }, face: { asian: 0.65, noseWide: 0.7, jaw: 0.5 }, skin: [0.44, 0.8], eyes: "dark", beard: "goatee", tile: 3,
    way: "top #e9e7e1 ; low #3a3f47/#e9e7e1:check ; head #e9e7e1 ; shoe #15120f", glasses: "none",
  },
  {
    id: "musician", name: "Rico", trade: "plays in a hotel band", group: "seAsian", sex: "male", years: 33, dress: "teeJeans", is: "easygoing",
    at: [at(SALEM_MUBARAK, 15, 19, 240)], about: "A guitar case on his back in the afternoon, a white jacket by nine.",
    height: 167, face: { asian: 0.6, lips: 0.5, mouthWide: 0.6, smile: 0.5 }, skin: [0.4, 0.8], eyes: "dark", beard: "stubble", hair: "hair_quiff", tile: 3,
    way: "top #22252b ; low #22293a jeans_m ; shoe #e6e6e4/#2a2b2e sneakers_m", wears: ["backpack"],
  },
  {
    id: "shop-worker", name: "Siti", trade: "works in a shop at the souq", group: "seAsian", sex: "female", years: 25, dress: "uniformHijab", is: "lively", place: "souq",
    at: [at(SOUQ_SHARQ, 10, 22, 160)], about: "Sends a voice message home in every break, laughing through all of it.",
    height: 158, build: { thin: 0.35 }, face: { asian: 0.6, cheeks: 0.9, wideEyes: 0.5, smile: 0.7 }, skin: [0.5, 0.8], eyes: "dark", tile: 2,
    way: "top #a8a8c8 ; low #a8a8c8 ; head #d8cdbf ; shoe #141416 flats_f",
  },
  // ---- the south: Fahaheel, Ahmadi, Mahboula
  {
    id: "grandmother-fahaheel", name: "Umm Saad", trade: "a grandmother, at the souq", group: "gulf", sex: "female", years: 72, dress: "niqab", is: "careful", place: "souq",
    at: [at(FAHAHEEL, 8, 11.5), at(FAHAHEEL, 16.5, 20)], about: "Presses every melon before she buys one, with her grandson carrying the bags.",
    height: 150, build: { thin: 0.3, aged: 0.9 }, skin: [0.48, 0.8], eyes: "dark",
    way: "over #26262a ; head #26262a ; shoe #141416 flats_f", wears: ["cane"], not: ["handbag", "shoulderbag", "crossbag"],
  },
  {
    id: "fishmonger", name: "Ibrahim", trade: "the fishmonger", group: "arab", sex: "male", years: 45, dress: "teeJeans", is: "lively", place: "souq",
    at: [at(FAHAHEEL, 5.5, 12, 160), at(FAHAHEEL, 16, 20, 160)], about: "Holds up a hamour by the gills like a trophy and names its price to the whole market.",
    height: 171, build: { heavy: 0.4, muscle: 0.5, frame: 0.6 }, face: { noseWide: 0.8, lips: 0.6, brow: 0.5, african: 0.25 }, skin: [0.56, 0.6], eyes: "dark", beard: "stubble", hair: "shaved",
    way: "top #1f4d4a ; low #1d1f26 jeans_m ; shoe #1c1613 slides_m|sandals_m",
  },
  {
    id: "oil-engineer", name: "James", trade: "a drilling engineer", group: "western", sex: "male", years: 48, dress: "hiVis", is: "steady", place: "works",
    at: [at(AHMADI, 5.5, 16)], about: "Twenty years in the oilfields of four countries; drinks his tea the local way now.",
    height: 182, build: { heavy: 0.4, belly: 0.4, frame: 0.5 }, face: { nose: 0.7, jaw: 0.7, squint: 0.6 }, skin: [0.14, -0.5], eyes: "blue", beard: "trimmed", hairColour: "#86653d", grey: 0.5,
    way: "top #5c6166 ; low #6f6250 chinos_m ; over #ff6a1a/#d9dcde ; head #f0f0ee ; shoe #2a1b12", not: ["cap_m"], wears: ["hardhat_m"], glasses: "shades",
  },
  {
    id: "oil-worker", name: "Ramesh", trade: "a rig hand", group: "southAsian", sex: "male", years: 33, dress: "coverall", is: "tired", place: "works",
    at: [at(AHMADI, 5, 17, 220)], about: "Off the night shift with his helmet under his arm, counting the days to his leave.",
    height: 170, build: { muscle: 0.7, frame: 0.4 }, face: { jaw: 0.7, wideEyes: 0.6, bags: 0.6 }, skin: [0.62, 0.5], eyes: "dark", beard: "stubble",
    way: "top #b5562a ; head #f0f0ee ; shoe #15120f", not: ["cap_m"], wears: ["hardhat_m"], glasses: "none",
  },
  {
    id: "fuel-attendant", name: "Arif", trade: "at the fuel station", group: "southAsian", sex: "male", years: 27, dress: "attendant", is: "easygoing", place: "works",
    at: [at(MAHBOULA, 0, 24, 280)], about: "Cleans your windscreen whether you ask or not, and salutes when you leave.",
    height: 168, build: { thin: 0.4 }, face: { mouthWide: 0.8, eyes: 0.6, smile: 0.6 }, skin: [0.6, 0.5], eyes: "dark", beard: "trimmed",
    way: "top #1f7a4a/#e8c22a:hoops ; low #23262d ; head #1f7a4a ; shoe #2a2b2e/#2a2b2e", glasses: "none",
  },
  {
    id: "kout-family-man", name: "Khaled", trade: "out with the family", group: "gulf", sex: "male", years: 37, dress: "dishdashaBare", is: "easygoing", place: "mall",
    at: [at(KOUT, 17, 23)], about: "A child on his shoulders and another holding his sleeve, in no hurry at all.",
    height: 176, build: { heavy: 0.45, belly: 0.5, frame: 0.4 }, face: { round: 0.8, eyes: 0.6, smile: 0.6 }, skin: [0.38, 0.7], eyes: "brown", beard: "trimmed", hair: "hair_crop",
    way: "top #e7e6e3 ; shoe #3a2416 sandals_m", winterWay: "top #2d3440 ; shoe #3a2416 sandals_m", wears: ["watch_m"],
  },
  // ---- the desert and the farms
  {
    id: "falconer", name: "Hamad", trade: "the falconer", group: "gulf", sex: "male", years: 45, dress: "dishdashaShemagh", is: "proud",
    at: [at(KABD, 5.5, 9, 600), at(KABD, 15.5, 18.5, 600)], about: "Out past the last road with his bird on his fist, as his grandfather was.",
    height: 177, build: { thin: 0.3, muscle: 0.3 }, face: { nose: 1.3, cheeks: 0.8, hooded: 0.6, squint: 0.6 }, skin: [0.52, 0.8], eyes: "brown", beard: "trimmed",
    way: "top #d6d0c1 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #3a2416 sandals_m", winterWay: "top #5a4636 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #3a2416 sandals_m", glasses: "none",
  },
  {
    id: "herder", name: "Idris", trade: "the camel herder", group: "african", sex: "male", years: 39, dress: "galabeya", is: "steady",
    at: [at(KABD, 5, 19, 800)], about: "Knows each of two hundred camels by its face.",
    height: 184, build: { thin: 0.7, frame: -0.2 }, face: { african: 0.6, long: 1, cheeks: 0.8, forehead: 0.5 }, skin: [0.86, 0.2], eyes: "dark", beard: "stubble",
    way: "top #e4e1da ; head #e4e0d7 ; shoe #3a2416 sandals_m", glasses: "none",
  },
  {
    id: "farmer", name: "Shafiq", trade: "a farm hand", group: "southAsian", sex: "male", years: 36, dress: "capTee", is: "steady", place: "works",
    at: [at(WAFRA, 5, 11, 800), at(WAFRA, 15, 18.5, 800)], about: "Grows tomatoes in the desert and thinks nothing of it.",
    height: 165, build: { thin: 0.5, muscle: 0.5 }, face: { cheeks: 0.8, lips: 0.6, noseWide: 0.5 }, skin: [0.76, 0.4], eyes: "dark", beard: "tache",
    way: "top #39523e ; low #6f6250 chinos_m ; head #c7bfae ; shoe #1c1613 slides_m|sandals_m", glasses: "none",
  },
  // ---- Jahra
  {
    id: "beads", name: "Abu Fahad", trade: "the old man with the prayer beads", group: "gulf", sex: "male", years: 74, dress: "dishdashaShemagh", is: "easygoing", place: "mosque",
    at: [at(JAHRA, 4.5, 8), at(JAHRA, 15, 20.5)], about: "On the bench outside the mosque between prayers, beads clicking, a greeting for every passer-by.",
    height: 168, build: { thin: 0.5, aged: 0.9, frame: -0.2 }, face: { nose: 1.2, hooded: 0.9, bags: 1, ears: 0.7, smile: 0.4 }, skin: [0.54, 0.8], eyes: "brown", beard: "full", grey: 1,
    way: "top #dcd7c9 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #3a2416 sandals_m", winterWay: "top #7b6a55 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #3a2416 sandals_m", wears: ["misbaha", "cane"], glasses: "none",
  },
  {
    id: "jahra-shepherd-son", name: "Mishal", trade: "sells sheep at the market", group: "gulf", sex: "male", years: 27, dress: "dishdashaShemagh", is: "shy", place: "souq",
    at: [at(JAHRA, 6, 11, 260), at(JAHRA, 16, 19, 260)], about: "Raised between the city and the desert, happier with the animals than the buyers.",
    height: 174, build: { thin: 0.45 }, face: { long: 0.8, nose: 0.9, chin: 0.5 }, skin: [0.5, 0.8], eyes: "dark", beard: "strap",
    way: "top #e0dccf ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #6a4526 sandals_m", winterWay: "top #474c42 ; head #e8e5e0/#98161e:shemagh ; gear #1c1c1e ; shoe #6a4526 sandals_m", glasses: "none",
  },
  {
    id: "jahra-baker-w", name: "Umm Ahmad", trade: "bakes flatbread to sell", group: "arab", sex: "female", years: 52, dress: "daraa", is: "lively", place: "souq",
    at: [at(JAHRA, 6, 12, 200)], about: "Slaps dough on the hot dome and talks to four customers at once.",
    height: 156, build: { heavy: 0.6, belly: 0.4, frame: 0.4 }, face: { round: 0.9, mouthWide: 0.7, smile: 0.6 }, skin: [0.36, 0.6], eyes: "brown",
    way: "top #8a4a2a/#e8c96a:print ; head #54484a ; shoe #2a1b16", not: ["handbag", "shoulderbag", "crossbag"],
  },
  // ---- Dasma, the park
  {
    id: "chess-player", name: "Abu Hani", trade: "plays backgammon in the park", group: "arab", sex: "male", years: 67, dress: "sweater", is: "easygoing", place: "corniche",
    at: [at(DASMA, 16, 22)], about: "Has not lost a game since March, he says, to anyone who will listen.",
    height: 170, build: { belly: 0.6, aged: 0.6 }, face: { nose: 1, bags: 0.8, ears: 0.6, smile: 0.4 }, skin: [0.3, 0.3], eyes: "light", beard: "tache", hair: "bald", grey: 0.9,
    way: "top #5d5a50 ; low #8c7a5e chinos_m ; shoe #4a2f1c shoes_m", glasses: "glasses", wears: ["misbaha"],
  },
];

const BY_ID = new Map(CAST.map(m => [m.id, m]));
const seeds = new Map<string, number>();

/** the seed one of them is made from: theirs alone, and one that makes them the sort of person they're said to be */
export function castSeed(m: Member): number {
  let s = seeds.get(m.id);
  if (s === undefined) {
    let h = 0x811c9dc5;
    for (let i = 0; i < m.id.length; i++) h = Math.imul(h ^ m.id.charCodeAt(i), 0x01000193) >>> 0;
    s = h >>> 1;
    for (let k = 0; k < 4000 && personaOf(s, { age: ageOf(m.years) }).kind !== m.is; k++) s = (Math.imul(s + k + 1, 0x2c1b3c6d) >>> 1) >>> 0;
    seeds.set(m.id, s);
  }
  return s;
}

/** One of the people with names, as they are (dressed for the season `where` says); null: nobody by that name. */
export function castPerson(id: string, where: Where = {}): BodyParams | null {
  const m = BY_ID.get(id);
  if (!m) return null;
  const p = personWith(castSeed(m), { dress: m.dress, group: m.group, sex: m.sex, years: m.years, place: m.place ?? where.place, winter: where.winter }, m);
  p.look.wear!.cast = id;
  return p;
}

/** Is one of them about at this hour (0 … 24), at this spot of theirs? */
export const castOut = (s: Spot, hour: number): boolean => {
  const h = ((hour % 24) + 24) % 24, to = s[3] > 24 ? s[3] - 24 : s[3];
  return s[2] <= s[3] && s[3] <= 24 ? h >= s[2] && h < s[3] : h >= s[2] || h < to;
};

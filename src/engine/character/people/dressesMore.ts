import type { Dress } from "./dresses";
import type { Place } from "./look";

/**
 * More ways to dress: everyday clothes in other cuts (a shirt worn open, a hoodie, a jacket, a tracksuit, a
 * cardigan, long blouses and skirts, a shirt dress). Each names the pieces it needs; dresses.ts lists them
 * with its own, and MORE_MIX says where they're worn.
 */

const SCARF = ["#28282c", "#c3b2a2", "#54484a", "#d8cdbf", "#394a5c", "#8f7d72", "#6d5160", "#8a8f8e", "#4b5a4c", "#7a4a4a"] as const;
const withScarf = (ways: readonly string[]): string[] => ways.map((w, i) => `${w} ; head ${SCARF[(i * 3 + 1) % SCARF.length]!}`);

const OPEN_SHIRTS = [
  "over #7a8aa0 ; top #e9e7e1 ; low #33486b jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
  "over #8a3a30/#22252b:plaid ; top #22252b ; low #22293a jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m",
  "over #39523e/#c7bfae:check ; top #e9e7e1 ; low #b3a283 chinos_m ; shoe #6b4a2e shoes_m",
  "over #48618a ; top #7d8288 ; low #23262d chinos_m ; shoe #e6e6e4/#8b8f94 sneakers_m",
  "over #d9cfc0 ; top #2e3f5c ; low #5d5a50 jeans_m_loose ; shoe #3a2416 sandals_m",
  "over #2e3f5c/#a23c2e:plaid ; top #c7bfae ; low #48618a jeans_m_loose ; shoe #d5d2ca/#8b8f94 sneakers_m",
  "over #5d5a50 ; top #e9e7e1/#2e3f5c:hoops ; low #1d1f26 jeans_m ; shoe #2a2b2e/#2a2b2e sneakers_m",
  "over #e8ebf0/#5a7192:stripes ; top #e9e7e1 ; low #8c7a5e chinos_m ; shoe #4a2f1c shoes_m",
] as const;
const HOODIES = [
  "top #7d8288:melange ; low #22293a jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m", "top #22252b ; low #5c7599 jeans_m_loose ; shoe #2a2b2e/#e6e6e4 sneakers_m",
  "top #2e3f5c ; low #b3a283 chinos_m ; shoe #e6e6e4/#8b8f94 sneakers_m", "top #5b1f24 ; low #1d1f26 jeans_m ; shoe #8b8f94/#e6e6e4 sneakers_m",
  "top #39523e ; low #3a3f47 joggers_m ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #c7bfae ; low #48618a jeans_m_loose ; shoe #d5d2ca/#8b8f94 sneakers_m",
  "top #8c6a3a ; low #33486b jeans_m_loose ; shoe #6b4a2e shoes_m", "top #54575c ; low #54575c joggers_m ; shoe #e6e6e4/#2a2b2e sneakers_m",
] as const;
const JACKETS = [
  "over #5a5a44 ; top #d9cfc0 ; low #33486b jeans_m_loose ; shoe #4a2f1c shoes_m", "over #2b3448 ; top #cfdbe8 ; low #5d5a50 chinos_m ; shoe #2a1b12 shoes_m",
  "over #6f5a40 ; top #e8ebf0 ; low #22293a jeans_m ; shoe #6b4a2e shoes_m", "over #23262d ; top #7d8288 ; low #3a3f47 trousers_m ; shoe #15120f shoes_m",
  "over #6a7078 ; top #22252b ; low #2a3a58 jeans_m_loose ; shoe #e6e6e4/#d5d2ca sneakers_m", "over #8c7a5e ; top #5a7192 ; low #23262d trousers_m ; shoe #2a1b12 shoes_m",
] as const;
const TRACKSUITS = [
  "top #22252b/#e6e6e4 ; low #22252b/#e6e6e4 ; shoe #e6e6e4/#2a2b2e", "top #2b3a5c/#e6e6e4 ; low #2b3a5c/#e6e6e4 ; shoe #e6e6e4/#d5d2ca", "top #6a1f28/#d9d4c8 ; low #22252b/#d9d4c8 ; shoe #2a2b2e/#e6e6e4",
  "top #6e7480/#22252b ; low #6e7480/#22252b ; shoe #8b8f94/#e6e6e4", "top #1f4d4a/#e6e6e4 ; low #22252b/#e6e6e4 ; shoe #d5d2ca/#8b8f94", "top #54575c/#c86a2a ; low #2b2e34/#c86a2a ; shoe #2a2b2e/#c86a2a",
] as const;
// a long loose blouse over wide trousers or a skirt to the ankle
const LONG_BLOUSES = [
  "top #b88a80 ; low #2b2e36 trousers_f ; shoe #141416 flats_f", "top #e8e2d6 ; low #6f6250 skirt_f ; shoe #4a2f1c flats_f", "top #4b5f78 ; low #1e2024 skirt_f ; shoe #141416 flats_f",
  "top #8f9c88 ; low #3b3e44 trousers_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #6d5160/#d8cdbf:print ; low #28282c skirt_f ; shoe #2a1b12 flats_f", "top #c9b79a ; low #46382e trousers_f ; shoe #4a2f1c flats_f",
  "top #2f5a60 ; low #d8cdbf skirt_f ; shoe #6b4a2e flats_f", "top #e8ebf0/#5a7192:stripes ; low #2b3550 skirt_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #7a4a4a ; low #22252c trousers_f ; shoe #15120f flats_f",
  "top #a8a0b4 ; low #54484a skirt_f ; shoe #2a1b12 flats_f",
] as const;
const CARDIGANS = [
  "over #a89879 ; top #e9e7e1 ; low #33486b jeans_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "over #54575c ; top #a89aa0 ; low #28282c trousers_f ; shoe #141416 flats_f",
  "over #7a4a4a ; top #d9cfc0 ; low #2b2e36 trousers_f ; shoe #2a1b12 flats_f", "over #46584a ; top #e8e2d6 ; low #48618a jeans_f ; shoe #d5d2ca/#8b8f94 sneakers_f",
  "over #28282c ; top #b88a80 ; low #6f6250 trousers_f ; shoe #4a2f1c flats_f", "over #c3b2a2 ; top #4b5f78 ; low #1e2636 trousers_f ; shoe #141416 flats_f",
  "over #394a5c ; top #e9e7e1/#2e3f5c:hoops ; low #22293a jeans_f ; shoe #e6e6e4/#3b4a63 sneakers_f",
] as const;
const SHIRT_DRESSES = [
  "top #7088a0/#2e3440 ; shoe #2a1b12 flats_f", "top #46584a/#22261f ; shoe #4a2f1c flats_f", "top #8a5a50/#3a2420 ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #b5a68e/#5a4636 ; shoe #6b4a2e flats_f",
  "top #2b3550/#15120f ; shoe #141416 flats_f", "top #66587a/#28282c ; shoe #2a1b12 flats_f", "top #3c3c44/#141416 ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #9a6a4a/#3a2416 ; shoe #4a2f1c flats_f",
] as const;

const SCARVES_ON = [[1.1, ["hijab_a", "underscarf"]], [0.7, ["hijab_b"]], [1, ["hijab_c|hijab_b"]], [0.8, ["shayla|hijab_a", "underscarf"]]] as const;
// (what falls over the shoulders falls through cloth that stands off them)
const LOOSE_HAIR = [[2.6, ["hair_pony"]], [1.2, ["hair_braid"]], [2.2, ["hair_bob"]], [1.6, ["hair_bun"]], [1, ["hair_pixie|hair_bob"]], [0.6, ["hair_ringlets"]]] as const;
// worn from the head, black over a dark house dress, held closed from inside
const RAS = [
  "over #17171a ; top #33151f/#7a5a2c:print ; head #1c1c1f ; shoe #141416", "over #1a1a1c ; top #16282b ; head #17171a ; shoe #2a1b16", "over #141417 ; top #271634/#6a6070:print ; head #1a1a1c ; shoe #141416",
  "over #17171a ; top #2e222a ; head #141417 ; shoe #141416", "over #1c1c1f ; top #1c231b/#6f6a62:dots ; head #1c1c1f ; shoe #2a1b16", "over #17171a ; top #151a28 ; head #17171a ; shoe #141416",
] as const;
// the cloak elders and notables put over a dishdasha: black, brown, camel, cream, edged with gold thread
const BISHTS = [
  "over #1c1a19/#b8943c ; top #e7e6e3 ; head #ebeae7 ; gear #1c1c1e ; shoe #15120f", "over #3a2a1e/#b8943c ; top #e4e1da ; head #ebeae7 ; gear #1c1c1e ; shoe #3a2416",
  "over #8c6e4a/#c8a850 ; top #e9e8e5 ; head #ebeae7 ; gear #1c1c1e ; shoe #2a1b12", "over #1a1b20/#c0a050 ; top #e2e1de ; head #ebeae7 ; gear #1c1c1e ; shoe #2a1b12",
  "over #c9bda4/#b8943c ; top #e6e4de ; head #ebeae7 ; gear #1c1c1e ; shoe #6a4526",
] as const;
const KURTAS = [
  "top #cfc6b4/#8a6a3a ; low #e4e1d8 shalwar_m ; shoe #3a2416", "top #2f4a66/#c9b27a ; low #e4e1d8 shalwar_m ; shoe #6a4526", "top #e4e1d8/#a89060 ; low #22293a jeans_m ; shoe #3a2416",
  "top #5a2430/#d8c08a ; low #e4e1d8 shalwar_m ; shoe #1c1613", "top #6f8a7a/#e0d8c0 ; low #5d5a50 chinos_m ; shoe #6a4526", "top #3a3f47/#9aa0a6 ; low #1d1f26 jeans_m ; shoe #1c1613",
] as const;
const FLAT = { top: { rough: 0.85 }, low: { rough: 0.88 }, shoe: { rough: 0.55 } } as const;

export const MORE = {
  shirtOpen: { sex: "male", groups: { arab: 1, southAsian: 0.6, seAsian: 0.9, african: 0.7, western: 1, gulf: 0.05 }, ages: [1.6, 1, 0.4, 0.1], parts: ["tshirt_m", "shirt_m_open"], hair: "shown", ways: OPEN_SHIRTS, cloth: { over: { rough: 0.85, cloth: "cotton" }, shoe: { rough: 0.6 } } },
  hoodie: { sex: "male", groups: { arab: 1, southAsian: 0.6, seAsian: 1, african: 1, western: 1, gulf: 0.25 }, ages: [1.8, 0.9, 0.25, 0.05], parts: ["sweatshirt_m", "hood_m"], hair: "shown", ways: HOODIES, cloth: { top: { rough: 0.92, cloth: "cotton" }, shoe: { rough: 0.7 } } },
  jacket: { sex: "male", groups: { arab: 1, southAsian: 0.7, seAsian: 0.5, african: 0.6, western: 1, gulf: 0.08 }, ages: [0.8, 1.1, 1.2, 0.8], parts: ["jacket_m"], hair: "shown", ways: JACKETS, cloth: { over: { rough: 0.9, cloth: "cotton" }, shoe: { rough: 0.5 } } },
  tracksuit: { sex: "male", groups: { arab: 1, gulf: 0.35, southAsian: 0.4, seAsian: 0.6, african: 0.9, western: 0.6 }, ages: [1.5, 1, 0.7, 0.4], parts: ["track_m", "collar_m", "joggers_m", "sneakers_m"], hair: "shown", ways: TRACKSUITS, cloth: { top: { rough: 0.7, cloth: "cotton" }, low: { rough: 0.7, cloth: "cotton" }, shoe: { rough: 0.7 } } },
  longBlouse: { sex: "female", groups: { arab: 0.7, gulf: 0.05, seAsian: 0.6, western: 0.8, southAsian: 0.5, african: 0.7 }, ages: [0.8, 1.1, 1.2, 0.9], parts: ["blouse_f_long"], hair: "shown", oneOf: [LOOSE_HAIR], ways: LONG_BLOUSES, cloth: FLAT },
  longBlouseHijab: { sex: "female", groups: { arab: 1, gulf: 0.15, seAsian: 0.3, southAsian: 0.2, african: 0.7 }, ages: [1.1, 1.1, 1, 0.7], parts: ["blouse_f_long"], hair: "covered", oneOf: [SCARVES_ON], ways: withScarf(LONG_BLOUSES), cloth: { ...FLAT, head: { rough: 0.8 } } },
  cardigan: { sex: "female", groups: { arab: 0.6, seAsian: 0.9, western: 1, southAsian: 0.4, african: 0.5, gulf: 0.05 }, ages: [1.1, 1.1, 1, 0.8], parts: ["tshirt_f", "cardigan_f"], hair: "shown", oneOf: [LOOSE_HAIR], ways: CARDIGANS, cloth: { ...FLAT, over: { rough: 0.95, cloth: "wool" } } },
  cardiganHijab: { sex: "female", groups: { arab: 1, gulf: 0.15, seAsian: 0.3, african: 0.5 }, ages: [1.3, 1, 0.8, 0.5], parts: ["tshirt_f", "cardigan_f"], hair: "covered", oneOf: [SCARVES_ON], ways: withScarf(CARDIGANS), cloth: { ...FLAT, over: { rough: 0.95, cloth: "wool" }, head: { rough: 0.8 } } },
  shirtDress: { sex: "female", groups: { arab: 0.5, seAsian: 0.6, western: 1, southAsian: 0.2, african: 0.5 }, ages: [1.1, 1.1, 0.9, 0.6], parts: ["dress_f_shirt"], hair: "shown", oneOf: [LOOSE_HAIR], ways: SHIRT_DRESSES, cloth: FLAT },
  shirtDressHijab: { sex: "female", groups: { arab: 1, gulf: 0.12, seAsian: 0.2, african: 0.5 }, ages: [1.3, 1, 0.7, 0.4], parts: ["dress_f_shirt"], hair: "covered", oneOf: [SCARVES_ON], ways: withScarf(SHIRT_DRESSES), cloth: { ...FLAT, head: { rough: 0.8 } } },
  // over a dishdasha, by elders and on occasions
  bisht: { sex: "male", groups: { gulf: 1 }, ages: [0, 0.15, 1, 3], parts: ["dishdasha", "bisht?bisht", "ghutra_back|ghutra", "agal", "gahfiya_rim?gahfiya_rim", "sandals_m"], hair: "covered", ways: BISHTS, cloth: { over: { rough: 0.8, cloth: "wool" }, top: { rough: 0.86, cloth: "poplin" }, head: { rough: 0.88 }, gear: { rough: 0.75 }, shoe: { rough: 0.6 } } },
  // South Asian men off duty: a kurta with a worked placket
  kurta: { sex: "male", groups: { southAsian: 1 }, ages: [0.9, 1.1, 1, 0.8], parts: ["kurta_m|kameez_m", "sandals_m"], hair: "shown", ways: KURTAS, cloth: { top: { rough: 0.85, cloth: "cotton" }, shoe: { rough: 0.6 } } },
  // the abaya worn from the head, as older women do
  abayaRas: { sex: "female", groups: { gulf: 1, arab: 0.03 }, ages: [0, 0.05, 0.6, 2.2], parts: ["abaya_ras", "dress_f_shirt|dress_f", "hijab_c|hijab_b", "flats_f"], hair: "covered", ways: RAS, cloth: { over: { rough: 0.8 }, top: { rough: 0.8 }, head: { rough: 0.86 }, shoe: { rough: 0.5 } } },
} as const satisfies Record<string, Dress>;

type MoreName = keyof typeof MORE;

/** how often each is worn at each kind of place, among dresses.ts's own (look.ts MIX) */
export const MORE_MIX: Record<Place, Partial<Record<MoreName, number>>> = {
  street: { bisht: 0.3, kurta: 0.5, abayaRas: 1.6, shirtOpen: 2.4, hoodie: 1.6, jacket: 1.2, tracksuit: 0.8, longBlouse: 1.3, longBlouseHijab: 2.4, cardigan: 1, cardiganHijab: 1.6, shirtDress: 1, shirtDressHijab: 1.2 },
  homes: { bisht: 0.5, kurta: 1, abayaRas: 2, shirtOpen: 3, hoodie: 2, jacket: 1, tracksuit: 3, longBlouse: 1.5, longBlouseHijab: 3, cardigan: 1.5, cardiganHijab: 2, shirtDress: 1, shirtDressHijab: 1.5 },
  souq: { bisht: 2, kurta: 1, abayaRas: 6, shirtOpen: 1.2, hoodie: 0.7, jacket: 1.5, longBlouse: 1, longBlouseHijab: 3, cardigan: 0.4, cardiganHijab: 1.5, shirtDress: 0.4, shirtDressHijab: 1.5 },
  mosque: { bisht: 2, kurta: 4, abayaRas: 2.5, jacket: 0.7, longBlouseHijab: 1.5, shirtDressHijab: 0.7 },
  mall: { bisht: 0.3, kurta: 0.6, abayaRas: 0.8, shirtOpen: 5, hoodie: 4, jacket: 1.5, tracksuit: 2, longBlouse: 3, longBlouseHijab: 5, cardigan: 3, cardiganHijab: 4, shirtDress: 3, shirtDressHijab: 3 },
  corniche: { shirtOpen: 4, hoodie: 3, jacket: 1, tracksuit: 5, longBlouse: 1.5, longBlouseHijab: 3, cardigan: 1.5, cardiganHijab: 2.5, shirtDress: 1.5, shirtDressHijab: 2 },
  offices: { bisht: 1.2, shirtOpen: 0.5, jacket: 2, longBlouse: 4, longBlouseHijab: 5, cardigan: 2, cardiganHijab: 3, shirtDress: 1.5, shirtDressHijab: 2 },
  works: { kurta: 0.8, jacket: 1, hoodie: 0.5, longBlouseHijab: 0.2 },
  patrol: {},
};

/** how much more or less they're worn in the cooler months and in the rest of the year */
export const SEASONS: Partial<Record<MoreName, readonly [cool: number, warm: number]>> = {
  hoodie: [1.8, 0], jacket: [2.2, 0], tracksuit: [1.4, 0.35], cardigan: [2, 0.15], cardiganHijab: [1.8, 0.3], shirtOpen: [1, 0.8],
};

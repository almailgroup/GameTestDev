import { T, type Text } from "../services/text";

/**
 * What passes between the player and somebody in the street, worked out from who the two are: how he
 * greets them, how they take it, whether being sorry is enough. No world in it (Regard.ts's the live side).
 */
/** `heart`: a hand on the heart and a nod; `nod`: that alone, and nobody's touched */
export type Greet = "nod" | "heart" | "shake" | "nose";
export interface Them { woman: boolean; elder: boolean; /** 0 … 1 */ sociable: number; /** how often he's greeted them */ known: number; /** 0 … 1: how put out with him they are */ cross: number; /** free to stop for him */ free: boolean; /** m */ far: number }

/** near enough to stop and take somebody's hand, m */
export const ARMS = 2.6;

/**
 * As it's done here: a woman he doesn't know, a word and a nod, never a hand; a man, a hand on the
 * heart in passing and a handshake close to; somebody he knows by now, or an old man he does, nose to nose.
 */
export function greetFor(t: Them): Greet {
  if (t.woman) return "nod";
  if (t.far > ARMS || !t.free || t.cross > 0.3) return "heart";
  return t.known >= (t.elder ? 1 : 3) ? "nose" : "shake";
}

export function helloFrom(g: Greet, t: Them): Text {
  if (g === "nose") return t.elder ? T("As-salamu alaykum, uncle. How are you?", "السلام عليكم يا عمي، شلونك؟") : T("Hala wallah! How are you?", "هلا والله! شلونك؟");
  return T("As-salamu alaykum", "السلام عليكم");
}
export function helloBack(g: Greet, t: Them, luck: number): Text {
  if (t.cross > 0.6) return T("Wa alaykum as-salam. Watch where you're going.", "وعليكم السلام. انتبه وين تمشي.");
  if (g === "nose") return luck < 0.5 ? T("Hala, hala! All well, thank God. And you?", "هلا هلا! بخير الحمدلله، وانت؟") : T("Where have you been? Good to see you.", "وينك؟ زين شفناك.");
  if (t.elder) return T("Wa alaykum as-salam, my son", "وعليكم السلام يا وليدي");
  return t.sociable > 0.55 && luck < 0.6 ? T("Wa alaykum as-salam, hala wallah", "وعليكم السلام، هلا والله") : T("Wa alaykum as-salam", "وعليكم السلام");
}

/** 1 … 5: how good he is with people, by how often he's been civil */
export const composure = (times: number): number => Math.min(5, 1 + Math.floor(Math.sqrt(Math.max(0, times) / 6)));
/** The chance that being sorry's enough. */
export const forgiven = (t: Them, level: number): number => Math.min(0.95, 0.6 + 0.2 * t.sociable + (t.elder ? 0.05 : 0) + 0.05 * (level - 1) - 0.15 * Math.max(0, t.cross - 0.6));

export const SORRY = T("Samihni, my mistake", "سامحني، غلطتي"), BYE = T("Ma'a as-salama", "مع السلامة"), BYE_BACK = T("Fi aman Allah", "في أمان الله");
export const NO_HARM = T("It's nothing, no problem", "ما صار شي، عادي"), STILL_CROSS = T("Look where you're going next time", "المرة الجاية انتبه");
export const MIND = [T("Hey! Slow down", "هيه! شوي شوي"), T("Easy, brother", "على هونك يا أخي"), T("Watch it!", "انتبه!")] as const;

/** the eight ways, from north, clockwise; the way there as the angle atan2(dx, dz), z to the south */
const WAYS = [T("north", "شمال"), T("north-east", "شمال شرق"), T("east", "شرق"), T("south-east", "جنوب شرق"), T("south", "جنوب"), T("south-west", "جنوب غرب"), T("west", "غرب"), T("north-west", "شمال غرب")];
export const wayWord = (dx: number, dz: number): Text => WAYS[Math.round(((Math.atan2(dx, -dz) + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8]!;

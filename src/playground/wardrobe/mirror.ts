/**
 * Between the menu's wardrobe and the room you see yourself in: the menu (settingsMenu.ts) says where on
 * the screen there's room for you, what's being chosen, and how you've been turned; Dressing.ts draws it.
 * No three.js here: the menu has this without the room.
 */

/** what's looked at: all of you, or near what's being changed */
export type Look = "all" | "head" | "face" | "chest" | "feet";

/** what each row of the wardrobe is about (one that isn't here: all of you) */
const ABOUT: Record<string, Look> = {
  "you.head": "head", "you.drape": "head", "you.cloth": "head", "you.agal": "head", "you.hair": "head", "you.beard": "face", "you.eyewear": "face",
  "you.shoes": "feet", "you.watch": "chest", "you.cut": "head",
};
export const lookFor = (row: string | undefined): Look => ABOUT[row ?? ""] ?? "all";

/** The wardrobe's columns: which rows are under which (a row nobody's named goes under the first). */
export const GROUPS: readonly { id: string; title: string; about: string; rows: readonly string[] }[] = [
  { id: "clothes", title: "Clothes", about: "What you wear, its colours, and what's on your feet.", rows: ["you.wears", "you.colour", "you.cut", "you.set", "you.shoes", "you.watch"] },
  { id: "head", title: "Headdress", about: "What's on your head with a dishdasha, and how it's worn.", rows: ["you.head", "you.cloth", "you.drape", "you.agal"] },
  { id: "face", title: "Face", about: "Your beard, and your glasses.", rows: ["you.hair", "you.beard", "you.eyewear"] },
];

/** the room's box on the screen, CSS pixels */
export interface Box { x: number; y: number; w: number; h: number }

export class Mirror {
  /** the menu has the wardrobe up */
  on = false;
  box: Box = { x: 0, y: 0, w: 1, h: 1 };
  look: Look = "all";
  /** how far you've been turned, radians, and how near you're looked at (0: as the row has it … 1) */
  turned = 0;
  near = 0;

  turn(by: number): void { this.turned += by; }
  zoom(by: number): void { this.near = Math.min(1, Math.max(0, this.near + by)); }
  /** another row, another part of you: you face that way again */
  see(look: Look): void { if (look !== this.look) { this.look = look; this.turned = Math.atan2(Math.sin(this.turned), Math.cos(this.turned)) * 0.4; this.near = 0; } }
  /** up, or away */
  show(on: boolean): void { if (on && !this.on) { this.turned = 0; this.near = 0; this.look = "all"; } this.on = on; }
}

/** One of a row's choices, at random (never the one it has, where there's another). */
export function another<T>(all: readonly T[], now: T, dice: () => number = Math.random): T {
  const rest = all.filter(v => v !== now);
  return rest.length ? rest[Math.min(rest.length - 1, Math.floor(dice() * rest.length))]! : now;
}

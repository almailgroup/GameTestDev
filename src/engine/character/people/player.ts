import { devOption } from "../../core/dev";
import { fromSeed, type BodyParams } from "../params";
import { DRESSES, personFor, type DressName } from "./look";

/**
 * What the player's own body is: a person of Kuwait in any of the kit's dresses (look.ts), or Epic's
 * orange mannequin. A man in a white dishdasha, ghutra and agal, as PLAYER_WEARS says; `?player=suit`
 * (or any other dress's name, or `mannequin`) tries another, and `player.apply(playerBody("dishdasha", seed, true))` changes it
 * while playing. Another seed is another face, beard and colours.
 */
export type PlayerWears = "mannequin" | DressName;

export const PLAYER_WEARS: PlayerWears = "dishdasha";
/** Who the player is until they pick someone else (a seed, as everyone out has): about thirty, with a trimmed beard. */
export const PLAYER_SEED = 1459;

export const isDress = (s: string | null): s is DressName => !!s && Object.hasOwn(DRESSES, s);

/** the setting, or what the address asks for */
export function playerWears(search = typeof location === "undefined" ? "" : location.search): PlayerWears {
  const asked = devOption("player", search);
  return asked === "mannequin" || isDress(asked) ? asked : PLAYER_WEARS;
}

/**
 * The player's body. The mannequin has Epic's own shape (Manny is 1.80 m, average build), and so has
 * a man in clothes: reaching, climbing and getting into cars were tuned on it. Without the
 * mannequin's file (`mannequin` false) it's somebody from the seed.
 */
export function playerBody(wears: PlayerWears, seed: number, mannequin: boolean): BodyParams {
  const plain = { weight: 0, muscle: 0.3, shoulders: 0, legs: 0, arms: 0, head: 0 };
  if (wears !== "mannequin") {
    const p = personFor(seed, { dress: wears });
    return { ...p, ...plain, height: p.sex === "male" ? 180 : 170 };
  }
  return mannequin ? { ...fromSeed(seed), mannequin: true, sex: "male", height: 180, ...plain } : fromSeed(seed);
}

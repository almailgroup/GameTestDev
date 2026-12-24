import { expect, it } from "vitest";
import { Character } from "../src/engine/character/Character";
import { PLAYER, playerAssets } from "./helpers/character";

it("a change of clip in mid-stride never carries a knee on past straight, or flips it round", async () => {
  const c = new Character(await playerAssets(), PLAYER), dt = 1 / 60;
  // how far the shin is bent on the thigh (below nought: the wrong way)
  const bent = (s: string) => { const q = c.bone(`calf_${s}`)!.quaternion; return 2 * Math.atan2(q.w < 0 ? -q.x : q.x, Math.abs(q.w)) * 57.3; };
  const loops = ["M_Neutral_Walk_Loop_F", "M_Neutral_Run_Loop_F", "M_Neutral_Sprint_Loop_F", "M_Neutral_Walk_Loop_F"];
  let least = 180, step = 0;
  for (let phase = 0; phase < 24; phase++) for (let i = 1; i < loops.length; i++) {
    c.play(loops[i - 1]!, 0);
    for (let f = 0; f < 12 + phase; f++) c.update(dt);
    c.play(loops[i]!, 0.3);
    let l = bent("l"), r = bent("r");
    for (let f = 0; f < 20; f++) {
      c.update(dt);
      const nl = bent("l"), nr = bent("r");
      least = Math.min(least, nl, nr);
      step = Math.max(step, Math.abs(nl - l), Math.abs(nr - r));
      l = nl; r = nr;
    }
  }
  // (it went 13 degrees the wrong way here, and further out of a turn)
  expect(least).toBeGreaterThan(-3);
  expect(step).toBeLessThan(28);
}, 60000);

# The opening: from space down to Kuwait

While the game loads there's the Earth with the sun on the Middle East; when it's ready the camera falls onto Kuwait
and lands behind the player. All of it is in `src/intro/`.

- **`boot.ts`** is the page's first script and a small one: it puts the opening up, then fetches the game (`main.ts`).
  Nothing in `src/intro/` but `arrival.ts` may import three.js or the game, or the Earth would wait for them.
- **`flight.ts`**: the whole way down as plain numbers of time. The Earth and the game's camera both read it by the
  same clock (ms since 1970), so they're over the same place at the same height where one changes for the other.
- **`earth.ts`**: the Earth, one shader in plain WebGL (no mesh: each pixel's ray meets a ball).
- **`run.ts`, `worker.ts`**: it's drawn in a worker, so it turns smoothly while the page is busy loading; on the page where a
  worker can't draw.
- **`cloud.ts`**: the cloud over Kuwait, a real layer of it (0.5 to 6.6 km up) marched through ray by ray, lit by the sun and
  throwing its shadow. The camera goes in through its tops; from `CUT` on, when all's white, it's the only thing drawn, see-through
  where there's none, so it tears open onto the game itself. Worked out at about 230,000 points, fewer where frames come slowly.
- **`opening.ts`**: the title, what's loading, the fade, skipping (a key, click, tap or controller button).
- **`arrival.ts`**: the game's side. It first has everything seen on the way down made ready behind the Earth, then moves
  the camera. The controls do nothing till it has landed.

With the device set to less movement, or if the Earth can't be drawn, it only fades into the game. `?intro=0` leaves the
Earth out (for tools that open the game). `?world=small` fades too. The pictures are built by `tools/build-earth.py` (`ASSETS.md`).

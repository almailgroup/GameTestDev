import type { BufferAttribute } from "three";

/**
 * Send some of a buffer's numbers to the graphics card with the next frame that draws it. Ranges from
 * frames that weren't drawn are kept till one is (the renderer clears them as it sends them); with too
 * many waiting, all of it goes.
 */
export function send(a: BufferAttribute, start: number, count: number): void {
  if (a.updateRanges.length > 24) { a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length); }
  else a.addUpdateRange(start, count);
  a.needsUpdate = true;
}

/** what each buffer filled again every frame held when it was last sent */
const last = new WeakMap<BufferAttribute, ArrayLike<number> & { set(from: ArrayLike<number>, at: number): void }>();

/**
 * Send a buffer's first `items` with the next frame that draws it: for one filled again from its start
 * each frame. Only the stretch that isn't what it was goes (often none: most things stand still, and
 * looking is far quicker than sending).
 */
export function sendFirst(a: BufferAttribute, items: number): void {
  const now = a.array, n = items * a.itemSize;
  let was = last.get(a);
  if (!was) { last.set(a, was = now.slice(0)); send(a, 0, n); return; }
  let from = 0, to = n;
  while (from < to && was[from] === now[from]) from++;
  while (to > from && was[to - 1] === now[to - 1]) to--;
  if (from === to) return;
  was.set(now.subarray(from, to), from);
  send(a, from, to - from);
}

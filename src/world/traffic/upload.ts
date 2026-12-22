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

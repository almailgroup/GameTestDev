import type { EarthJob } from "./earth";
import { runEarth, type ToEarth } from "./run";

/** the Earth's own thread: a canvas and its job first, then what the page tells it */
let tell: ((m: ToEarth) => void) | null = null;
self.onmessage = (e: MessageEvent<ToEarth | { canvas: OffscreenCanvas; job: EarthJob }>) => {
  if ("canvas" in e.data) tell = runEarth(e.data.canvas, e.data.job, what => (self as unknown as { postMessage(m: string): void }).postMessage(what));
  else tell?.(e.data);
};

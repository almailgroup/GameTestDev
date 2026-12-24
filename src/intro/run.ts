import { Earth, type Canvas, type EarthJob } from "./earth";
import { FADE } from "./flight";

/** What the page tells the Earth. Times are ms since 1970 (`Date.now` as fine as `performance.now`): the page and a worker each count their own from when they began. */
export type ToEarth = { size: [number, number] } | { fall: number } | { run: boolean } | { stop: true };
export const nowMs = (): number => performance.timeOrigin + performance.now();

/** The Earth, drawn frame by frame: in a worker where there can be one (it turns smoothly while the page is busy loading), else on the page. */
export function runEarth(canvas: Canvas, job: EarthJob, say: (what: "shown" | "failed") => void): (m: ToEarth) => void {
  const began = nowMs();
  let fall = 0, running = false, stopped = false, asked = false, earth: Earth;
  const clock = () => (nowMs() - began) / 1000;
  const later: (f: () => void) => void = typeof requestAnimationFrame === "function" ? f => requestAnimationFrame(f) : f => setTimeout(f, 16);
  const frame = () => {
    asked = false;
    if (stopped) return;
    const t = fall ? (nowMs() - fall) / 1000 : 0;
    earth.draw(clock(), Math.max(0, t));
    if (t > FADE[1] + 0.2) { stopped = true; earth.dispose(); return; }
    if (running) ask();
  };
  const ask = () => { if (!asked && !stopped) { asked = true; later(frame); } };
  try { earth = new Earth(canvas, job, () => { if (!earth.shown) return say("failed"); ask(); say("shown"); }); } catch (e) { console.warn(e); say("failed"); return () => {}; }
  void earth.load(clock);
  return m => {
    if (stopped) return;
    if ("size" in m) { earth.resize(...m.size); ask(); }
    else if ("fall" in m) { fall = m.fall; ask(); }
    else if ("run" in m) { running = m.run; ask(); }
    else { stopped = true; earth.dispose(); }
  };
}

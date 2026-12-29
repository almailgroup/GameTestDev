import { WHEEL_DETAIL } from "./wheels";

/**
 * How many of the cars about are drawn in full (TrafficCabs.ts, ParkedRigs.ts): as many as the device
 * has time for. It starts with the least there'd be anywhere, and while frames come as fast as the
 * screen wants them one more's let in every so often, up to the most; when they come late, some go at
 * once, and it's a good while before more are tried. The world thinned out (the graphics' ladder:
 * `full` 1 or 2) has fewer to begin with.
 */
export class RigRoom {
  /** 0: the least; 1: the most */
  share = 0;
  private mean = 0;
  private late = 0;
  private wait = 3;
  private patience = 6;

  /** Once a frame: how long it took, the time the screen gives a frame (both s), and how thinned out the world is (0 … 2). */
  update(dt: number, period: number, full: number): number {
    const top = full >= 2 ? 0 : full === 1 ? 0.4 : 1;
    if (dt > 0 && dt < 0.25 && period > 0) {
      const over = dt / period;
      this.mean += (over - this.mean) * Math.min(1, dt * 2);
      // (a run of late frames, not the odd one that a thing being made takes)
      this.late = over > 1.35 ? this.late + 1 : Math.max(0, this.late - 0.25);
      this.wait -= dt;
      if (this.late > 8 || this.mean > 1.3) {
        if (this.share > 0) this.patience = Math.min(60, this.patience * 1.6);
        this.share = Math.max(0, this.share - 0.25);
        this.late = 0; this.mean = 1;
        this.wait = this.patience;
      } else if (this.wait <= 0 && this.mean < 1.12) {
        this.share += 0.08;
        this.wait = 0.35;
      }
    }
    return (this.share = Math.min(top, Math.max(0, this.share)));
  }
}

/** between the least and the most, by the share there's time for */
export const roomFor = (least: number, most: number, share: number): number => least + (most - least) * share;

/** On a computer, the cars past the ones drawn as their real models: the closest shape of them out past where those stop, so a car goes from one to the other that's nearly the same; less far where there's less time. */
export function carsInFull(share: number, parked: { nearMax: number }): void {
  WHEEL_DETAIL.near = roomFor(40, 112, share);
  WHEEL_DETAIL.nearMax = Math.round(roomFor(16, 28, share));
  WHEEL_DETAIL.mid = roomFor(0.5, 0.75, share);
  parked.nearMax = Math.round(roomFor(12, 20, share));
}

import { options, type Options } from "../../engine/core/options";

/**
 * The player's fog setting at work: the haze on or off (fog3d.ts). Off, the air's clear to the far
 * edge of the drawn world, which still fades out. Set on the settings' Graphics page and kept with
 * the rest of them (engine/core/options.ts); `?fog=0` or `?fog=1` in the address sets it for a visit.
 */
export class FogSetting {
  /** `target`: what's told the setting (the environment's `fogOn`) */
  constructor(private readonly target: { fogOn: boolean }, private readonly kept: Options = options) {
    target.fogOn = this.on;
    kept.on("graphics.fog", () => { this.target.fogOn = this.on; });
  }

  get on(): boolean { return this.kept.get("graphics.fog"); }

  /** Turn the haze on or off (and keep the choice). */
  set(on: boolean): boolean {
    this.kept.set("graphics.fog", on);
    return on;
  }

  toggle(): boolean { return this.set(!this.on); }

  /** something that shows it (the developers' checkbox), kept in step */
  watch(f: (on: boolean) => void): void { this.kept.on("graphics.fog", () => f(this.on)); }
}

/** Is the game waiting? One answer for everyone who asks or says so: the menu, photo mode, the developers' tools, the loop. */
export class Pause {
  private on = false;
  /** told when it changes */
  onChange: ((paused: boolean) => void) | null = null;

  get paused(): boolean { return this.on; }

  setPaused(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.onChange?.(on);
  }
}

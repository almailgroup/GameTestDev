import type * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import type { BodyParams } from "../../engine/character/params";
import { hisClothes } from "../../engine/character/assets";
import type { FramePipeline } from "../../engine/core/pipeline";
import type { Options } from "../../engine/core/options";
import { Dressing } from "./Dressing";
import { Mirror } from "./mirror";

/**
 * Trying things on: while the menu's wardrobe is up, what's picked goes on you in the dressing room; when
 * it's put away, on you in the game (once, not at every step on the way: making a body is work). Picked
 * anywhere else, it goes on you in the game at once.
 */
export class Fitting {
  readonly mirror = new Mirror();
  private room: Dressing | null = null;
  /** something's been picked that you in the game haven't on yet */
  private owed = false;
  /** which change is the last: a slower one before it is let go */
  private turn = 0;

  constructor(private readonly o: {
    renderer: THREE.WebGLRenderer; assets: CharacterAssets; options: Options; phone: boolean;
    /** you, as the wardrobe has you now */
    you: () => BodyParams;
    /** on you, in the game */
    put: (p: BodyParams) => void;
  }) {
    o.options.on("you", () => { this.owed = true; void this.fetch(); });
  }

  private async fetch(): Promise<void> {
    const turn = ++this.turn, p = this.o.you();
    await hisClothes(this.o.assets.people, p);
    if (turn !== this.turn) return;
    if (this.mirror.on) this.room?.wear(p); else this.settle();
  }

  private settle(): void {
    if (!this.owed) return;
    this.owed = false;
    this.o.put(this.o.you());
  }

  /** Once a frame. Says whether the dressing room is what's to be drawn. */
  update(dt: number): boolean {
    if (!this.mirror.on) {
      if (this.room) { this.room.dispose(); this.room = null; void this.fetch(); }
      return false;
    }
    if (!this.room) { this.room = new Dressing(this.o.renderer, this.o.assets, this.mirror, this.o.phone); void this.fetch(); }
    this.room.update(dt);
    return this.room.ready;
  }

  render(pipeline: FramePipeline): void { this.room?.render(pipeline); }
}

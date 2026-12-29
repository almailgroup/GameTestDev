import type { Words } from "../kit/words";
import type { Running } from "./running";

/** the screen, points; what the status bar takes at its top, and the home bar (or the button hints) at its bottom */
export const W = 300, H = 640, TOP = 44, BOTTOM = 34;

/** what an app that's running asks of the phone */
export interface Shell {
  readonly dark: boolean;
  stir(): void;
  back(): void;
  goHome(): void;
  /** put away */
  away(): void;
  open(id: string, given?: unknown): void;
  given(name: string): unknown;
  notify(app: string, n: { title: Words; text?: Words; on?: () => void }): void;
  badge(app: string, n: number): void;
  failed(r: Running): void;
  settled(): void;
}

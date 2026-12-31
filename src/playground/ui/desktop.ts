/** The game as a program (desktop/): what the window it runs in can do for it. Null on the website. */
export interface Desktop {
  quit: () => void;
  /** told now, and whenever it changes, how a newer game is coming along (`done`: 0 … 1) */
  onUpdate?: (told: (s: Update) => void) => void;
}
export interface Update { doing: "none" | "latest" | "fetching" | "ready" | "failed"; done: number }
export const desktop = (): Desktop | null => (globalThis as { nation965?: Desktop }).nation965 ?? null;

/** the main menu's line about it; null: nothing to say */
export function updateText(s: Update): string | null {
  if (s.doing === "fetching") return `Getting the update: ${Math.floor(s.done * 100)}%`;
  return s.doing === "ready" ? "Update ready: you'll have it the next time you open the game" : null;
}

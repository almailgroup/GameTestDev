/** The game as a program (desktop/): what the window it runs in can do for it. Null on the website. */
export interface Desktop { quit: () => void }
export const desktop = (): Desktop | null => (globalThis as { nation965?: Desktop }).nation965 ?? null;

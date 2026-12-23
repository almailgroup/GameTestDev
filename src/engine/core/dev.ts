/**
 * The one gate for everything that's the developers' and not the player's: `?dev=1` in the page's
 * address. Without it there's no side panel, no readout, no physics view and none of their keys and
 * buttons, in every build, and none of that code is fetched. With it they're all there.
 */
const address = (): string => (typeof location === "undefined" ? "" : location.search);

/** Are the developer tools asked for? */
export function devMode(search = address()): boolean {
  return new URLSearchParams(search).get("dev") === "1";
}

/**
 * An option in the page's address that changes the game for a look or a test (`mobile`, `time`,
 * `fixture` …), or null. The development server takes them as they come; the published game only
 * with `dev=1`, so one left in a shared link does nothing there.
 */
export function devOption(name: string, search = address(), working: boolean = import.meta.env.DEV): string | null {
  return working || devMode(search) ? new URLSearchParams(search).get(name) : null;
}

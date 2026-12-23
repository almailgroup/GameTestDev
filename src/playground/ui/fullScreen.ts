type Root = HTMLElement & { webkitRequestFullscreen?: () => void };
type Doc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };

/** The game on the whole screen, where the browser lets a page have it (an iPhone's doesn't: null). `refused`: told when it says no after all. */
export function fullScreen(refused: () => void = () => {}): { on: () => boolean; set: (on: boolean) => void } | null {
  const root = document.documentElement as Root, doc = document as Doc;
  if (!root.requestFullscreen && !root.webkitRequestFullscreen) return null;
  const on = () => !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
  return {
    on,
    set: want => {
      if (want === on()) return;
      if (!want) { if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {}); else doc.webkitExitFullscreen?.(); return; }
      // (a phone turned on its side with it, where it can be)
      if (root.requestFullscreen) void root.requestFullscreen().then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape").catch(() => {})).catch(refused);
      else root.webkitRequestFullscreen?.();
    },
  };
}

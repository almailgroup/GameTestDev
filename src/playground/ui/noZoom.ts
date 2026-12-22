/**
 * Keep the browser from zooming the page on a touch screen. `user-scalable=no` in the page's head
 * does it on Android, but Safari on an iPhone takes no notice of that: two thumbs on the controls are
 * a pinch to it, and a button tapped twice is a zoom in, after which the game no longer fits the
 * screen. The map's own pinch still works: it reads the fingers itself.
 */

/** Must the browser be kept from acting on this touch move? With two fingers or more it's a pinch. */
export function isPinch(fingers: number, scale = 1): boolean {
  return fingers > 1 || scale !== 1;
}

/** `controls`: where thumbs only ever play, so a touch there is never the browser's (no zoom, no magnifier, no text picked). */
export function noPageZoom(controls: HTMLElement, doc: Document = document): void {
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  const now = { passive: false } as const;
  // Safari's own events for a pinch
  for (const ev of ["gesturestart", "gesturechange", "gestureend"]) doc.addEventListener(ev, stop, now);
  doc.addEventListener("touchmove", e => { if (isPinch(e.touches.length, (e as TouchEvent & { scale?: number }).scale)) stop(e); }, now);
  doc.addEventListener("dblclick", stop, now);
  controls.addEventListener("touchstart", stop, now);
}

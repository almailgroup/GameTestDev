/** Just enough of a page for the landmarks to draw their signs with nobody looking (import it before them). */
const ctx: unknown = new Proxy({} as Record<string | symbol, unknown>, {
  get: (t, k) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: s.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: s.length * 10 }) : k === "getImageData" ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx),
  set: (t, k, v) => { t[k] = v; return true; },
});
const g = globalThis as unknown as Record<string, unknown>;
g.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, setAttribute() {}, style: {} }), createElement: () => ({ width: 1, height: 1, getContext: () => ctx, style: {} }), fonts: { load: async () => [], ready: Promise.resolve() } };
g.location ??= { search: "" }; g.matchMedia ??= () => ({ matches: false }); g.devicePixelRatio ??= 1;

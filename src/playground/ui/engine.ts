import type { Governor, GraphicsSetting } from "../../engine/core/graphics";

/** how the edges are smoothed, and how a picture drawn smaller is brought up to the screen */
export type AA = "off" | "msaa" | "fxaa" | "smaa";
export type Upscale = "off" | "sharp" | "fsr1";

export interface GraphicsValues {
  quality: "auto" | "high" | "medium" | "low";
  /** the picture's size against the screen's own, 0 … 1 (null: as the quality has it) */
  scale: number | null;
  aa: AA;
  upscale: Upscale;
  /** 0 … 1 */
  sharpness: number;
  /** frames a second at most (null: the screen's own) */
  limit: number | null;
}

export interface GraphicsStatus {
  /** the screen's refresh */
  hz: number;
  /** the frame rates that come out even on it */
  limits: number[];
  /** the picture's pixels, and the screen's */
  render: [number, number];
  display: [number, number];
  passes: number;
  /** something chosen only comes with the next visit */
  restart: boolean;
  phone: boolean;
}

/**
 * What the Graphics page asks of whatever draws the picture. The page shows a row for each value
 * `get` reports, and none for one it doesn't know.
 */
export interface GraphicsEngine {
  get(): Partial<GraphicsValues> & Pick<GraphicsValues, "quality">;
  set(p: Partial<GraphicsValues>): void;
  /** every value as on a first visit */
  reset?(): void;
  status(): GraphicsStatus;
  /** draw as the numbers stand now (a row of the page changed them) */
  redraw(): void;
}

/** The picture as it can be set today: its quality, and nothing finer. */
export function plainEngine(o: { graphics: GraphicsSetting; scaler: Governor; canvas: HTMLCanvasElement; phone: boolean }): GraphicsEngine {
  const { graphics, scaler, canvas } = o, asked = graphics.choice;
  const across = (): [number, number] => { const k = window.devicePixelRatio || 1; return [Math.round(canvas.clientWidth * k), Math.round(canvas.clientHeight * k)]; };
  return {
    get: () => ({ quality: graphics.choice }),
    set: p => { if (p.quality) graphics.set(p.quality); },
    status: () => ({ hz: scaler.target, limits: [], render: [canvas.width, canvas.height], display: across(), passes: 1, restart: graphics.choice !== asked, phone: o.phone }),
    redraw: () => scaler.hold(graphics.place),
  };
}

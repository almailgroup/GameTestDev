import * as THREE from "three";

/**
 * On a phone a page that takes too much memory is closed by the phone, and a model's picture is held twice: by the
 * graphics card, and by the browser as it was unpacked to be sent there (a 1024 one: 4 MB). Here the unpacked copy is
 * closed once it's sent. Its file, a few dozen kilobytes, is kept: should the picture be wanted again (its texture let
 * go of and drawn again, or everything lost by the card), it's unpacked again and sent, a moment later.
 *
 * It works at the two ends: the loader that unpacks a model's pictures, and the calls that send them. What's between,
 * three.js and the game, sees a picture of its own size the whole time.
 */
interface Packed { blob: Blob; options: ImageBitmapOptions; width: number; height: number; closed: boolean }

const packed = new WeakMap<object, Packed>();
/** how pictures are laid out as they're sent, kept with one that has to wait */
const LAYOUT = ["UNPACK_FLIP_Y_WEBGL", "UNPACK_PREMULTIPLY_ALPHA_WEBGL", "UNPACK_COLORSPACE_CONVERSION_WEBGL", "UNPACK_ALIGNMENT"] as const;

/** told on the canvas when every picture that had to be unpacked again is there */
export const PICTURES_BACK = "picturesback";

let on = false, most = Infinity;

/** Keeps `im`'s file, so its unpacked copy may be closed once it's sent. */
export function keepPacked(im: ImageBitmap, blob: Blob, options: ImageBitmapOptions): void {
  packed.set(im, { blob, options, width: im.width, height: im.height, closed: false });
}

/** Closes the unpacked copy; its size still reads as it was. */
function close(im: ImageBitmap, p: Packed): void {
  if (p.closed) return;
  p.closed = true;
  im.close();
  Object.defineProperty(im, "width", { value: p.width, configurable: true });
  Object.defineProperty(im, "height", { value: p.height, configurable: true });
}

/** The model loader's pictures: as three.js's own ImageBitmapLoader reads them, with their files kept. */
function load(this: THREE.ImageBitmapLoader, url: string, onLoad?: (im: ImageBitmap) => void, _onProgress?: unknown, onError?: (e: unknown) => void): void {
  const manager = this.manager, options = { ...(this as unknown as { options: ImageBitmapOptions }).options, colorSpaceConversion: "none" } as ImageBitmapOptions;
  const at = manager.resolveURL((this.path ?? "") + (url ?? ""));
  manager.itemStart(at);
  fetch(at, { credentials: "same-origin", headers: this.requestHeader })
    .then(r => r.blob())
    .then(async blob => {
      let im = await createImageBitmap(blob, options), how = options, k = 1;
      while (Math.max(im.width, im.height) * k > most) k /= 2;
      if (k < 1) { how = { ...options, resizeWidth: Math.round(im.width * k), resizeHeight: Math.round(im.height * k), resizeQuality: "medium" }; im.close(); im = await createImageBitmap(blob, how); }
      keepPacked(im, blob, how); onLoad?.(im);
    })
    .catch(e => { onError?.(e); manager.itemError(at); })
    .finally(() => manager.itemEnd(at));
}

/** `largest`: a side longer than this is halved till it isn't. Watches what's sent to this card: a kept picture is closed after it, one closed already is unpacked again first. */
export function thriftyPictures(gl: WebGL2RenderingContext, largest = Infinity): void {
  most = largest;
  if (!on) { on = true; (THREE.ImageBitmapLoader.prototype as unknown as { load: typeof load }).load = load; }
  const send = gl.texSubImage2D.bind(gl) as (...a: unknown[]) => void, mips = gl.generateMipmap.bind(gl);
  /** textures waiting for a picture that's being unpacked again, and whether their smaller sizes are to be made from it */
  const waiting = new Map<WebGLTexture, { mips: boolean }>();

  const later = async (tex: WebGLTexture, a: unknown[], p: Packed, layout: unknown[]): Promise<void> => {
    const w = { mips: false };
    waiting.set(tex, w);
    try {
      const im = await createImageBitmap(p.blob, p.options);
      if (waiting.get(tex) === w && !gl.isContextLost() && gl.isTexture(tex)) {
        const was = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null, had = LAYOUT.map(k => gl.getParameter(gl[k]) as number | boolean);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        LAYOUT.forEach((k, i) => gl.pixelStorei(gl[k], layout[i] as number));
        send(...a.slice(0, -1), im);
        if (w.mips) mips(gl.TEXTURE_2D);
        LAYOUT.forEach((k, i) => gl.pixelStorei(gl[k], had[i]!));
        gl.bindTexture(gl.TEXTURE_2D, was);
      }
      im.close();
    } catch (e) { console.warn("a picture to send again", e); }
    if (waiting.get(tex) === w) waiting.delete(tex);
    // (what was painted from them meanwhile was painted without: whoever did hears they're back)
    if (!waiting.size) (gl.canvas as HTMLCanvasElement).dispatchEvent?.(new Event(PICTURES_BACK));
  };

  gl.texSubImage2D = ((...a: unknown[]) => {
    const im = a[a.length - 1], p = typeof im === "object" && im ? packed.get(im) : undefined;
    if (!p) { send(...a); return; }
    if (!p.closed) { send(...a); setTimeout(() => close(im as ImageBitmap, p)); return; }
    const tex = a[0] === gl.TEXTURE_2D ? gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null : null;
    if (tex) void later(tex, a, p, LAYOUT.map(k => gl.getParameter(gl[k])));
  }) as typeof gl.texSubImage2D;
  gl.generateMipmap = target => {
    const w = waiting.size && target === gl.TEXTURE_2D ? waiting.get(gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture) : undefined;
    if (w) w.mips = true; else mips(target);
  };
}

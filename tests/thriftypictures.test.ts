import { afterEach, describe, expect, it, vi } from "vitest";
import { keepPacked, PICTURES_BACK, thriftyPictures } from "../src/engine/core/thriftyPictures";

const picture = (name: string) => { const p = { name, width: 1024, height: 512, shut: 0, close() { p.shut++; p.width = p.height = 0; } }; return p; };
function card() {
  const did: string[] = [], told: string[] = []; let bound: unknown = null; const gone = new Set<unknown>();
  const gl = {
    TEXTURE_2D: 1, TEXTURE_BINDING_2D: 2, UNPACK_FLIP_Y_WEBGL: 3, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 4, UNPACK_COLORSPACE_CONVERSION_WEBGL: 5, UNPACK_ALIGNMENT: 6,
    canvas: { dispatchEvent: (e: Event) => { told.push(e.type); return true; } },
    getParameter: (k: number) => (k === 2 ? bound : 0), pixelStorei() {}, isContextLost: () => false, isTexture: (t: unknown) => !gone.has(t),
    bindTexture: (_: number, t: unknown) => { bound = t; }, texSubImage2D: (...a: unknown[]) => { did.push(`${String(bound)}<${(a[a.length - 1] as { name: string }).name}`); }, generateMipmap: () => { did.push(`${String(bound)} mips`); },
  };
  return { gl: gl as unknown as WebGL2RenderingContext, did, told, gone, bind: (t: unknown) => { bound = t; }, bound: () => bound };
}
const send = (gl: WebGL2RenderingContext, im: unknown) => { (gl.texSubImage2D as (...a: unknown[]) => void)(1, 0, 0, 0, 7, 8, im); gl.generateMipmap(1); };
const soon = () => new Promise(r => setTimeout(r, 5));

describe("a phone's pictures aren't held twice", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("closed once they're sent, and still their own size; sent again from their file when they're wanted again", async () => {
    const c = card(), im = picture("bark"); thriftyPictures(c.gl);
    keepPacked(im as unknown as ImageBitmap, {} as Blob, {});
    vi.stubGlobal("createImageBitmap", async () => picture("bark again"));
    c.bind("A"); send(c.gl, im); expect(im.shut).toBe(0); await soon();
    expect([im.shut, im.width, im.height]).toEqual([1, 1024, 512]);
    c.bind("B"); send(c.gl, im); c.bind("C"); await soon();
    expect(c.did).toEqual(["A<bark", "A mips", "B<bark again", "B mips"]); expect(c.bound()).toBe("C"); expect(c.told).toEqual([PICTURES_BACK]);
  });
  it("one whose texture's gone meanwhile isn't sent; pictures it wasn't told of are left alone", async () => {
    const c = card(), im = picture("leaf"), other = picture("canvas"); thriftyPictures(c.gl); keepPacked(im as unknown as ImageBitmap, {} as Blob, {});
    vi.stubGlobal("createImageBitmap", async () => picture("leaf again"));
    c.bind("A"); send(c.gl, im); send(c.gl, other); await soon(); expect(other.shut).toBe(0);
    c.bind("B"); send(c.gl, im); c.gone.add("B"); await soon(); expect(c.did.filter(d => d.startsWith("B"))).toEqual([]);
  });
});

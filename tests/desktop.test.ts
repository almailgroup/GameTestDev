import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { plainCard } from "../src/engine/core/graphics";
import { updateText } from "../src/playground/ui/desktop";

/** The Windows app keeps its game up to date (desktop/update.cjs). */
interface Kept { update(): Promise<string>; find(p: string): string | null; now: { at: number } }
const { Files, hash } = createRequire(import.meta.url)("../desktop/update.cjs") as { Files: new (own: string, kept: string, get: (p: string) => Promise<Buffer>) => Kept; hash: (b: Buffer) => string };
const list = (at: number, files: Record<string, string>) => JSON.stringify({ at, files: Object.fromEntries(Object.entries(files).map(([p, t]) => [p, [hash(Buffer.from(t)), t.length]])) });

describe("the app's own updates", () => {
  let dir = "", own = "", kept = "", asked: string[] = [];
  const site = (at: number, files: Record<string, string>, spoilt?: string) => async (p: string) => { asked.push(p); if (p === "files.json") return Buffer.from(list(at, files)); if (!(p in files)) throw new Error("404"); return Buffer.from(p === spoilt ? "something else" : files[p]!); };
  const text = (f: Kept, p: string) => { const at = f.find(p); return at && readFileSync(at, "utf8"); };
  const FIRST = { "index.html": "one", "a/same.bin": "same", "a/gone.bin": "gone" }, NEXT = { "index.html": "two", "a/same.bin": "same", "a/new.bin": "new" };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "n965-")); own = join(dir, "own"); kept = join(dir, "kept"); asked = [];
    mkdirSync(join(own, "a"), { recursive: true });
    for (const [p, t] of Object.entries(FIRST)) writeFileSync(join(own, p), t);
    writeFileSync(join(own, "files.json"), list(10, FIRST));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("fetches only what's new, and has it from the next start on", async () => {
    const f = new Files(own, kept, site(20, NEXT));
    expect(await f.update()).toBe("ready");
    expect(asked.sort()).toEqual(["a/new.bin", "files.json", "index.html"]);
    expect(text(f, "index.html")).toBe("one");
    const g = new Files(own, kept, site(20, NEXT));
    expect([text(g, "index.html"), text(g, "a/same.bin"), text(g, "a/new.bin"), text(g, "a/gone.bin")]).toEqual(["two", "same", "new", null]);
    expect(await g.update()).toBe("latest");
  });
  it("changes nothing when a file isn't what it should be, or there's no line", async () => {
    expect(await new Files(own, kept, site(20, NEXT, "a/new.bin")).update()).toBe("failed");
    expect(await new Files(own, kept, async () => { throw new Error("no line"); }).update()).toBe("failed");
    const f = new Files(own, kept, site(20, NEXT));
    expect([f.now.at, text(f, "index.html")]).toEqual([10, "one"]);
  });
  it("takes no file from outside the game, whatever the list says", async () => {
    for (const p of ["../out.txt", "/etc/x", "a/../../x", "C:/x", "a\\x"]) expect(await new Files(own, kept, site(20, { ...NEXT, [p]: "x" })).update()).toBe("failed");
  });
  it("gives way to a newer program, and throws out what's used no more", async () => {
    await new Files(own, kept, site(20, NEXT)).update();
    writeFileSync(join(own, "files.json"), list(30, FIRST));
    const f = new Files(own, kept, site(30, FIRST));
    expect(text(f, "index.html")).toBe("one");
    expect(readdirSync(kept)).toEqual(["now.json"]);
  });
  it("says so in the menu", () => {
    expect(updateText({ doing: "fetching", done: 0.426 })).toBe("Getting the update: 42%");
    expect(updateText({ doing: "ready", done: 1 })).toMatch(/next time/);
    expect(updateText({ doing: "failed", done: 0 })).toBeNull();
  });
});

it("names the graphics card plainly", () => {
  expect(plainCard("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("NVIDIA GeForce RTX 3060");
  expect(plainCard("ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("Intel(R) UHD Graphics 630");
  expect(plainCard("ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)")).toBe("Apple M2");
});

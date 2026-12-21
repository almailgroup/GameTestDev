import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRetry } from "../src/world/real/fetchRetry";

const reply = (status: number) => new Response(status === 200 ? "ok" : null, { status });
afterEach(() => vi.unstubAllGlobals());

describe("fetchRetry", () => {
  it("tries again after a 503 and returns the good reply", async () => {
    const f = vi.fn().mockResolvedValueOnce(reply(503)).mockResolvedValueOnce(reply(200));
    vi.stubGlobal("fetch", f);
    const r = await fetchRetry("x", 4, 1);
    expect(r.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("returns a 404 at once (a tile of open sea)", async () => {
    const f = vi.fn().mockResolvedValue(reply(404));
    vi.stubGlobal("fetch", f);
    expect((await fetchRetry("x", 4, 1)).status).toBe(404);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("tries again when the request fails outright, and gives up after the last try", async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError("net")).mockResolvedValueOnce(reply(200));
    vi.stubGlobal("fetch", f);
    expect((await fetchRetry("x", 4, 1)).status).toBe(200);
    const g = vi.fn().mockResolvedValue(reply(502));
    vi.stubGlobal("fetch", g);
    expect((await fetchRetry("x", 3, 1)).status).toBe(502);
    expect(g).toHaveBeenCalledTimes(3);
  });
});

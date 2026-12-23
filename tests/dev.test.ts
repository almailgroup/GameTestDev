import { describe, expect, it } from "vitest";
import { devMode, devOption } from "../src/engine/core/dev";

describe("the developer gate", () => {
  it("is open with dev=1 in the address, and only then", () => {
    expect(devMode("?dev=1")).toBe(true);
    expect(devMode("?world=small&dev=1")).toBe(true);
    for (const q of ["", "?dev", "?dev=0", "?dev=true", "?develop=1"]) expect(devMode(q), q).toBe(false);
  });

  it("the working build takes the address's options as they come; a published one only with dev=1", () => {
    expect(devOption("time", "?time=18", true)).toBe("18");
    expect(devOption("time", "?time=18", false)).toBeNull();
    expect(devOption("time", "?time=18&dev=1", false)).toBe("18");
    expect(devOption("time", "?day=0", true)).toBeNull();
  });
});

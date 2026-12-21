import { describe, expect, it } from "vitest";
import { absoluteBase } from "../src/world/real/blocksBuilder";

// The buildings worker lives at /<site>/assets/<chunk>.js in a build. A relative data path such as
// "./assets/real/" sent to it resolved to /<site>/assets/assets/real/ and every building 404ed on
// the live site; the page now sends it an absolute path.
describe("buildings worker data path", () => {
  it("resolves a relative base against the page, not the worker", () => {
    expect(absoluteBase("./assets/real/", "https://example.org/GameTestDev/?world=real"))
      .toBe("https://example.org/GameTestDev/assets/real/");
    expect(absoluteBase("/assets/real/", "http://127.0.0.1:5173/")).toBe("http://127.0.0.1:5173/assets/real/");
  });
  it("leaves the base alone where there is no page", () => {
    expect(absoluteBase("./assets/real/", undefined)).toBe("./assets/real/");
  });
});

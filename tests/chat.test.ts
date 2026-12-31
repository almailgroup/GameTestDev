import { describe, expect, it } from "vitest";
import { clean, LONG } from "../src/playground/online/Chat";

describe("the chat", () => {
  it("shows one plain line of what somebody's sent, and nothing else", () => {
    expect(clean("  hello \n there\u0000 ")).toBe("hello there"); expect(clean("مرحبا يا شباب")).toBe("مرحبا يا شباب"); expect(clean("a\u202Eb")).toBe("a b"); expect(clean({ a: 1 })).toBe(""); expect(clean("x".repeat(900)).length).toBe(LONG);
  });
});

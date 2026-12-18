import { describe, expect, it } from "vitest";
import { Bank, formatKwd, parseKwd } from "../src/engine/phone/bank";

const memory = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } };
};

describe("bank (Kuwaiti dinars, in fils)", () => {
  it("formats and reads amounts with three decimals", () => {
    expect(formatKwd(1_250_500)).toBe("1,250.500");
    expect(formatKwd(-1_750)).toBe("−1.750");
    expect(parseKwd("12.5")).toBe(12_500);
    expect(parseKwd("0.005")).toBe(5);
    expect(parseKwd("1.2345")).toBeNull();
    expect(parseKwd("")).toBeNull();
  });

  it("sends and transfers exactly, refuses what isn't there, and keeps it", () => {
    const store = memory();
    const b = new Bank(store);
    const total = b.total;
    expect(b.send("Noura Al-Kandari", 100_250)).toBeNull();
    expect(b.state.balances.current).toBe(1_250_500 - 100_250);
    expect(b.transfer("savings", 500_000)).toBeNull();
    expect(b.total).toBe(total - 100_250);
    expect(b.send("Noura Al-Kandari", 99_999_999)).toMatch(/Not enough/);
    expect(b.transfer("current", 0)).toMatch(/amount/);
    expect(new Bank(store).state.balances).toEqual(b.state.balances);
  });
});

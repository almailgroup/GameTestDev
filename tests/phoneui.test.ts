import { describe, expect, it } from "vitest";
import { Hand } from "./helpers/phone";

describe("the phone, by a controller alone", () => {
  it("unlocks, opens the bank, sends money, and goes home", async () => {
    const h = new Hand();
    h.ui.wake(); await h.run(0.5);
    expect(h.ui.isLocked).toBe(true);
    await h.pad({ press: true }, 1);
    expect(h.ui.isLocked).toBe(false);
    expect(h.ui.front).toBe(null);
    await h.reach("icon-money");
    await h.run(0.5);
    expect(h.ui.front).toBe("money");
    const had = h.ui.bank.state.balances.current;
    await h.reach("action");
    expect(h.said()).toContain("Send to");
    await h.reach("Noura Al-Kandari");
    await h.reach("One more"); await h.reach("One more"); await h.reach("pad-5"); // 25
    await h.reach("action");
    expect(h.said()).toContain("Sent to Noura Al-Kandari");
    expect(h.ui.bank.state.balances.current).toBe(had - 25_000);
    await h.pad({ back: true }, 1);
    expect(h.said()).toContain("Total balance");
    await h.pad({ back: true }, 1);
    expect(h.ui.front).toBe(null);
  });
});

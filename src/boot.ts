// The page's first script, and a small one: the Earth's up while the game itself is still being fetched.
import { report, wantsReport } from "./engine/core/lastStart";
import { opening } from "./intro/opening";

if (wantsReport()) { opening.status.style.whiteSpace = "pre-line"; opening.status.textContent = report(); }
else {
  import("./main").catch(e => {
    console.error(e);
    opening.trouble("Nation 965 couldn't be loaded. Check your connection and reload the page.");
  });
  // the main menu's what you see first, the Earth once you've chosen how to play (`?intro=0` goes straight in)
  if (new URLSearchParams(location.search).get("intro") !== "0") {
    let go = () => {};
    opening.chosen = new Promise(r => { go = r; });
    const earth = () => { opening.el.classList.remove("held"); go(); };
    opening.el.classList.add("held");
    opening.gate = import("./playground/online/welcome").then(m => m.welcome(earth)).catch(e => { console.error(e); earth(); });
  }
}

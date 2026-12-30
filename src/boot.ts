// The page's first script, and a small one: the Earth's up while the game itself is still being fetched.
import { report, wantsReport } from "./engine/core/lastStart";
import { opening } from "./intro/opening";

if (wantsReport()) { opening.status.style.whiteSpace = "pre-line"; opening.status.textContent = report(); }
else {
  import("./main").catch(e => {
    console.error(e);
    opening.trouble("Nation 965 couldn't be loaded. Check your connection and reload the page.");
  });
  // an account, or playing solo: chosen while the game loads (`?intro=0` goes straight in)
  if (new URLSearchParams(location.search).get("intro") !== "0")
    opening.gate = import("./playground/online/welcome").then(m => m.welcome(opening.el)).catch(e => { console.error(e); });
}

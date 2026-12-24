// The page's first script, and a small one: the Earth's up while the game itself is still being fetched.
import { opening } from "./intro/opening";

import("./main").catch(e => {
  console.error(e);
  opening.trouble("Nation 965 couldn't be loaded. Check your connection and reload the page.");
});

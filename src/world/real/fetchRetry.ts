/**
 * fetch, tried again when the server stumbles: a 5xx or 429, or the request failing outright, is
 * tried up to `tries` times in all, with a short growing wait between. Anything else (a 404 for a
 * tile of open sea among them) comes back at once. Without this one passing hiccup on the host
 * leaves a patch of the map missing until the page is reloaded.
 */
export async function fetchRetry(url: string, tries = 4, wait = 400): Promise<Response> {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(url);
      if (k >= tries || (r.status < 500 && r.status !== 429)) return r;
    } catch (e) {
      if (k >= tries) throw e;
    }
    await new Promise(res => setTimeout(res, wait * k));
  }
}

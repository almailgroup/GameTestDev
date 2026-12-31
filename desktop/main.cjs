// Nation 965 as a program. The game is the website's build, unchanged, read from this computer (`game`, beside the program):
// solo needs no line. It's given the website's address, so the account service, the session server and YouTube know it.
const { app, BrowserWindow, ipcMain, net, protocol, session, shell } = require("electron");
const { mkdirSync, writeFileSync } = require("node:fs");
const { extname, join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { Files } = require("./update.cjs");

const SITE = "https://almailgroup.github.io", HOME = "/Nation965/";
const GAME = app.isPackaged ? join(process.resourcesPath, "game") : join(__dirname, "game");
const KINDS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".md": "text/markdown; charset=utf-8" };
const smoke = process.argv.find(a => a.startsWith("--smoke="))?.slice(8);

// (a laptop's own strong graphics card, not the one in its processor; and sound without a click first)
app.commandLine.appendSwitch("force_high_performance_gpu");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
if (!app.requestSingleInstanceLock()) app.quit();

const fromSite = async path => {
  const r = await net.fetch(SITE + HOME + path.split("/").map(encodeURIComponent).join("/"), { bypassCustomProtocolHandlers: true, cache: "no-store" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`); return Buffer.from(await r.arrayBuffer());
};
let files = null;

/** a page's address as a file of the game's; null: not one of its own */
function fileFor(url) {
  const u = new URL(url); if (u.origin !== SITE || !u.pathname.startsWith(HOME)) return null;
  let path; try { path = decodeURIComponent(u.pathname.slice(HOME.length)) || "index.html"; } catch { return null; }
  return files.find(path);
}
async function answer(request) {
  if (new URL(request.url).origin !== SITE) return net.fetch(request, { bypassCustomProtocolHandlers: true });
  const at = fileFor(request.url); if (!at) return new Response("", { status: 404 });
  const got = await net.fetch(pathToFileURL(at).href), headers = new Headers(got.headers), kind = KINDS[extname(new URL(request.url).pathname).toLowerCase() || ".html"]; if (kind) headers.set("Content-Type", kind);
  return new Response(got.body, { status: got.status, headers });
}

let win = null;
function open() {
  win = new BrowserWindow({ title: "Nation 965", backgroundColor: "#000000", width: 1600, height: 900, show: false, fullscreen: !smoke, autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
  win.removeMenu(); win.once("ready-to-show", () => win.show()); win.on("closed", () => { win = null; });
  // (links go to the player's own browser; the game's window only ever shows the game)
  const out = url => { if (/^https:\/\//.test(url)) void shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith(SITE + HOME)) return { action: "allow" }; out(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(SITE + HOME)) { e.preventDefault(); out(url); } });
  win.webContents.on("before-input-event", (e, k) => { if (k.type === "keyDown" && (k.key === "F11" || (k.alt && k.key === "Enter"))) { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); } });
  if (smoke) void check(win); else void win.loadURL(SITE + HOME);
}

/** Does it start: the menu, then into the game; pictures and what went wrong, in `smoke`'s folder. */
async function check(w) {
  mkdirSync(smoke, { recursive: true }); const said = [], page = w.webContents, wait = ms => new Promise(r => setTimeout(r, ms));
  page.on("console-message", e => { if ((e.level === "error" || e.level === "warning") && !said.some(t => t.slice(-60) === `${e.level}: ${e.message}`.slice(0, 400).slice(-60))) said.push(`${e.level}: ${e.message}`.slice(0, 400)); }); page.on("render-process-gone", (_e, d) => said.push(`gone: ${d.reason}`));
  const ask = js => page.executeJavaScript(js).catch(e => String(e)), picture = async n => writeFileSync(join(smoke, `${n}.png`), (await page.capturePage()).toPNG()), until = async (js, s) => { for (let i = 0; i < s; i++) { if (await ask(js) === true) return true; await wait(1000); } return false; };
  void w.loadURL(SITE + HOME); const menu = await until("!!document.querySelector('.mm-list button')", 60); await wait(3000); await picture("menu");
  const update = await files.update(); const quit = await ask("[...document.querySelectorAll('.mm-cap')].some(e => e.textContent === 'Quit game')");
  await ask("document.querySelector('.mm-list button').click()"); const game = await until("!document.querySelector('.mm') && !!document.querySelector('canvas') && !!document.querySelector('.minimap, .mini-map, [class*=minimap]')", 240); for (const k of [1, 2, 3, 4, 5]) { await wait(20000); await picture(`game${k}`); }
  writeFileSync(join(smoke, "result.json"), JSON.stringify({ menu, quit, game, update, why: files.why, gpu: app.getGPUFeatureStatus(), said: said.slice(0, 40) }, null, 1)); app.exit(menu && quit === true && game ? 0 : 1);
}

app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on("window-all-closed", () => app.quit());
ipcMain.on("quit", e => { if (win && e.sender === win.webContents) app.quit(); });
ipcMain.handle("update", () => files.state);
app.whenReady().then(() => {
  files = new Files(GAME, join(app.getPath("userData"), "game"), fromSite);
  files.onChange = s => win?.webContents.send("update", s);
  protocol.handle("https", answer);
  session.defaultSession.setPermissionRequestHandler((_w, what, say) => say(["pointerLock", "fullscreen", "screen-wake-lock"].includes(what)));
  open(); if (!smoke) setTimeout(() => void files.update(), 4000);
});

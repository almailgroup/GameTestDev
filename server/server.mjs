// Nation 965's session server: one session, up to 48 players. It only listens inside this computer (127.0.0.1); the web
// server in front of it (Caddy or nginx) has the certificate and passes wss:// on.
//
// Started by systemd as the first player comes (deploy/nation965.socket), it stops by itself once nobody's been in it for
// EMPTY_MINUTES. Run by hand it listens on PORT.
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { MOST, Session, TURNS, VERSION } from "./session.mjs";
import { Who } from "./who.mjs";

const env = process.env, PORT = Number(env.PORT) || 7100, EMPTY = (Number(env.EMPTY_MINUTES) || 5) * 60_000;
const FROM = (env.ORIGINS || "https://almailgroup.github.io,https://nation965.com,https://www.nation965.com").split(",").map(s => s.trim());
const who = new Who({ url: env.SUPABASE_URL || "https://iisnswubgndzlhuxvdpo.supabase.co", key: env.SUPABASE_KEY || "sb_publishable_-I-OT0nZRFtGTJNFiHWhnQ_LzhgxkU4" });
const session = new Session(), say = (...a) => console.log(new Date().toISOString(), ...a);

const web = createServer((q, r) => {
  const ok = q.method === "GET" && q.url?.split("?")[0] === "/status", from = q.headers.origin;
  r.writeHead(ok ? 200 : 404, { "Content-Type": "application/json", "Cache-Control": "no-store", ...(from && FROM.includes(from) ? { "Access-Control-Allow-Origin": from, Vary: "Origin" } : {}) });
  r.end(ok ? JSON.stringify({ players: session.size, most: MOST, version: VERSION }) : "{}");
});
const sockets = new WebSocketServer({ server: web, path: "/play", maxPayload: 8192, perMessageDeflate: false, verifyClient: i => FROM.includes(i.origin) });

let waiting = 0, empty = Date.now();
sockets.on("connection", ws => {
  if (waiting >= 120) { ws.close(1013, "busy"); return; }
  waiting++;
  let me = null, joining = false, stopped = false, heard = Date.now(), room = 60;
  const settled = () => { if (!stopped) { stopped = true; waiting--; } };
  const late = setTimeout(() => ws.close(4000, "join"), 15_000);
  const line = {
    // (somebody whose line can't keep up misses a turn: old places are no use to them)
    send: d => { if (ws.readyState === ws.OPEN && (typeof d === "string" || ws.bufferedAmount < 65536)) ws.send(d); },
    close: (code, why) => { me = null; ws.close(code, why); },
  };
  const alive = setInterval(() => {
    room = 60;
    if (Date.now() - heard > 20_000) ws.terminate();
  }, 1000);
  ws.on("message", async (data, binary) => {
    heard = Date.now();
    if (--room < 0) { if (room < -400) ws.close(4002, "too much"); return; }
    if (binary) { if (me && !session.moved(me, data)) session.nearby(me, data); return; }
    let m;
    try { m = JSON.parse(data.toString()); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (me) {
      if (m.t === "ping") { me.ping = Math.max(0, Math.min(9999, Math.round(Number(m.last) || 0))); line.send(JSON.stringify({ t: "pong", n: Number(m.n) || 0, at: Date.now() })); }
      else if (m.t === "look") session.dressed(me, m.look);
      else if (m.t === "do") session.did(me, m.what, m.near);
      else if (m.t === "set") session.set(me, m.key, m.value);
      return;
    }
    if (m.t !== "join" || joining) return;
    joining = true;
    if (m.v !== VERSION) { ws.close(4003, "version"); return; }
    let known = null;
    try { known = await who.of(m.token); } catch (e) { say("sign-in check failed:", e instanceof Error ? e.message : e); ws.close(1013, "accounts"); return; }
    if (ws.readyState !== ws.OPEN) return;
    if (!known) { ws.close(4004, "account"); return; }
    me = session.join(line, { ...known, look: m.look });
    if (!me) { ws.close(4005, "full"); return; }
    clearTimeout(late);
    settled();
    say("in:", session.size, "playing");
  });
  ws.on("error", () => {});
  ws.on("close", () => {
    clearTimeout(late); clearInterval(alive); settled();
    if (me) { session.leave(me.id); me = null; say("out:", session.size, "playing"); }
  });
});

setInterval(() => session.step(), 1000 / TURNS);
setInterval(() => {
  if (session.size || waiting) empty = Date.now();
  else if (env.LISTEN_FDS && Date.now() - empty > EMPTY) { say("nobody's here: stopping"); process.exit(0); }
}, 5000);
const stop = () => { for (const ws of sockets.clients) ws.close(1012, "restart"); setTimeout(() => process.exit(0), 300); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);
// (systemd holds the port while nothing runs, and hands it over as number 3)
web.listen(env.LISTEN_FDS ? { fd: 3 } : { port: PORT, host: "127.0.0.1" }, () => say("ready", env.LISTEN_FDS ? "(from systemd)" : `on 127.0.0.1:${PORT}`));

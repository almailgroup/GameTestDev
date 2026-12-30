// Builds the soundscape's loops (public/assets/audio/) from Freesound's previews of four CC0
// recordings (see public/assets/audio/CREDITS.md). Needs ffmpeg (with libopus) on the path.
//
//   node tools/build-audio.mjs /path/to/downloads [only these files' names…]
//
// The folder holds each recording's preview as <id>.mp3, from
// https://cdn.freesound.org/previews/<first 3 digits>/<id>_<user id>-hq.mp3 (the ids are below).
// Each is mixed to mono, loudness-normalised, cut to a loop whose tail is blended over its head
// (an equal-power crossfade, so it loops without a seam), and encoded as Opus/Ogg and AAC/MP4.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const RATE = 48000;
/** id: [file, start s, loop length s, crossfade s] */
const CLIPS = {
  666714: ["souq-chatter", 21.5, 16.5, 1.5],
  587177: ["grill-sizzle", 2.0, 14, 1.0],
  838025: ["waves-seawall", 0.5, 29, 2.0],
  181563: ["fire-crackle", 1.0, 23, 1.0],
  237974: ["rocket-motor", 0.3, 5.6, 1.2],
};

/** … and those played once: id: [file, start s, length s, how long it dies away at the end, s] */
const ONCE = {
  182794: ["rocket-launch", 7.24, 10.8, 5],
  262436: ["blast", 3.8, 4.1, 2],
};

const src = process.argv[2];
if (!src) { console.error("usage: node tools/build-audio.mjs /path/to/downloads"); process.exit(1); }
const out = resolve("public/assets/audio"), tmp = mkdtempSync(join(tmpdir(), "audio-"));
const ff = (...args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
try {
  for (const [id, [name, start, length, xfade]] of Object.entries(CLIPS)) {
    if (process.argv[3] && !process.argv.slice(3).includes(name)) continue;
    const raw = join(tmp, `${id}.f32`), loop = join(tmp, `${name}.f32`);
    ff("-i", join(src, `${id}.mp3`), "-ac", "1", "-ar", String(RATE), "-af", "loudnorm=I=-20:TP=-2:LRA=11", "-f", "f32le", raw);
    const b = readFileSync(raw), a = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
    const s = Math.round(start * RATE), n = Math.round(length * RATE), x = Math.round(xfade * RATE);
    if (s + n + x > a.length) throw new Error(`${name}: the recording is too short for that cut`);
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (i < x) { const t = (i / (x - 1)) * Math.PI / 2; o[i] = a[s + i] * Math.sin(t) + a[s + n + i] * Math.cos(t); }
      else o[i] = a[s + i];
    }
    writeFileSync(loop, Buffer.from(o.buffer));
    const input = ["-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", loop];
    ff(...input, "-c:a", "libopus", "-b:a", "36k", "-vbr", "on", "-application", "audio", "-map_metadata", "-1", join(out, `${name}.ogg`));
    ff(...input, "-ar", "44100", "-c:a", "aac", "-b:a", "48k", "-map_metadata", "-1", "-movflags", "+faststart", join(out, `${name}.m4a`));
    console.log(`${name}: ${length} s`);
  }
  for (const [id, [name, start, length, dies]] of Object.entries(ONCE)) {
    if (process.argv[3] && !process.argv.slice(3).includes(name)) continue;
    const raw = join(tmp, `${id}.f32`); ff("-ss", String(start), "-t", String(length), "-i", join(src, `${id}.mp3`), "-ac", "1", "-ar", String(RATE), "-f", "f32le", raw);
    const b = readFileSync(raw), a = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4), top = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0), end = dies * RATE;
    for (let i = 0; i < a.length; i++) a[i] *= 0.92 / top * Math.min(1, i / 90) * Math.min(1, (a.length - i) / end) ** 1.5;
    writeFileSync(raw, Buffer.from(a.buffer, a.byteOffset, a.byteLength)); const input = ["-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", raw];
    ff(...input, "-c:a", "libopus", "-b:a", "56k", "-vbr", "on", "-application", "audio", "-map_metadata", "-1", join(out, `${name}.ogg`));
    ff(...input, "-ar", "44100", "-c:a", "aac", "-b:a", "72k", "-map_metadata", "-1", "-movflags", "+faststart", join(out, `${name}.m4a`));
    console.log(`${name}: ${length} s`);
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }

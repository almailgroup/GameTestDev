/**
 * The asphalt's joins made one height. Where two roads' asphalt meets, each comes there at its own height:
 * the map's, brought together over the metres before (level.ts), but not to the last centimetre, and a road
 * on a slope is cut along a line its own corners know nothing of. So here each piece laid after another takes
 * that one's height wherever it touches it, and whatever shares that corner with it goes along.
 * What's further apart than that has a wall between (sides.ts HELD).
 */
import { area, inside, type Poly, S, sampleAt, Tag, yRange } from "./poly";
import type { Frag, Surface } from "./surface";

/** joins further apart than this aren't joins, m; nearer than that they're met already */
const MOST = 0.3, LEAST = 0.003;
/** the same place, m; the same height */
const HERE = 0.003, SAME = 0.012;

/** where on a polygon's outline a place is: its corner, or how far along the edge from it (-1: neither) */
const AT: [number, number] = [-1, 0];
function outline(p: Poly, x: number, z: number): typeof AT {
  const v = p.v, n = v.length / S;
  AT[0] = -1; AT[1] = 0;
  for (let i = 0; i < n; i++) if (Math.abs(v[i * S]! - x) < HERE && Math.abs(v[i * S + 1]! - z) < HERE) { AT[0] = i; return AT; }
  for (let i = 0; i < n; i++) {
    const a = i * S, b = (i + 1) % n * S, dx = v[b]! - v[a]!, dz = v[b + 1]! - v[a + 1]!, ll = dx * dx + dz * dz;
    const t = ((x - v[a]!) * dx + (z - v[a + 1]!) * dz) / ll;
    if (t > 0 && t < 1 && Math.abs((x - v[a]!) * dz - (z - v[a + 1]!) * dx) < HERE * Math.sqrt(ll)) { AT[0] = i; AT[1] = t; return AT; }
  }
  return AT;
}
const heightAt = (p: Poly, [i, t]: typeof AT) => { const a = p.v[i * S + 2]!; return t ? a + (p.v[(i + 1) % (p.v.length / S) * S + 2]! - a) * t : a; };

export function weld(surf: Surface): void {
  const { set } = surf, frags = set.frags, buf: number[] = [], buf2: number[] = [], split = new Set<number>();
  /** its corner there (made, if it has none) to this height */
  const put = (f: Frag, k: number, [i, t]: typeof AT, y: number) => {
    const p = f.p;
    if (f.whole) f.p = { v: p.v.slice(), t: p.t.slice() };
    const q = f.p, v = q.v;
    f.whole = false;
    if (t) {
      const n = v.length / S, a = i * S, b = (i + 1) % n * S, mid: number[] = [];
      for (let c = 0; c < S; c++) mid.push(v[a + c]! + (v[b + c]! - v[a + c]!) * t);
      v.splice(a + S, 0, ...mid); q.t.splice(i + 1, 0, q.t[i]!);
      q.e = undefined;
      i++;
      split.add(k);
    }
    const o = i * S, d = y - v[o + 2]!;
    v[o + 2] = y; v[o + 3]! += d;
    [f.y0, f.y1] = yRange(q);
  };
  for (let k = 1; k < frags.length; k++) {
    const f = frags[k]!;
    if (f.whole) continue;
    const b = f.box, at: number[] = [];
    const found = (x: number, z: number, y: number, h: number) => {
      const d = Math.abs(h - y);
      if (d < LEAST || d > MOST) return;
      for (let q = 0; q < at.length; q += 4) if (Math.abs(at[q]! - x) < HERE && Math.abs(at[q + 1]! - z) < HERE) return;
      at.push(x, z, y, h);
    };
    for (const g of set.near({ x0: b.x0 - HERE, z0: b.z0 - HERE, x1: b.x1 + HERE, z1: b.z1 + HERE }, buf).sort((p, q) => p - q)) {
      if (g >= k) break;
      const e = frags[g]!, eb = e.box;
      if (eb.x0 > b.x1 + HERE || eb.x1 < b.x0 - HERE || eb.z0 > b.z1 + HERE || eb.z1 < b.z0 - HERE || e.y0 > f.y1 + MOST || e.y1 < f.y0 - MOST) continue;
      const v = f.p.v, w = e.p.v;
      for (let i = 0; i < v.length; i += S) if (inside(e.p, v[i]!, v[i + 1]!, -HERE)) found(v[i]!, v[i + 1]!, v[i + 2]!, sampleAt(e.p, v[i]!, v[i + 1]!, 2));
      for (let i = 0; i < w.length; i += S) {
        const x = w[i]!, z = w[i + 1]!;
        if (x < b.x0 - HERE || x > b.x1 + HERE || z < b.z0 - HERE || z > b.z1 + HERE) continue;
        const o = outline(f.p, x, z);
        if (o[0] >= 0 && o[1]) found(x, z, heightAt(f.p, o), w[i + 2]!);
      }
    }
    for (let q = 0; q < at.length; q += 4) {
      const x = at[q]!, z = at[q + 1]!, y = at[q + 2]!, h = at[q + 3]!;
      for (const g of set.near({ x0: x - HERE, z0: z - HERE, x1: x + HERE, z1: z + HERE }, buf2)) {
        const e = frags[g]!;
        if (e.y0 > y + SAME || e.y1 < y - SAME) continue;
        const o = outline(e.p, x, z);
        if (o[0] >= 0 && Math.abs(heightAt(e.p, o) - y) < SAME) put(e, g, o, h);
      }
    }
  }
  // (each is drawn as a fan from its first corner: that one mustn't have a new one on an edge of its own)
  for (const k of split) {
    const f = frags[k]!, v = f.p.v, n = v.length / S;
    const flat = (i: number) => { const a = (i + n - 1) % n * S, b = i * S, c = (i + 1) % n * S, ux = v[b]! - v[a]!, uz = v[b + 1]! - v[a + 1]!, wx = v[c]! - v[b]!, wz = v[c + 1]! - v[b + 1]!; return Math.abs(ux * wz - uz * wx) < HERE * 2 * Math.max(Math.hypot(ux, uz), Math.hypot(wx, wz)); };
    const dull = Array.from({ length: n }, (_, i) => flat(i));
    let first = -1;
    for (let i = 0; i < n && first < 0; i++) if (!dull[i] && !dull[(i + 1) % n] && !dull[(i + n - 1) % n]) first = i;
    if (first === 0) continue;
    if (first > 0) { f.p = { v: [...v.slice(first * S), ...v.slice(0, first * S)], t: [...f.p.t.slice(first), ...f.p.t.slice(0, first)] }; continue; }
    // (no such corner: from its middle, a piece to each edge)
    const mid = new Array<number>(S).fill(0), was = f.p;
    for (let i = 0; i < v.length; i++) mid[i % S]! += v[i]! / n;
    let one = true;
    for (let i = 0; i < n; i++) {
      const p: Poly = { v: [...mid, ...v.slice(i * S, i * S + S), ...v.slice((i + 1) % n * S, (i + 1) % n * S + S)], t: [Tag.X, was.t[i]!, Tag.X] };
      if (area(p) < 1e-5) continue;
      const [y0, y1] = yRange(p), xs = [p.v[0]!, p.v[S]!, p.v[2 * S]!], zs = [p.v[1]!, p.v[S + 1]!, p.v[2 * S + 1]!], box = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
      if (one) { Object.assign(f, { p, box, y0, y1 }); one = false; continue; }
      surf.byItem[f.item]!.push(frags.length);
      set.add({ p, item: f.item, box, y0, y1, whole: false });
    }
  }
}

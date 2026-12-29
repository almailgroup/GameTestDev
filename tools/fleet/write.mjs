import { writeFileSync } from "node:fs";

/**
 * A plane as the game reads it (src/world/real/airfield/planeModel.ts), in two files: <name>.bin, a header, the gear's poses and
 * the two coarser levels, all that's needed from more than a stone's throw off; <name>-fine.bin, the finest. A corner: its place as
 * i16 (metres times `places`), its facing (i8, or i16), its place in the paint's picture, colour, and roughness, metal, how lit, bone.
 */
export function writePlane(out, head, pose, lods, { places, small }) {
  const u16 = q => Math.max(0, Math.min(65535, Math.round(q * 65535))), u8 = q => Math.max(0, Math.min(255, Math.round(q * 255))), one = small ? 127 : 32767;
  const write = (file, head, pose, lods) => {
    const said = JSON.stringify(head), text = new TextEncoder().encode(said.padEnd(Math.ceil(said.length / 4) * 4)), chunks = [];
    const push = a => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); chunks.push(b); const pad = (4 - b.length % 4) % 4; if (pad) chunks.push(new Uint8Array(pad)); };
    push(new Uint32Array([0x504c4e32, text.length])); push(text); if (pose) push(pose);
    for (const { verts, index } of lods) {
      const n = verts.length, pos = new Int16Array(n * 4), nor = new (small ? Int8Array : Int16Array)(n * 4), uv = new Uint16Array(n * 2), colour = new Uint8Array(n * 4), sf = new Uint8Array(n * 4), lit = verts[0].length > 14 ? 1 : 0;
      verts.forEach((v, i) => { for (let q = 0; q < 3; q++) { pos[i * 4 + q] = Math.round(v[q] * places); nor[i * 4 + q] = Math.round(v[3 + q] * one); colour[i * 4 + q] = u8(v[8 + q]); } colour[i * 4 + 3] = 255; uv[i * 2] = u16(v[6]); uv[i * 2 + 1] = u16(v[7]); sf.set([u8(v[11]), u8(v[12]), lit ? u8(v[13]) : 0, v[13 + lit]], i * 4); });
      for (const a of [pos, nor, uv, colour, sf, n > 65535 ? new Uint32Array(index) : new Uint16Array(index)]) push(a);
    }
    const all = Buffer.concat(chunks); writeFileSync(file, all); return `${Math.round(all.length / 1024)} KB`;
  };
  const info = lods.map(l => ({ verts: l.verts.length, index: l.index.length, ranges: l.ranges })), more = { scale: 1 / places, normals: small ? 1 : 2 };
  console.log(out, write(out, { ...head, ...more, lods: info.slice(1) }, pose, lods.slice(1)), "+", write(out.replace(/\.bin$/, "-fine.bin"), { type: head.type, ...more, lods: info.slice(0, 1) }, null, lods.slice(0, 1)));
}

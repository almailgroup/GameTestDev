/**
 * The credits page (credits.html, from the pause menu): who made what's in the game. The models',
 * people's, signs' and sounds' come from the CREDITS.md beside their files, as their licences ask;
 * the map's and the textures' (ASSETS.md) are here.
 */
export interface CreditPart { title: string; /** the folder under assets/ with its CREDITS.md */ folder?: string; /** or its lines here, in the same markdown */ text?: string }

export const CREDITS: readonly CreditPart[] = [
  { title: "The map", text: `
Streets, coast, buildings, land use, places, power lines and oil fields: **© OpenStreetMap contributors**, [ODbL 1.0](https://www.openstreetmap.org/copyright). The tiles made from it are under the same licence, in the [project's repository](https://github.com/almailgroup/GameTestDev). The roads are the [Humanitarian OpenStreetMap Team's](https://www.hotosm.org) export.

Land cover: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, [CC BY 4.0](https://esa-worldcover.org/en/data-access).

Newer suburbs: 10m Annual Land Use Land Cover 2024, Impact Observatory, Microsoft and Esri, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Which homes are villas and which are flats, and how high: worked out from the Global Human Settlement Layer, European Commission, Joint Research Centre, © European Union, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Pesaresi M., Politis P. (2023): [GHS-BUILT-H R2023A](https://doi.org/10.2905/85005901-3A49-48DD-9D19-6261354F56FE) and [GHS-BUILT-S R2023A](https://doi.org/10.2905/9F06F36F-4B11-47EC-ABB0-4F8B7B1D72EA). Changed: read over each street block and building.

The small map's coastline: traced from [Sentinel-2 cloudless 2016](https://cloudless.eox.at) by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Borders: [Natural Earth](https://www.naturalearthdata.com), public domain.

The heights of the land are made up to look like Kuwait's.` },
  { title: "Vehicles", folder: "vehicles" },
  { title: "The air force", folder: "military" },
  { title: "People", folder: "characters/people" },
  { title: "Movement", text: `
The motion-captured walking, running, jumping and climbing, and the orange mannequin: Epic Games' Game Animation Sample.

Other animations and the shared skeleton: [Quaternius](https://quaternius.com), Universal Animation Library 1 and 2, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).` },
  { title: "Trees", folder: "trees" },
  { title: "Things in the streets and the desert", folder: "props" },
  { title: "Road signs", folder: "signs" },
  { title: "Sounds", folder: "audio" },
  { title: "Ground, roads and sea", text: `
Asphalt: "Asphalt 015" by [ambientCG](https://ambientcg.com/a/Asphalt015) (Lennart Demes), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Sand: from "Ground 093 A" and "Ground 093 C" by [ambientCG](https://ambientcg.com/a/Ground093A) (Lennart Demes), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

The sea: after "ShoreLine – Stylized Water for URP" by HardArtcore; the pictures of its ripples, foam and light are our own.

The number plates' lettering: Noto Naskh Arabic (© The Noto Project Authors) and Liberation Sans (© Red Hat, Inc.), SIL Open Font License 1.1.` },
  { title: "The planes", text: `
["DC-10-30 FedEx"](https://sketchfab.com/3d-models/dc-10-30-fedex-b71df28e7cf1464dadd04b6f0e076c77) by mudkipz321, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: made lighter, its size put right and its moving parts jointed. The other airliners were built for this game, to their real sizes and after the proportions of [boeing 777 aeroflot](https://sketchfab.com/3d-models/32c3ca1705bc4c05b5ea3b9052241491) by tnikita, [airbus a330](https://sketchfab.com/3d-models/9f40c75533df4faf9de1854fb36add80) by 1883, [Airbus A320-200 V2](https://sketchfab.com/3d-models/c078f9af15884a6b820c7e778831b110) by fDlruosne, [Boeing787](https://sketchfab.com/3d-models/b6984cf34f894d3d9ca3b696dca1c77a) by manilov.ap, [Delta Airlines Airbus A350-900](https://sketchfab.com/3d-models/b108d460122f4113960e000fc6f2ad44) by Tyler_Dave, [Airbus-A380](https://sketchfab.com/3d-models/49687e726121405d96c7d5be03b5673a) by davidmarton1987, all [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The airlines' names and emblems belong to their owners, who have no part in this game.
` },
  { title: "The moon", text: `
["The Moon"](https://sketchfab.com/3d-models/the-moon-9916fcec59f04b07b3e8d7f077dc3ded) by SebastianSosnowski, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: its surface pictures made smaller and drawn on the game's own moon.
` },
  { title: "The Earth as the game opens", text: `
["Earth"](https://sketchfab.com/3d-models/earth-5f9c35be31a047928eace8b415a8ee3a) by [AirStudios](https://sketchfab.com/sebbe613), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: its pictures made smaller and the sea's colour deepened, drawn by the game's own shader.

Nearer Kuwait: [Sentinel-2 cloudless 2016](https://cloudless.eox.at) by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: colours matched to the globe's.` },
  { title: "The picture", text: `
FSR 1: [AMD FidelityFX Super Resolution 1.0](https://github.com/GPUOpen-Effects/FidelityFX-FSR), © 2021 Advanced Micro Devices, Inc., MIT. Changed: rewritten for WebGL.

SMAA: Jorge Jimenez, Jose I. Echevarria, Belen Masia, Fernando Navarro and Diego Gutierrez, in [three.js](https://threejs.org)'s port, MIT.

FXAA: after NVIDIA's, in three.js's port, MIT.` },
];

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** a line's links, bold and code; everything else as it's written */
export function inline(s: string): string {
  const link = (u: string, t: string): string => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
  let out = "", rest = s;
  const RE = /\[([^\]]+)\]\(([^)\s]+)\)|<(https?:[^>\s]+)>|\*\*([^*]+)\*\*|`([^`]+)`|(https?:\/\/[^\s,;)>]+)/;
  for (let m = RE.exec(rest); m; m = RE.exec(rest)) {
    out += esc(rest.slice(0, m.index));
    if (m[1] !== undefined) out += /^https?:/.test(m[2]!) ? link(m[2]!, m[1]) : esc(m[1]);
    else if (m[3] !== undefined) out += link(m[3], m[3].replace(/^https?:\/\//, ""));
    else if (m[4] !== undefined) out += `<b>${inline(m[4])}</b>`;
    else if (m[5] !== undefined) out += `<code>${esc(m[5])}</code>`;
    else out += link(m[6]!, m[6]!.replace(/^https?:\/\//, ""));
    rest = rest.slice(m.index + m[0].length);
  }
  return out + esc(rest);
}

/** the little markdown the CREDITS.md files use: headings (the first is the file's name: left out), paragraphs, lists and tables */
export function creditsHtml(md: string): string {
  const out: string[] = [];
  for (const block of md.trim().split(/\n\s*\n/)) {
    const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines[0]!.startsWith("#")) {
      const m = /^(#+)\s*(.*)$/.exec(lines.shift()!)!;
      if (m[1]!.length > 1) out.push(`<h3>${inline(m[2]!)}</h3>`);
      if (!lines.length) continue;
    }
    if (lines[0]!.startsWith("|")) {
      const cells = (l: string): string[] => l.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      const rows = lines.filter(l => !/^\|[\s:|-]+\|?$/.test(l)).map(cells), head = rows.shift()!;
      out.push(`<div class="wide"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
    } else if (lines[0]!.startsWith("- ")) {
      out.push(`<ul>${lines.join("\n").split(/^- /m).filter(Boolean).map(l => `<li>${inline(l.replace(/\n/g, " ").trim())}</li>`).join("")}</ul>`);
    } else out.push(`<p>${inline(lines.join(" "))}</p>`);
  }
  return out.join("\n");
}

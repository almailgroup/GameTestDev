// The three full-size SUVs made from Ddiaz Design's models on Sketchfab (CC BY-NC-SA 4.0: see
// public/assets/vehicles/CREDITS.md), and how each model's parts are read:
//
//   role(tag)  what a primitive is ("paint", "glass", "chrome", "interior", "lamp", …; null: left
//              out: the engine, the suspension, the brakes, the badges' own materials), by its tag
//              (its node's path, "|", its material's name);
//   refine(t)  for the faces whose material is shared (a lamp's, a palette's): what each face is,
//              by its colour in the material's pictures and where it is on the car;
//   logos      boxes (the vehicle frame: x0 x1 y0 y1 z0 z1, m) whose loose pieces (in the matching
//              primitives) are the maker's badges and lettering: taken out whole;
//   door       the driver's door's primitives (front left, +x);
//   steer      the steering wheel's primitives (within r of `at`);
//   eyes       the seats' heads, to keep what's seen from inside;
//   budget     triangles in each piece, near (rig) and the body's two further levels.
//
// The vehicle frame: metres, front +z, +x the vehicle's left, y up, tyres on y = 0.

const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** a lamp's face by its colour: "red", "amber", "white" or null (dark: unlit) */
export function lampColour(e) {
  if (!e) return null;
  const [r, g, b] = e, m = Math.max(r, g, b);
  if (m < 0.35) return null;
  if (r > 0.5 && g < 0.35 && b < 0.35) return "red";
  if (r > 0.6 && g > 0.3 && g < 0.8 && b < 0.45 && r - b > 0.35) return "amber";
  if (Math.min(r, g, b) > 0.55) return "white";
  return r > g + 0.25 ? "red" : null;
}

export const CARS = [
  {
    name: "lc300", uid: "3dfcd7904cdb4e52afa3ce59fa59e1a5", title: "2022 Toyota Land Cruiser 300 VX.R", author: "Ddiaz Design", user: "ddiaz-design",
    label: "full-size SUV (Land Cruiser 300 style)",
    length: 4.985,
    // (its screens are plain black)
    panels: [
      { print: "map", at: [0, 1.366, 0.6605], size: [0.325, 0.14], tilt: 0.151 },
      { print: "dials", at: [0.437, 1.267, 0.7495], size: [0.3, 0.115], tilt: 0.35 },
    ],
    role(tag) {
      if (/Logo_007/.test(tag)) return null;
      if (/SM_Engine|SK_Suspension|SK_Exhaust|Change_Brake|SK_Hood.*Engine_Plastic/.test(tag)) return null;
      if (/\/T:W\d_/.test(tag)) return "tyre";
      if (/_rim/.test(tag)) return "rim";
      if (/1350010001_044/.test(tag)) return "paint";
      if (/(SM_Light_B|Trunk_101_001_MI_Light_021).*Glass_011/.test(tag)) return null;
      if (/SM_Light_F.*Glass_Light_005/.test(tag)) return null;
      if (/Glass_Light_005/.test(tag)) return "black";
      if (/Glass_011/.test(tag)) return "glass";
      if (/phong1/.test(tag)) return "redlens";
      if (/Light_011/.test(tag)) return "lamp";
      if (/Exhaust_030/.test(tag)) return "palette";
      if (/Cabin_Grid_B/.test(tag)) return "wood";
      if (/\|Mirror/.test(tag)) return "mirror";
      if (/Dashboard_007/.test(tag)) return "screen";
      if (/Cabin/.test(tag)) return "interior";
      return "trim";
    },
    refine({ role, tag, c, e, b, mr }) {
      if (role === "palette") {
        // (the model's shared palette: polished metal where its metal map says so, else black plastic, glossy or not)
        const metal = mr ? mr[2] : 1, rough = mr ? mr[1] : 0.2;
        if (/Cabin|Body_Bones|Door_..._101_001_MI_Cabin_0(18|19)/.test(tag) && c[1] > 0.6 && Math.abs(c[0]) < 0.95 && c[2] < 1.3 && c[2] > -2.0 && !/Door|Bumper|Trunk|Roof|Fender|SideMirror/.test(tag)) return metal > 0.5 && lum(b) > 0.3 ? "chrome" : "interior";
        if (metal > 0.5 && lum(b) > 0.25) return "chrome";
        if (metal > 0.5) return "darkchrome";
        return rough < 0.4 ? "black" : "trim";
      }
      if (role !== "lamp") return role;
      const col = lampColour(e);
      if (/SideMirror/.test(tag)) return c[0] > 0 ? "indL" : "indR";
      if (c[2] > 0) {
        // (the three projectors the headlamps; the upright strip at each outer end the running light; the fog lamps low down unlit)
        if (col === "amber") return "drl";
        if (col === "white") return c[1] > 0.8 ? "head" : "lens";
        return "housing";
      }
      if (col === "red") return "tail";
      if (col === "white") return "reverse";
      if (col === "amber") return c[0] > 0 ? "indL" : "indR";
      return "housing";
    },
    logos: [
      // the grille's badge (under its oval cover), the tailgate's badge and lettering, the steering wheel's badge
      { match: /Bumper_F.*Exhaust_030/, box: [-0.2, 0.2, 0.85, 1.12, 2.3, 2.6] },
      { match: /Trunk.*Exhaust_030/, box: [-0.36, 0.36, 1.1, 1.33, -2.6, -2.3] },
      { match: /Body_Bones/, box: [0.36, 0.5, 1.18, 1.32, 0.38, 0.62] },
      // ("TWIN TURBO" and "VX-R" either side of the plate)
      { match: /Trunk/, box: [0.45, 0.85, 0.95, 1.15, -2.6, -2.3] },
      { match: /Trunk/, box: [-0.85, -0.45, 0.95, 1.15, -2.6, -2.3] },
    ],
    paints: [{ match: /Dashboard_007/, rect: [0, 0.45, 1, 1], art: "map" }],
    door: /SK_Door_FL/,
    steer: { match: /Body_Bones_101_001_MI_Exhaust_02[1-5]/, at: [0.435, 1.24, 0.5], r: 0.24 },
    eyes: [[0.42, 1.62, -0.05], [-0.42, 1.62, -0.05], [0.4, 1.6, -1.0]],
  },
  {
    name: "qx80", uid: "ed9cdb2c7fc04459bd51e316b7928fb5", title: "2021 Infiniti QX80", author: "Ddiaz Design", user: "ddiaz-design",
    label: "luxury full-size SUV (QX80 style)",
    length: 5.34,
    // (its rims dark, as they are close up)
    colors: { rim: "#36373a" },
    // (the strips behind the back bumper's joints: black, they drew broken lines round every panel and the towing eye's cover)
    repaint: [[-0.92, 0.92, 0.585, 0.72], [-0.29, 0.29, 0.46, 0.72]].map(b => ({ match: /Mesh_208_Chassis/, box: [...b, -2.7, -2.36], role: "paint", flat: [236, 236, 233], keep: true })),
    role(tag) {
      const n = tag.split("|")[0];
      // the badges: the grille's, the wheels' (all four in one mesh), the lettering on the tailgate's bar; the sill plates' lettering
      if (/Mesh_(210|216|229|235)_|Plate_for_logo/.test(n)) return null;
      // the number plates (the game puts its own), the brake calipers, the decals, the stitching, the lamps' clear covers
      if (/Mesh_75_|Mesh_233_/.test(n) || /\|(Icons_2|ICONS|Costura|SW_Cost)$/.test(tag)) return null;
      if (/Mesh_(189|196)_/.test(n)) return null;
      if (/\|Tire_Texture$/.test(tag)) return "tyre";
      if (/\|D_Gray$/.test(tag)) return "rim";
      if (/\|Breaks_disk$/.test(tag)) return "rimdark";
      if (/\|CarPaint$/.test(tag)) return "paint";
      if (/\|Windows$/.test(tag)) return "glass";
      if (/\|Glass_surr$/.test(tag)) return "black";
      if (/\|(Emiss|Light_Quad|Glass_Quad|Red_glass|Orange_glass|Chrole_Quad)$/.test(tag)) return "lamp";
      if (/Mesh_(114|120)_/.test(n)) return "lamp";
      if (/Mesh_(182|185|190|211)_/.test(n)) return "lamp";
      if (/\|Mirror$/.test(tag)) return /Mesh_68_/.test(n) ? "inchrome" : "mirror";
      if (/\|Display$/.test(tag)) return "screen";
      // the outside's parts are numbered meshes (the body's own), the cabin's mostly named
      const outside = /Mesh_(9[0-5]|10[5-9]|11[0-9]|12[0-2]|69|70|18[2-9]|19[0-6]|20[789]|21\d|22\d|23\d|240)(?!\d)/.test(n);
      if (/\|Chassis$/.test(tag)) return outside ? "under" : "interior";
      if (/\|Chrome_Color$/.test(tag)) return outside ? "tinted" : "inchrome";
      if (/\|(Chrome|Metal)$/.test(tag)) return outside ? "chrome" : "inchrome";
      if (/\|Chrome_Black$/.test(tag)) return outside ? "darkchrome" : "inchrome";
      if (/\|Black_Shine$/.test(tag)) return outside ? "black" : "interior";
      if (/\|Plastic_Black$/.test(tag)) return outside ? "trim" : "interior";
      if (/\|Glass_Light$/.test(tag)) return "interior";
      if (/\|Wood$/.test(tag)) return "wood";
      return outside ? "trim" : "interior";
    },
    refine({ role, tag, c }) {
      if (role !== "lamp") return role;
      const side = c[0] > 0 ? "indL" : "indR";
      if (/Mesh_(114|120)_|Orange_glass|Chrole_Quad/.test(tag)) return side;
      if (/Mesh_182_/.test(tag)) return c[1] > 0.9 ? "head" : "chrome";
      // (the projector's lens: the dark disc in each headlamp)
      if (/Mesh_185_/.test(tag)) return Math.hypot(Math.abs(c[0]) - 0.806, c[1] - 1.032) < 0.045 && c[2] > 2.2 ? "head" : "housing";
      if (/Mesh_211_/.test(tag)) return "lens";
      if (/Mesh_190_/.test(tag)) return c[1] > 1.75 ? "brake" : "chrome";
      if (/Emiss/.test(tag)) return c[2] > 0 ? "drl" : "tail";
      if (/Light_Quad/.test(tag)) return "tail";
      if (/Glass_Quad/.test(tag)) return c[1] < 0.75 ? "reverse" : null;
      if (/Red_glass/.test(tag)) return c[1] > 0.85 ? "redlens" : "reflector";
      return "housing";
    },
    logos: [
      // the tailgate's badge, "4WD" and the model's name either side of the plate, the steering wheel's badge
      { match: /Mesh_212_/, box: [-0.13, 0.13, 1.24, 1.37, -2.8, -2.4] },
      { match: /Mesh_212_/, box: [0.42, 0.78, 0.92, 1.04, -2.8, -2.3] },
      { match: /Mesh_212_/, box: [-0.82, -0.42, 0.92, 1.04, -2.8, -2.3] },
      { match: /Chrome|leather_black_little_details/, box: [0.37, 0.51, 1.16, 1.31, 0.48, 0.66] },
    ],
    covers: [{ on: "steer", r: [0.034, 0.019], dome: 0.002 }],
    paints: [{ match: /\|Display$/, rect: [0.28, 0.6, 0.76, 0.92], art: "map" }],
    wheels: /Mesh_23[4678]_/,
    door: /Mesh_(116|117|118|119|120|121|122|69|161|162|163|164|165|166|167|168|169|170|171|172|77|78|79)(?!\d)|L_Greed_Speaker/,
    steer: { match: /Mesh_9[67]_|leather_black_little_details|stitch_steering|steering_stich|mesh_20_|mesh_20_1_|black_plain|toggle_button|Plane_words_black|srs_plan|chrome_blured_interior|mesh_12_1_/, at: [0.44, 1.231, 0.584], r: 0.22, tilt: 0.45, depth: [-0.05, 0.1] },
    eyes: [[0.44, 1.52, -0.15], [-0.44, 1.52, -0.15], [0.44, 1.5, -1.15]],
  },
  {
    name: "lx700h", uid: "1dd2df7c68e74ca3a3ea83fb6c4bd1a2", title: "2025 Lexus LX700h", author: "Ddiaz Design", user: "ddiaz-design",
    label: "hybrid luxury SUV (LX700h style)",
    length: 5.1,
    role(tag) {
      const n = tag.split("|")[0];
      // the badges: the grille's (and its glass cover), the lettering across the tailgate and its name, the wheels' and the steering wheel's (their own material)
      if (/logo_logo_|WK_026_|WK_056_/.test(n) || /\|LX700hLogo1$/.test(tag)) return null;
      // the number plates (the game puts its own), the lamps' clear covers, the lower reflectors' red covers
      if (/\|LX700h(chepai2|light_glass2)$/.test(tag)) return null;
      if (/WK_024_.*red_glass_/.test(n)) return null;
      // (the spare wheel slung under the back)
      if (/WK_050_/.test(n)) return "under";
      if (/LZ_4/.test(n)) {
        if (/Tyre1$/.test(tag)) return "tyre";
        if (/METAL_CHROME_D1$/.test(tag)) return "rim";
        if (/Black_Metal1$/.test(tag)) return "rimdark";
        return "under";
      }
      if (/LIGHT_LIGHT_/.test(n)) return /(Chassis1)$/.test(tag) ? "under" : "lamp";
      if (/\|LX700h(red_glass1|Light_Chorme1)$/.test(tag)) return "lamp";
      if (/WK_0(08|16)_.*Black_Metal1$/.test(tag)) return "lamp";
      if (/\|LX700hCarPaint1$/.test(tag)) return "paint";
      if (/\|LX700hglass2$/.test(tag)) return "glass";
      if (/\|LX700hdisplay1$/.test(tag)) return "screen";
      if (/WK_039_.*Leather_Int1$/.test(tag)) return "trim";
      if (/\|LX700h(Leather_3|Leather_Int1|Plastic_SH1_Int1|trim1|Plastic1)$/.test(tag)) return "interior";
      if (/\|LX700hMetal_Int1$/.test(tag)) return "inchrome";
      if (/\|LX700hBlack_Metal1$/.test(tag)) return /DOORLQ_0(11|03)_|WK_054_/.test(n) ? "interior" : "black";
      if (/\|LX700hMETAL_CHROME_D1$/.test(tag)) return "chrome";
      if (/\|LX700hChassis1$/.test(tag)) return "under";
      if (/\|LX700hPlastic_SH1$/.test(tag)) return "black";
      if (/\|LX700hD_Car_Paint1$/.test(tag)) return "trim";
      return "trim";
    },
    refine({ role, tag, c }) {
      // (the grille's badge's oval surround, left once the badge is out, is part of the grille's chrome: made black)
      if (role === "chrome" && /WK_007_/.test(tag) && c[2] > 2.3) {
        const r = Math.hypot(c[0] / 0.103, (c[1] - 0.951) / 0.067);
        if (r > 0.68 && r < 1.15) return "black";
      }
      if (role !== "lamp") return role;
      const side = c[0] > 0 ? "indL" : "indR";
      if (/Light_Emiss1$/.test(tag)) return "drl";
      if (/Light_Mat1$/.test(tag)) return c[1] > 0.7 ? "head" : "lens";
      if (/Orange_Light1$/.test(tag)) return side;
      if (/(dark_Metal1|Plastic_Light1)$/.test(tag)) return "housing";
      if (/LIGHT_LIGHT_/.test(tag)) return "chrome";
      if (/Black_Metal1$/.test(tag)) return "brake";
      if (/WK_053_/.test(tag)) return /Light_Chorme1$/.test(tag) ? "reverse" : "tail";
      if (/WK_024_/.test(tag)) return side;
      if (/red_glass1$/.test(tag)) return "redlens";
      return "tail";
    },
    logos: [],
    // (the reflectors round the three projectors in each headlamp)
    parts: [{ match: /dark_Metal1$/, box: [0.57, 0.83, 1.02, 1.09, 2.07, 2.26], both: true, role: "head" }],
    // (the emblem's place on the steering wheel's boss)
    covers: [{ on: "steer", r: [0.038, 0.028], dome: 0.002 }],
    paints: [{ match: /display1$/, rect: [0, 0, 1, 0.37], art: "map" }],
    wheels: /LZ_4/,
    door: /DOORLQ_(001|007|011|012|014)_|DOORLQ_DOORLQ_|DOORBA_1_002_|HSJ_CQ_1_|_67610_6AD90_47_/,
    steer: { match: /IMP_003_/, at: [0.441, 1.163, 0.44], r: 0.21, tilt: 0.42, depth: [-0.045, 0.1] },
    eyes: [[0.44, 1.47, -0.25], [-0.44, 1.47, -0.25], [0.42, 1.45, -1.1]],
  },
];

/**
 * What a car here may say of itself, beyond the three above's: `roles` ([what its tag matches, the
 * role, and a plain colour instead of its picture], before the automatic one looks), `parts` (loose pieces, by the box they're in: { match, box,
 * both: on both sides, role }), `paintMat` (its paint's material), `door` (`outline`, `cut`:
 * door.mjs), `covers` (makers' marks covered over: cover.mjs), `paints` (squares of a picture painted
 * over: { match, rect: [left, top, right, bottom] as shares, fill, smooth, clear, art }), `steer` (`at` its middle, `r`, `tilt`, and `match` to cut it off its column).
 * `rhd` (its wheel's on the right, where the finder can't tell or `steer` says where: mirrored), `words` (the materials whose pictures have
 * words in them, turned back round on a mirrored model).
 * `phone` (a phone's file kept within its draw calls: `tiles`, how many repeating pictures keep a material of their own instead of
 * three; `little`, which pieces lose their little cut-outs instead of the wheels and the steering wheel; `room`, the texels its
 * picture may have, where 2.2 million would make its file bigger than the desktop's).
 *
 * The automatic build's overrides for some of the added models (what the automatic one can't tell:
 * a badge that's a loose piece among others of its material), by the model's uid.
 */
const TWEAKS = {
  // the G-class: the star in the grille and the little one on the bonnet's nose, the star on the
  // spare's cover, the lettering either side of it and on the wings; the grille's two bars the star
  // stood across made whole
  f583b5bfc17346c08573dc4f1edebefe: {
    steer: { at: [0.396, 1.238, 0.452], r: 0.205, tilt: 0.42, depth: [-0.08, 0.1] },
    paints: [
      { match: /Details_INT1/, rect: [0, 0.2, 0.26, 0.45] }, { match: /Details_INT1/, rect: [0.03, 0.475, 0.3, 0.55] }, { match: /Details_INT1/, rect: [0.04, 0.92, 0.57, 0.99] },
      { match: /Details_INT1/, rect: [0.105, 0.04, 0.168, 0.068] }, { match: /Details_INT1/, rect: [0.395, 0.04, 0.462, 0.068] },
      { match: /Details_EXT1/, rect: [0, 0, 0.52, 0.52] }, { match: /Details_EXT1/, rect: [0.04, 0.52, 0.78, 0.72] },
      { match: /Tire_Hub1/, rect: [0, 0, 0.6, 0.15] }, { match: /Tire_Hub1/, rect: [0.15, 0.2, 0.86, 0.92] }, { match: /Tire_Brake1/, rect: [0.08, 0.36, 0.86, 0.86] },
      { match: /G63SUV[^|]*Wheel1A/, rect: [0.02, 0.02, 0.27, 0.24] }, { match: /G63SUV[^|]*Wheel1A/, rect: [0.01, 0.28, 0.13, 0.88] },
    ],
    logos: [
      { match: /./, box: [-0.115, 0.115, 0.712, 0.946, 2.255, 2.335] },
      { match: /./, box: [-0.06, 0.06, 1.05, 1.22, 1.95, 2.25] },
      { match: /MAT_Details/, box: [0.1, 0.215, 1.04, 1.16, -2.445, -2.42] },
      { match: /MAT_Details/, box: [0.59, 0.79, 0.91, 0.94, -2.12, -2.06] },
      { match: /MAT_Details/, box: [-0.72, -0.595, 0.91, 0.945, -2.12, -2.08] },
      { match: /MAT_Details/, box: [0.885, 0.905, 0.91, 0.955, 0.86, 0.98] },
      { match: /MAT_Details/, box: [-0.905, -0.885, 0.91, 0.955, 0.86, 0.98] },
      // (and what's under them on the wings)
      { match: /MAT_Details/, box: [0.872, 0.892, 0.785, 0.85, 0.86, 1.0] },
      { match: /MAT_Details/, box: [-0.892, -0.872, 0.785, 0.85, 0.86, 1.0] },
    ],
    covers: [
      { on: "front", at: [0.078, 0.83], size: [0.011, 0.07], w: [[0.06, 2.298], [0.1, 2.298]], thick: 0.05, lift: 0, like: /MAT_Details_MAT1/ },
      { on: "front", at: [-0.078, 0.83], size: [0.011, 0.07], w: [[-0.1, 2.298], [-0.06, 2.298]], thick: 0.05, lift: 0, like: /MAT_Details_MAT1/ },
      { on: "wheel", r: 0.046, dome: 0.003 },
      { on: "steer", at: [0, -0.03], r: 0.043, dome: 0.002 },
    ],
  },
  // the Land Cruiser 250: the maker's name across the grille (on a plate cut out round it), the
  // name on the tailgate, the holes its emblem and plate were fixed in
  b53e78d5e3474474a788e7ef4deccda0: {
    // (the driver's seat's side, by the door)
    notDoor: [[0.53, 0.67, 0.77, 0.93, -0.23, 0.34]],
    // (from 1.6 million triangles, its door's in hundreds of small pieces that simplify no further than a fifth over)
    budget: { body: 212000, door: 12500, steer: 5000, wheel: 9000 },
    drop: /53101_60N60_04_shell|75441_60800|45130_60760/,
    logos: [{ match: /\|(metal|chrome)$/, box: [-0.45, 0.7, 1.1, 1.25, -2.47, -2.33] }],
    covers: [
      { on: "front", at: [-0.0095, 0.989], size: [0.112, 0.061], w: [[-0.13, 2.409], [0.11, 2.409]], thick: 0.012, lift: 0, deep: 0.03, like: /\|metal$/ },
      { on: "rear", at: [-0.01, 1.035], size: [0.16, 0.085], like: /\|CarPaint$/ },
      { on: "rear", at: [-0.0095, 1.183], size: [0.2, 0.0235], lift: 0.003, like: /plas_black_shine/ },
      { on: "wheel", r: 0.041, dome: 0.003 },
    ],
  },
  // the Gladiator: the name on the steering wheel's boss (a decal)
  "98bc399af1e948eda5db6d75c5bb649d": {
    // (its screens are plain black)
    panels: [
      { print: "map", at: [0, 1.329, 0.9035], size: [0.155, 0.112], tilt: 0.16 },
      { print: "trip", at: [0.387, 1.32, 0.9575], size: [0.105, 0.081], tilt: 0.145 },
    ],
    logos: [{ match: /InteriorB/, box: [0.35, 0.42, 1.29, 1.33, 0.72, 0.74] }],
    // (its doors' skins are the body's, their shut lines drawn on)
    door: {
      outline: [[1.0535, 0.6504], [1.0898, 0.7285], [1.0935, 0.9917], [1.0946, 1.1562], [1.0913, 1.2698], [1.0863, 1.3126], [1.0725, 1.3503], [0.9896, 1.4874], [0.9044, 1.6319], [0.8062, 1.7612], [0.1377, 1.7868], [0.1432, 1.2903], [0.1460, 0.9883], [0.1440, 0.8283], [0.1731, 0.7557], [0.2275, 0.6740], [0.2911, 0.6323], [0.9900, 0.6251]],
      cut: [{ match: /(Paint|Coloured|Base|Window)[^|]*Material/, x: 0.66 }],
    },
    // (an open bed and a cab with many windows: a few more faces from far off)
    far: 3250,
  },
  // the Raptor R: the maker's name that is the grille's middle bar (a plain bar in its place) and
  // the one across the tailgate, the model's names under it
  "91aedf1119724f3396dcfe87686545c1": {
    paints: [
      { match: /Dashb$/, rect: [0.12, 0.3, 0.86, 0.38] }, { match: /Dashb$/, rect: [0.02, 0.1, 0.84, 0.6], art: "map" },
      { match: /Int_T$/, rect: [0, 0.8, 0.44, 1], clear: true, fill: [30, 30, 30] }, { match: /Int_T$/, rect: [0.3, 0.63, 0.5, 0.74], clear: true, fill: [30, 30, 30] }, { match: /Int_T$/, rect: [0.65, 0.71, 1, 0.78], clear: true, fill: [30, 30, 30] },
    ],
    paintMat: "RaptorPaaint", drop: /Grille_F/,
    // (amber running lights round its headlamps; tail lamps printed nearer orange than red)
    lampAs: { front: "drl", back: "tail" },
    // (the front doors' window frames: white in the source, black on the real one)
    roles: [[/SK_Door[^|]*\|Exhaust$/, "trim", [14, 14, 15]]],
    // (its paint's picture leaves the panels' insides white, and two corners of the bonnet orange)
    whiteToo: true, repaint: [{ match: /SK_Hood[^|]*\|RaptorPaaint$/, box: [-1.1, 1.1, 1.2, 1.6, 1.5, 2.95], role: "paint", flat: [111, 0, 0] }],
    // (the model's name standing in the bonnet's vents)
    logos: [{ match: /SK_Hood/, box: [0.75, 0.85, 1.33, 1.47, 1.57, 1.88] }, { match: /SK_Hood/, box: [-0.85, -0.75, 1.33, 1.47, 1.57, 1.88] }],
    covers: [
      { on: "front", at: [0, 1.074], size: [0.585, 0.053], w: [[-0.6, 2.838], [-0.55, 2.848], [-0.307, 2.88], [0, 2.891], [0.307, 2.88], [0.55, 2.848], [0.6, 2.838]], thick: 0.05, lift: 0, deep: 0.11, cut: true, step: 0.012, like: /RaptorMAT$/ },
      { on: "rear", at: [0, 1.1], size: [0.645, 0.056], cut: true, step: 0.012, like: /RaptorMAT$/ },
      { on: "rear", at: [0.71, 1.0], size: [0.115, 0.03], like: /RaptorMAT$/ },
      { on: "rear", at: [-0.665, 1.0], size: [0.125, 0.03], like: /RaptorMAT$/ },
      { on: "steer", size: [0.045, 0.024] },
    ],
  },
  // the RAV4: the badges front and back (a plain disc in each one's place), the names on the
  // tailgate, and the maker's name lit on the dashboard's screen
  ed155ad0cb7d447085a519eaff9aa2df: {
    // (its middle screen is plain black)
    panels: [{ print: "map", at: [-0.012, 1.153, 0.6105], size: [0.262, 0.108], tilt: 0.13 }],
    // (the front belt's buckle and its anchor, by the door)
    notDoor: [[0.55, 0.67, 0.43, 1, -0.24, -0.04]],
    paints: [{ match: /material_1_031/, rect: [0, 0.42, 1, 1], art: "map" }],
    // (its materials are numbered: this one's the panels, the one with more faces the black trim's palette)
    paintMat: "Tdummy_material_0_085",
    logos: [
      { match: /material_7_015/, box: [0.48, 0.64, 0.86, 0.9, -2.24, -2.17] },
      { match: /material_7_015/, box: [-0.63, -0.485, 0.83, 0.9, -2.24, -2.17] },
      { match: /./, box: [-0.14, 0.12, 1.09, 1.24, 0.59, 0.64] },
    ],
    covers: [
      { on: "front", at: [0, 0.8695], r: [0.087, 0.059], w: [[-0.1, 2.288], [0, 2.296], [0.1, 2.288]], dome: 0.004, deep: 0.03, like: /material_0_055/ },
      { on: "rear", at: [0, 1.1085], r: [0.058, 0.04], dome: 0.003, like: /material_0_055/ },
      { on: "wheel", r: 0.035, dome: 0.003 },
      { on: "steer", r: [0.034, 0.024], dome: 0.002 },
    ],
  },
  // the TRX: its doors' skins, window frames and sill cladding run on into the back doors'
  "372fbf37230c46eca1997841bfaf0758": {
    // (its screens are plain black)
    panels: [
      { print: "tall", at: [0.01, 1.367, 1.0185], size: [0.135, 0.24], tilt: 0.23 },
      { print: "trip", at: [0.466, 1.4, 1.1785], size: [0.112, 0.112], tilt: 0.17 },
    ],
    paints: [
      { match: /InteriorA_Material/, rect: [0.29, 0.375, 0.72, 0.475] }, { match: /InteriorA_Material/, rect: [0.39, 0.745, 0.64, 0.8] }, { match: /InteriorA_Material/, rect: [0.48, 0.815, 1, 0.875] },
    ],
    door: {
      outline: [[1.34, 0.565], [1.385, 0.8], [1.402, 1.0], [1.4, 1.21], [1.385, 1.42], [1.352, 1.5], [1.266, 1.582], [1.1, 1.712], [0.917, 1.832], [0.767, 1.892], [0.6, 1.914], [0.2, 1.932], [0.201, 1.9], [0.241, 1.434], [0.252, 1.16], [0.263, 0.894], [0.245, 0.565]],
      cut: [{ match: /(Paint|Coloured|Base|Window|Light|Grille3A|Badge)[^|]*Material/, x: 0.68 }],
    },
    // (the frames of the maker's name in the grille)
    // (and its model's, on the dashboard before the passenger; the maker's on the tray over the screen)
    logos: [
      { match: /Coloured_Material/, box: [-0.32, 0.32, 1.055, 1.155, 2.85, 2.9] },
      { match: /./, box: [-0.66, -0.52, 1.33, 1.36, 1.1, 1.14] },
      { match: /Grille7A/, box: [-0.05, 0.05, 1.52, 1.55, 1.19, 1.22] },
    ],
    covers: [{ on: "steer", r: [0.036, 0.036], dome: 0.002 }],
  },
  // the express van: one body of the whole of it, the front door's gaps drawn on
  ed2a0b37a01e4e51ba5b82c35d4a9dae: {
    // (its cabin's one small purple picture: grey, the roof's lining lighter; its dials, radio, heater and vents drawn sharp over it)
    paints: [{ match: /phong2SG1/, rect: [0, 0, 1, 1], grey: [1.3, 1.29, 1.27] }],
    repaint: [{ match: /phong2SG1/, to: [0, 1.2, -0.5], box: [-1, 1, 1.8, 2.2, -3, 1.2], role: "interior", flat: [142, 140, 134] }],
    panels: [
      { print: "dials", at: [0.487, 1.268, 1.45], size: [0.4, 0.135], tilt: 0.26 },
      { print: "stack", plain: true, at: [0.05, 1.243, 1.358], size: [0.232, 0.19], tilt: 0.33 },
      { print: "slats", plain: true, at: [0.2, 1.275, 1.352], size: [0.07, 0.12], tilt: 0.33 },
      { print: "slats", plain: true, at: [-0.22, 1.275, 1.352], size: [0.09, 0.1], tilt: 0.33 },
    ],
    door: {
      outline: [[1.368, 0.486], [1.403, 0.587], [1.444, 0.67], [1.469, 0.762], [1.482, 0.887], [1.491, 1.095], [1.494, 1.261], [1.4825, 1.519], [1.116, 1.835], [1.0166, 1.8685], [0.441, 1.898], [0.436, 1.452], [0.4326, 0.486]],
      cut: [{ match: /./, x: 0.7 }],
    },
    // (one piece with its column: cut off behind the rim's plane)
    steer: { match: /phong2SG1/, at: [0.4935, 1.256, 1.2075], r: 0.215, tilt: 0.44, depth: [-0.05, 0.09] },
    covers: [{ on: "wheel", r: 0.045, dome: 0.004 }, { on: "steer", size: [0.05, 0.02] }],
  },
  // the Charger, the S-Class, the two Raptors and the F-150: every piece of the door its own already
  d3e9b042718c48a99b661d003abdf004: {
    // (its screens are plain dark grey)
    panels: [
      { print: "map", at: [-0.02, 0.899, 0.576], size: [0.164, 0.114], tilt: 0.4, turn: 0.075 },
      { print: "trip", at: [0.371, 0.925, 0.6585], size: [0.072, 0.066], tilt: 0.283 },
    ],
    steer: { at: [0.378, 0.8755, 0.384], r: 0.21, tilt: 0.6015 },
    paints: [{ match: /phong5SG1/, rect: [0.01, 0.325, 0.2, 0.36], fill: [22, 22, 24] }, { match: /phong5SG1/, rect: [0.33, 0.765, 0.53, 0.815], fill: [22, 22, 24] }, { match: /Wheel1A/, rect: [0, 0, 0.37, 0.125], fill: [26, 26, 28] }],
    door: { outline: [[0.916, 0.21], [0.943, 0.381], [0.965, 0.588], [0.967, 0.696], [0.953, 0.804], [0.926, 0.903], [0.89, 0.955], [0.72, 1.068], [0.54, 1.18], [0.36, 1.272], [0.199, 1.317], [0, 1.337], [-0.325, 1.348], [-0.253, 0.975], [-0.217, 0.894], [-0.203, 0.696], [-0.205, 0.498], [-0.214, 0.336], [-0.224, 0.21]] },
    // (the emblem on the steering wheel's boss)
    logos: [{ match: /phong5SG1/, box: [0.3, 0.46, 0.82, 0.93, 0.32, 0.375] }],
    // (the plate's black panel, with a window in it the paint shows through)
    covers: [{ on: "wheel", r: 0.032, dome: 0.002 }, { on: "rear", at: [0, 0.5355], size: [0.149, 0.07], step: 0.01, lift: 0.004, like: /PlasticRoughBlack/ }],
  },
  "53c739ff5512413e8d6c373c65b95047": {
    // (its screens are plain black)
    panels: [
      { print: "dials", at: [0.392, 1.003, 0.8265], size: [0.35, 0.145], tilt: 0.14 },
      { print: "tall", at: [-0.003, 0.892, 0.725], size: [0.2, 0.232], tilt: 0.68 },
    ],
    // (the roof's lining: ragged where its picture's edges are)
    repaint: [{ match: /phong14SG1/, to: [0, 0.9, -0.3], box: [-0.8, 0.8, 1.2, 1.5, -2.2, 0.7], role: "interior", flat: [212, 199, 172] }],
    paints: [{ match: /phong14SG1/, rect: [0.04, 0.77, 0.17, 0.89], fill: [203, 190, 163] }, { match: /phong14SG1/, rect: [0, 0.645, 0.26, 0.69], clear: true, fill: [15, 15, 16] }, { match: /phong14SG1/, rect: [0.28, 0.275, 0.39, 0.37], clear: true, fill: [15, 15, 16] }],
    door: { also: [{ match: /phong14SG1/, box: [0.58, 0.96, 0.28, 1.47, -0.13, 1.17] }], out: [[0.58, 0.705, 0.4, 1.2, -0.15, 0.2]], outline: [[1.1, 0.288], [1.134, 0.403], [1.156, 0.547], [1.16, 0.718], [1.146, 0.871], [1.128, 0.951], [1.1, 1.005], [1.035, 1.055], [0.9, 1.149], [0.72, 1.25], [0.54, 1.332], [0.36, 1.394], [0.181, 1.428], [0, 1.444], [-0.11, 1.447], [-0.0227, 0.996], [0.004, 0.853], [0.0205, 0.673], [0.0205, 0.493], [0.006, 0.385], [-0.01, 0.288]] },
    // (the star standing on the bonnet, the one on the boot, the plate's frame; the name along the grille's top)
    logos: [
      { match: /phong7SG1/, box: [-0.06, 0.04, 0.855, 0.97, 2.48, 2.54] },
      { match: /phong7SG1/, box: [-0.06, 0.04, 0.98, 1.07, -2.665, -2.615] },
      { match: /phong7SG1/, box: [-0.17, 0.15, 0.755, 0.91, -2.64, -2.59] },
    ],
    covers: [
      { on: "front", at: [-0.01, 0.797], size: [0.15, 0.0125], like: /phong7SG1/, slope: 0.02 },
      { on: "wheel", r: 0.04, w: [[-0.05, 0.1365], [0.05, 0.1365]], dome: 0.003, like: /Rim_Main[^|]*\|Mphong22SG1/ },
      // (the star pressed into the steering wheel's boss)
      { on: "steer", r: 0.047, dome: 0.003, like: /phong14SG1/ },
    ],
  },
  "2be278ef4dc94d9fa00fae8b33da8273": {
    paints: [{ match: /Interior_Max1/, rect: [0.32, 0.485, 0.605, 0.62], fill: [30, 30, 31] }],
    door: { outline: [[1.242, 0.49], [1.274, 0.81], [1.287, 1.15], [1.285, 1.33], [1.262, 1.485], [1.172, 1.592], [0.99, 1.702], [0.785, 1.84], [0.625, 1.918], [0.465, 1.948], [-0.026, 1.985], [-0.027, 1.42], [-0.013, 1.195], [-0.011, 0.923], [-0.027, 0.49]] },
    covers: [
      { on: "front", at: [0, 1.072], size: [0.515, 0.054], w: [[-0.55, 2.829], [-0.5, 2.836], [-0.4, 2.85], [-0.3, 2.862], [-0.2, 2.871], [-0.1, 2.876], [0.1, 2.876], [0.2, 2.871], [0.3, 2.862], [0.4, 2.85], [0.5, 2.836], [0.55, 2.829]], thick: 0.05, lift: 0.001, deep: 0.06, cut: true, step: 0.012, like: /PlasticRoughBlack/ },
      { on: "rear", at: [0, 1.169], size: [0.81, 0.061], step: 0.012, like: /PlasticRoughBlack/ },
    ],
  },
  // the Escalade: the crests front and back, and a trim on each back pillar printed from the wrong
  // part of its picture (white)
  "54a2bdd83bb048fb8ef5b539c1b82346": {
    // (some fifty loose pieces: the rim's four, the spokes, the buttons, the hub)
    steer: { at: [0.4415, 1.3325, 0.628], r: 0.195, tilt: 0.375 },
    covers: [{ on: "wheel", r: 0.036, dome: 0.003 }, { on: "steer", size: [0.043, 0.025] }],
    // (its lamps' patterns share a material with its badges)
    roles: [
      [/common_(high_beams|running_headlight|headlights_etched)[^|]*\|Ealpha_badges/, "head"],
      [/tail_lamp[^|]*\|Ealpha_badges/, "tail", [150, 12, 16]],
      [/rear_etchings[^|]*\|Ealpha_badges/, null],
      // (the strip down each tail lamp: red as sold here, not amber)
      [/swb[^|]*\|EGlass_Amber/, "tail", [150, 12, 16]],
      [/common_(running_facia|etches)[^|]*\|Ealpha_badges/, "drl"],
    ],
    // (the two projectors' lenses in each headlamp)
    parts: [{ match: /Plastic_Clear/, box: [0.6, 0.9, 1.095, 1.165, 2.25, 2.43], both: true, role: "head" }],
    logos: [
      { match: /./, box: [-0.16, 0.14, 0.99, 1.14, 2.63, 2.71] },
      { match: /./, box: [-0.16, 0.13, 1.27, 1.41, -2.61, -2.53] },
      { match: /combined_texture_maps_004/, box: [0.65, 1.0, 1.38, 1.92, -1.55, -0.9] },
      { match: /combined_texture_maps_004/, box: [-1.0, -0.65, 1.38, 1.92, -1.55, -0.9] },
    ],
  },
  // the Silverado: the bow ties on the grille, the tailgate, the wheels and the steering wheel, the names on the tailgate
  "652324cc8a974d3a9869ce2b0f3beaaa": {
    // (the front belt's buckle, by the door)
    notDoor: [[0.69, 0.76, 1.08, 1.2, 0.14, 0.26]],
    steer: { at: [0.45, 1.328, 0.908], r: 0.205, tilt: 0.45 },
    paints: [{ match: /_Interior_0\|/, rect: [0.53, 0.745, 0.67, 0.8] }],
    logos: [
      { match: /./, box: [-0.14, 0.14, 1.26, 1.36, -2.92, -2.83] },
      { match: /Ext_Door_Trunk/, box: [0.36, 0.78, 0.9, 0.94, -2.87, -2.8] },
      { match: /Ext_Door_Trunk/, box: [-0.72, -0.6, 0.9, 0.94, -2.86, -2.8] },
    ],
    covers: [
      // (the bow tie stood across the gap between the grille's two bars: a plain plate there)
      { on: "front", at: [0, 1.05], size: [0.215, 0.066], w: [[-0.25, 2.884], [-0.2, 2.89], [-0.1, 2.899], [0, 2.9055], [0.1, 2.899], [0.2, 2.89], [0.25, 2.884]], thick: 0.04, deep: 0.08, step: 0.01, like: /Black_Paint/ },
      { on: "wheel", r: 0.046, dome: 0.003 },
      { on: "steer", size: [0.052, 0.024] },
    ],
  },
  // the 2009 F-150: the ovals on the grille and the tailgate
  "04bf160284ff4eb89f937954d6a859fd": {
    // (and the names on its dials)
    // (its dashboard's silver is drawn white)
    paints: [{ match: /phong3SG1/, rect: [0, 0, 1, 1], dim: [0.7, 0.71, 0.73] }, { match: /phong3SG1/, rect: [0.64, 0.5, 0.72, 0.63], fill: [58, 60, 62] }, { match: /phong3SG1/, rect: [0.112, 0.82, 0.168, 0.848] }, { match: /phong3SG1/, rect: [0.282, 0.746, 0.408, 0.772] }],
    // (one piece with its column, and over half a metre across: a third too big)
    steer: { match: /phong3SG1/, at: [0.4725, 1.211, 0.7715], r: 0.3, tilt: 0.385, depth: [-0.06, 0.1], scale: 0.74 },
    door: { outline: [[1.247, 0.362], [1.267, 0.651], [1.276, 0.946], [1.276, 1.218], [1.258, 1.29], [1.228, 1.326], [1.054, 1.451], [0.918, 1.565], [0.737, 1.69], [0.6, 1.758], [0.465, 1.783], [-0.061, 1.812], [-0.067, 1.286], [-0.067, 0.362]], cut: [{ match: /phong3SG1/, x: 0.72 }] },
    // (its badges: all one material)
    // (and the black round the windscreen: called a mirror, and bright as one in the traffic)
    roles: [[/phong9SG1/, null], [/GlassOpaque_Mirror[^|]*phong2SG1/, "black"]],
    covers: [{ on: "rear", at: [0, 0.988], r: [0.136, 0.062], like: /phong4SG1/ }, { on: "wheel", r: 0.042, dome: 0.003 }, { on: "steer", size: [0.04, 0.03] }],
  },
  // the small hatchback: the roundels in its grille, on its tailgate, wheel caps and steering wheel, its
  // name on the tailgate, the show plates that spell it, its screen's greeting; and the roof aerial (a
  // hair that would stand 16 cm over the roof in its measured height)
  "72ed92061c4c4b3fb4fa8244913a80f9": {
    logos: [
      { match: /Atlas/, box: [-0.075, 0.075, 0.6, 0.74, 1.8, 1.93] },
      { match: /Atlas/, box: [-0.27, 0.27, 0.44, 0.57, 1.95, 1.98] },
      { match: /Atlas/, box: [-0.06, 0.06, 0.85, 0.97, -1.91, -1.86] },
      { match: /Atlas/, box: [0.37, 0.5, 0.775, 0.81, -1.87, -1.82] },
      { match: /Atlas/, box: [-0.27, 0.27, 0.465, 0.585, -1.98, -1.91] },
      { match: /Ext#Material_Atlas/, box: [-0.03, 0.03, 1.42, 1.64, -1.33, -1.14] },
      { match: /Rim_FL/, box: [0.803, 0.81, 0.267, 0.326, 1.112, 1.171] },
      { match: /Int_SW/, box: [0.31, 0.353, 0.915, 0.953, 0.255, 0.283] },
      { match: /Int_SW/, box: [0.31, 0.35, 0.89, 0.902, 0.24, 0.246] },
    ],
    // (a plain boss where each roundel was: the grille's, and the tailgate's in its paint)
    covers: [{ on: "front", at: [0, 0.67], r: 0.062, dome: 0.004, like: /Ext#Material_Atlas/ }, { on: "rear", at: [0, 0.907], r: 0.056, dome: 0.002, like: /Ext_Trunk_Lid#Car_Paint/ }],
    paints: [{ match: /\|Screen$/, rect: [0, 0, 1, 1], art: "map" }],
    // (the door by its own parts: a seat's lever and the mat's edge lie as far out as its card)
    door: /(Ext|Int)_Door_FL[#_]|Door_Limiter_FL/,
  },
  // the hybrid saloon: the ovals in its grille, on its boot, wheel caps and steering wheel, its name
  // along the boot's bright strip, the "hybrid" plaques on the boot and both wings
  "032e14c718cb4e7e8fbd5b968cb79d04": {
    // (the door by its own parts: a seat's side, a pillar's trim and a lever lie as far out as its card)
    door: /EX_FR_DOOR_MESH/,
    // (its middle by hand, half a centimetre ahead of where it's found: the seat, and where the door is measured from, follow it)
    mirror: true,
    steer: { at: [0.364, 0.9, 0.45], r: 0.2, tilt: 0.364 },
    logos: [
      { match: /PARTS_MESH[^|]*\|Ex_chrome/, box: [-0.09, 0.09, 0.6, 0.72, 2.39, 2.44] },
      { match: /BOOTDOOR[^|]*\|Ex_chrome/, box: [-0.07, 0.07, 0.93, 1.02, -2.41, -2.38] },
      { match: /BOOTDOOR[^|]*\|Ex_chrome/, box: [-0.22, 0.22, 0.885, 0.906, -2.405, -2.383] },
      { match: /BOOTDOOR/, box: [0.3, 0.45, 0.655, 0.685, -2.385, -2.36] },
      { match: /PARTS_MESH/, box: [0.885, 0.9, 0.79, 0.816, 1.06, 1.2] },
      { match: /PARTS_MESH/, box: [-0.9, -0.885, 0.79, 0.816, 1.06, 1.2] },
      { match: /Ex_chrome/, box: [0.868, 0.88, 0.31, 0.352, 1.44, 1.5] },
      { match: /IN_MESH/, box: [0.33, 0.4, 0.883, 0.927, 0.405, 0.431] },
    ],
    // (its lamps: the lit state is drawn on flat sheets over them, which go; the strip under each headlamp is the
    // indicator (the headlamp's cover lights); the bright strips in the tail lamps are red, the boot's inner ones reverse)
    roles: [
      // (the seats' backs are two sheets close together, of nearly one colour: made one, so neither shows through the other)
      [/\|(Seat_Color_Leather|Leather_Dots)$/, "interior", [236, 226, 208]],
      [/HEADLAMP_BLINKER[^|]*\|Light_Emiss/, null],
      [/TAILLAMP_EMIT[^|]*\|Light_Emiss/, null],
      [/FEAT_REFLECTOR[^|]*\|Light_Emiss/, null],
      [/FEAT_REFLECTOR[^|]*\|Light_Reflector/, "reflector"],
      [/TAILLAMP_EMIT[^|]*\|Checker_Emiss/, "tail", [150, 12, 16]],
      [/BOOT_TAILLAMP_BLINKER[^|]*\|Light_Emiss/, "reverse"],
      [/EX_LIGHTS_MESH[^|]*\|Light_Reflector/, "lens"],
    ],
    parts: [
      { match: /HEADLAMP_BLINKER/, box: [0.4, 0.7, 0.6, 0.7, 2.1, 2.3], role: "indL" },
      { match: /HEADLAMP_BLINKER/, box: [-0.7, -0.4, 0.6, 0.7, 2.1, 2.3], role: "indR" },
      { match: /FEAT_TAILLAMP_BLINKER/, box: [0.3, 0.8, 0.84, 0.9, -2.3, -2.1], role: "indL" },
      { match: /FEAT_TAILLAMP_BLINKER/, box: [-0.8, -0.3, 0.84, 0.9, -2.3, -2.1], role: "indR" },
    ],
    // (its paint kept finer than most: a dark one, where every dent would show)
    budget: { body: 200000, door: 16000, steer: 5000, wheel: 9000, caliper: 1200, paint: 0.2 },
    covers: [{ on: "rear", at: [0, 0.978], r: [0.086, 0.06], like: /\|EX_CarPaint$/ }],
    panels: [{ print: "map", at: [-0.028, 0.975, 0.6265], size: [0.2, 0.128], tilt: 0.62 }],
  },
  // the hybrid limousine: a right-hand-drive model (`mirror`), its steering wheel in dozens of loose pieces
  // among the dashboard's, its doors named but the driver's card not
  "457847960fd547f7b9e80d4ce6223283": {
    mirror: true,
    steer: { at: [0.343, 0.9025, 0.522], r: 0.2, tilt: 0.416, depth: [-0.035, 0.1] },
    door: /EXT_DOOR_RF\/|\/body_part13\//,
    // (its screens and buttons say what they say the right way round again)
    words: /\|INT_(DISPLAY|ICONS|HEADREST_DISPLAY)$/,
    // (its "black glass" is gloss-black trim: most of each wheel, the mirrors' caps, the tail lamps' surrounds)
    roles: [[/\|EXT_BLACK_GLASS$/, "auto"]],
    // (the oval in its grille, with its glass and its blue; the one on the boot, the two names under it; the
    // wheel caps' and the steering wheel's)
    logos: [
      // (on the sills)
      { match: /carchair_front_display.*INT_Chrome/, box: [0.81, 0.845, 0.258, 0.28, 0.49, 0.69] },
      { match: /carchair_front_display.*INT_Chrome/, box: [-0.845, -0.81, 0.258, 0.28, 0.49, 0.69] },
      { match: /body_part2\.001_EXT_(CHROME_0|BLUE_PLASTIC|HEADLIGHT_GLASS)/, box: [-0.09, 0.09, 0.555, 0.68, 2.56, 2.62] },
      { match: /front_logo_blue_part/, box: [-0.06, 0.06, 0.94, 1.03, -2.57, -2.54] },
      { match: /front_logo_blue_part/, box: [-0.39, -0.24, 0.675, 0.71, -2.56, -2.53] },
      { match: /front_logo_blue_part/, box: [0.21, 0.4, 0.675, 0.71, -2.565, -2.525] },
      { match: /lf_nipple[^|]*EXT_CHROME_0/, box: [0.84, 0.852, 0.32, 0.375, 1.628, 1.694] },
      { match: /INT_Chrome/, box: [0.3, 0.385, 0.88, 0.94, 0.48, 0.515] },
      // (what it runs on, in letters low on both back doors)
      { match: /EXT_(CHROME|GAPFILL)/, box: [0.865, 0.895, 0.295, 0.34, -0.97, -0.77] },
      { match: /EXT_(CHROME|GAPFILL)/, box: [-0.895, -0.865, 0.295, 0.34, -0.97, -0.77] },
      // (the airbag's words, in letters of their own that a mirrored car has backwards)
      { match: /EXT_GAPFILL/, box: [0.32, 0.365, 0.825, 0.842, 0.46, 0.48] },
    ],
  },
  // the mid-size pickup: the maker's letters and the truck's name across its tailgate, the trim's on
  // the tailgate and both front doors; its roof aerial's mast (a hair, and a quarter of a metre on its height)
  "372b6c66794649499c7bffbb07888609": {
    // (without a caliper in front: it's at its limit of draws)
    budget: { body: 200000, door: 16000, steer: 5000, wheel: 9000, caliper: 0, paint: 0.35, cabin: 0.5 },
    // (the door by its own parts, which both sides and the back doors' handles are named alike: only the
    // left front's; the dashboard's end vent and the footrest lie as far out as its card)
    door: { match: /ext_door_?FL_|Ext_base_Door_FL_|int_door_FL_|Int_(Canyon_|Hummer_)?Door_FL_|ext_mirrorFR_/i, out: [[-2, 0.6, -1, 3, -4, 4], [-2, 2, -1, 3, -4, 0]] },
    // (a loudspeaker maker's name on the dashboard)
    // (the grille's gilt outlines are thin: far off, where they're all its grille is, no brighter than the grille is with them)
    roles: [[/\|Bose$/, null], [/\|Gold$/, "tinted"]],
    tint: { tinted: c => c.map(x => x * 0.22) },
    logos: [
      // (black letters on a black plate, in the grille: the plate stays)
      { match: /ext_logo_plasticdiffuse/, box: [-0.247, 0.247, 0.99, 1.078, 2.59, 2.62] },
      { match: /Ext_Tailgate_(chromebright1|plasticshiny__red\.)/, box: [-0.24, 0.24, 1.01, 1.1, -2.64, -2.6] },
      { match: /Ext_Tailgate_chromebright\./, box: [-0.25, 0.25, 0.96, 1.0, -2.645, -2.62] },
      { match: /Ext_Tailgate_(chrome2|plasticshiny)/, box: [-0.74, -0.45, 0.74, 0.79, -2.62, -2.575] },
      { match: /ext_doorFL_/, box: [0.955, 0.98, 0.63, 0.685, 0.76, 1.14] },
      { match: /ext_doorFR_/, box: [-0.98, -0.955, 0.63, 0.685, 0.76, 1.14] },
      { match: /Ext_Roof_antenna/, box: [-0.02, 0.02, 1.82, 2.1, -0.85, -0.7] },
    ],
  },
  // the big coupe: its marks are printed on plain discs (the grille's, the wheel caps', the steering
  // wheel's boss), on the armrest's lid, and stand on the boot lid; the trim line's name in letters on
  // the console; the tuner's show plate at the back, the empty ring on the bonnet; its doors' glass has no frame
  "3a6de17e394c489391608279354d2bee": {
    logos: [
      { match: /ManufacturerPlate/, box: [-0.16, 0.16, 0.42, 0.58, -2.5, -2.45] },
      { match: /Coloured_Geo/, box: [-0.035, 0.035, 0.745, 0.785, 2.385, 2.45] },
      { match: /Interior_Geo/, box: [-0.05, 0.05, 0.7, 0.72, 0.41, 0.45] },
      { match: /Engine_Geo/, box: [0.34, 0.42, 0.91, 0.95, -0.36, -0.325] },
      { match: /Engine_Geo/, box: [-0.42, -0.34, 0.9, 0.94, -0.4, -0.365] },
      { match: /Interior_Geo/, box: [0.35, 0.41, 0.9, 0.95, 0.29, 0.32], tex: true },
      { match: /Interior_Geo/, box: [-0.045, 0.045, 0.6, 0.8, -0.01, 0.08], tex: true },
      // (and raised on the sills; the tuner's plates on the back seats; the outline of the one on each front wing)
      { match: /Engine_Geo/, box: [-0.4, 0.4, 0.93, 0.955, -1.19, -1.165] },
      { match: /Interior_Geo/, box: [0.795, 0.85, 0.365, 0.41, 0, 0.45] },
      { match: /Interior_Geo/, box: [-0.85, -0.795, 0.365, 0.41, 0, 0.45] },
      { match: /Coloured_Geo/, box: [0.92, 0.945, 0.735, 0.765, 0.89, 1.06] },
      { match: /Coloured_Geo/, box: [-0.945, -0.92, 0.735, 0.765, 0.89, 1.06] },
    ],
    // (the wheel and its tyre are one piece; the tuner's name on the rim's lip and pressed into the steering wheel's lower spoke)
    wall: 0.79,
    paints: [
      { match: /Wheel1A_3D/, rect: [0.015, 0.273, 0.134, 0.895], fill: [172, 172, 173] },
      { match: /Wheel1A_3D/, rect: [0.015, 0.273, 0.134, 0.895], bump: true },
      { match: /InteriorA_Material/, rect: [0.0405, 0.9776, 0.0503, 0.9885], bump: true },
      { match: /Paint_Material/, rect: [0.287, 0.482, 0.317, 0.499] },
    ],
    // (the painted sill, only seen with the door open)
    repaint: [{ match: /Paint_Geo/, box: [0.76, 0.93, 0.24, 0.42, -0.5, 0.9], role: "paint", keep: true }],
    // (its screens are plain black: what they'd show)
    panels: [{ print: "wide", at: [0.16, 0.964, 0.589], size: [0.64, 0.128], tilt: 0.139 }],
    // (one skin for the body: the door's own loose pieces by its outline, the cabin's side cut along its card's and the trim along the skin's)
    door: { outline: [[0.89, 0.26], [0.89, 1.03], [0.66, 1.05], [0.64, 1.14], [0.1, 1.345], [-0.56, 1.345], [-0.56, 0.26]], not: /SeatBelt/, cut: [
      { match: /Interior_Geo/, x: 0.68, line: [[0.5, 0.42], [0.5, 1.07], [-0.395, 1.07], [-0.395, 0.47], [-0.3, 0.441], [0.2, 0.424]] },
      { match: /Interior_Geo/, x: 0.727, line: [[0.72, 0.42], [0.72, 1.07], [0.5, 1.07], [0.5, 0.42]] },
      { match: /Coloured_Geo/, x: 0.78, line: [[0.87, 0.29], [0.87, 1.05], [-0.47, 1.05], [-0.473, 1.02], [-0.488, 0.98], [-0.507, 0.95], [-0.54, 0.8], [-0.534, 0.6], [-0.49, 0.44], [-0.4, 0.35], [-0.262, 0.31], [0.064, 0.29]] }], out: [[0.7, 0.86, 0.3, 0.44, -0.6, 0.9], [0.6, 1.1, 0.15, 0.35, -0.6, 0.9]],
      // (its skin's own edge, rounder than the outline; the body has jambs of its own)
      edge: { top: 1, inset: 0.01, line: [[0.87, 0.3], [0.87, 1.02], [-0.467, 1.009], [-0.529, 0.892], [-0.545, 0.805], [-0.534, 0.615], [-0.48, 0.452], [-0.398, 0.365], [-0.262, 0.324], [0.064, 0.302]] }, jamb: false },
    covers: [
      { on: "front", at: [0, 0.563], r: 0.083, dome: 0.004, cut: true, deep: 0.05, like: /Base_Geo/ },
      { on: "rear", at: [0, 0.826], r: 0.06, lift: 0.007, like: /Paint_Geo/ },
      { on: "wheel", r: 0.052, dome: 0.003 },
      { on: "steer", at: [0, -0.0216], r: 0.034, dome: 0.003 },
    ],
  },
  // the tuned SUV keeps its own matt paint; the lettering on its wheel caps is printed, the tuner's mark
  // sewn on both front seats' backs; its body is one skin, so the door is by its outline and the cabin's side is cut
  "23528a98d95a485faa97ed733122a911": {
    recolour: false,
    door: { outline: [[0.94, 0.18], [0.94, 1.18], [0.3, 1.64], [-0.39, 1.64], [-0.39, 0.18]], cut: [{ match: /\|Interior$/, x: 0.72 }], edge: { top: 1.16 }, jamb: { top: 1.16 } },
    // (its lamps' glow is drawn in a code's green)
    whiteGlow: /^(Light_SB|LightB)$/,
    logos: [
      { match: /M_Interior_Max/, box: [0.47, 0.575, 1.085, 1.15, -0.33, -0.285] },
      { match: /M_Interior_Max/, box: [-0.37, -0.265, 1.085, 1.15, -0.33, -0.285] },
    ],
    // (the airbag's word is upside down in its picture)
    covers: [{ on: "wheel", r: 0.036, dome: 0.003 }, { on: "steer", at: [0, -0.066], size: [0.027, 0.015], like: /\|Interior$/ }],
    // (the wheel maker's name pressed into the rims)
    // (and its leather's a white that shines through the glass: ivory)
    paints: [{ match: /\|Rim_C1$/, rect: [0, 0, 1, 1], bump: true }, { match: /M_Interior_Max|\|Interior$/, rect: [0, 0, 1, 1], dim: [0.8, 0.745, 0.655] }],
    // (its screen is plain black)
    panels: [{ print: "map", at: [-0.001, 1.1173, 0.4823], size: [0.172, 0.083], tilt: 0.72 }],
    // (the roof's lining: ragged where its picture's edges are)
    repaint: [{ match: /M_Interior_Max|\|Interior$/, to: [0, 1.1, -0.3], box: [-0.8, 0.8, 1.5, 1.8, -2.2, 0.7], role: "interior", flat: [38, 38, 40] }],
  },
  // the sports saloon: its roundels (bonnet, boot, wheel caps, the steering wheel's boss) are discs with
  // the mark printed on them; the little trim marks on both front wings
  "a587961a125340738ca1c6ba53c57cd8": {
    door: /left_door_Mesh/,
    // (its paint is the material named for the body, with the bonnet's own, the bumpers' and sills', the mirror caps'; the one found by size is its black trim)
    paintMat: "bmwcar_body1",
    roles: [[/car_hood1/, "paint"], [/\|bmwcar_bodykit1$/, "paint"], [/\|CarP_2$/, "paint"],
      // (the black trim, that's bright metal in the wheel arches, and the mark lit up on the sills)
      [/\|bmwcar_plast1$/, "trim", [30, 30, 32]]],
    // (the stripes and the letter on the brakes)
    paints: [
      { match: /Caliper_006$/, rect: [0.15, 0.575, 0.195, 0.68], fill: [196, 196, 196] },
      { match: /Caliper_006$/, rect: [0.32, 0.84, 0.465, 0.895], fill: [192, 192, 192] },
    ],
    logos: [
      { match: /car_plast1/, box: [0.87, 0.89, 0.78, 0.805, 1.0, 1.06] },
      { match: /car_plast1/, box: [-0.89, -0.87, 0.78, 0.805, 1.0, 1.06] },
    ],
    covers: [
      { on: "top", at: [0, 2.232], r: 0.064, slope: 0.12, like: /car_hood1/ },
      { on: "rear", at: [0, 0.9545], r: 0.044, dome: 0.002 },
      { on: "wheel", r: 0.034, dome: 0.003 },
      { on: "steer", at: [0, -0.011], r: 0.031, dome: 0.002 },
      // (the sport line's tag, printed on one spoke of each rim)
      { on: "wheel", at: [0.135, 0], size: [0.019, 0.025] },
    ],
  },
  // the hot hatchback: a plain model in one skin (the door by its outline, cut from the paint, the glass
  // and the rest); the wings printed on its wheel caps
  "512f4b36c4204ebc99670c936bdf7566": {
    door: { outline: [[0.65, 0.3], [0.65, 0.9], [0.47, 0.95], [0, 1.36], [-0.63, 1.36], [-0.63, 0.3]], cut: [{ match: /\|CarPaint$/, x: 0.6 }, { match: /\|windows$/, x: 0.55 }, { match: /LOD0_Details/, x: 0.6, line: [[0.44, 0.58], [0.44, 0.97], [-0.62, 0.99], [-0.62, 0.58]] }], edge: { top: 0.88 }, jamb: { top: 0.88 } },
    // (its cabin is only a shape in one colour: its leather, the round screen, the dials, the vents and the switches are drawn on it)
    repaint: [
      ...[[0.262, 0.462], [-0.462, -0.262]].map(([a, b]) => ({ match: /\|details$/, box: [a - 0.005, b + 0.005, 1.09, 1.3, -0.56, -0.45], role: "interior", flat: [96, 64, 44] })),
      // (under its floor, seen past the open door: no stretched picture)
      { match: /\|details$/, box: [-0.78, 0.78, 0.1, 0.57, -1.1, 0.9], role: "trim", flat: [28, 29, 31] },
      { match: /\|details$/, to: [0, 1, -0.6], box: [-0.62, 0.62, 0.615, 1.11, -1.5, 0.12], role: "interior", flat: [96, 64, 44] },
      { match: /\|details$/, to: [0, 0.9, -0.5], box: [-0.095, 0.095, 0.786, 0.969, 0.4, 0.43], role: "interior", print: "round" },
      { match: /\|details$/, to: [0.3, 1, -0.5], box: [0.25, 0.364, 0.9, 1.005, 0.4, 0.5], lean: 0.6, role: "interior", print: "dial" },
      ...[[0.1, 0.6], [-0.6, -0.1]].flatMap(([a, b]) => [
        { match: /\|details$/, to: [(a + b) / 2, 0.95, 0.6], box: [a, b, 0.6, 1.11, -0.6, -0.15], lean: 0.6, role: "interior", print: "seat #604030" },
        { match: /\|details$/, to: [(a + b) / 2, 2, 0], across: "top", box: [a, b, 0.55, 0.66, -0.33, 0.1], lean: 0.6, role: "interior", print: "seat #604030" },
        { match: /\|details$/, to: [(a + b) / 2, 2, -1], across: "top", box: [a, b, 0.62, 0.74, -1.3, -0.88], lean: 0.6, role: "interior", print: "seat #604030" },
        { match: /\|details$/, to: [(a + b) / 2, 0.95, -0.3], box: [a, b, 0.6, 1.1, -1.5, -0.9], lean: 0.5, role: "interior", print: "seat #604030" },
      ]),
      ...[[0.6, 0.76], [-0.76, -0.6]].map(x => ({ match: /\|details$/, to: [0, 0.8, 0], across: "z", box: [...x, 0.565, 0.95, -0.62, 0.62], lean: 0.6, role: "interior", print: "card #604030 #2b2c2e" })),
    ],
    panels: [
      { print: "keys", plain: true, at: [0, 0.752, 0.392], size: [0.15, 0.05], tilt: 0.2 },
      ...[0.421, 0.223].map(x => ({ print: "spoke", plain: true, steer: true, at: [x, 0.899, 0.27], size: [0.048, 0.034], tilt: 0.37 })),
    ],
    // (the white mark on the brakes)
    paints: [{ match: /\|material$/, rect: [0.862, 0.55, 0.925, 0.7] }],
    covers: [{ on: "wheel", r: 0.03, dome: 0.002 }],
  },
  // the V8 saloon: its doors are named; the marks on its wheel caps and the steering wheel's boss printed
  "5ad6db0db9ec44aaa63e1c9f3be54a6e": {
    door: /LOD_A_(DOOR|GLASS)_LEFT_mm|INT_DOOR_LEFT_mm|INT_MIRROR_(GLASS_)?LEFT_mm/,
    covers: [{ on: "wheel", r: 0.032, dome: 0.002 }, { on: "steer", at: [0, -0.015], r: [0.044, 0.043], dome: 0.002 }],
    // (its tail lamps' covers are one picture: lit whole)
    parts: [{ match: /TAILLIGHT_LENS/, box: [-1, 1, 0.8, 1.02, -2.5, -1.9], role: "tail" }],
    panels: [{ print: "map", at: [-0.0195, 0.932, 0.569], size: [0.165, 0.13], tilt: 0.47, turn: 0.13 }],
  },
  // the twin-turbo Land Cruiser: the emblems in the grille, on the tailgate and on the steering wheel's
  // boss, the names across the tailgate, its own two name plates, the caps' emblems, the apps on its
  // screens, the hi-fi's name on the console, the tyre maker's on the sidewalls and the engine's
  // name on the driver's door
  "0937e2b405964856a1aac96f54861274": {
    // (cut very fine: see `fine` in build.mjs)
    fine: true, lod: 34000,
    drop: /polySurface(424|469|1496|207|20[89]|21\d|22\d|230)_|polySurface(1[789]|2[01])_Chrome_|polySurface(1183|1191|1462)_/,
    paints: [
      { match: /\|(Screens|Buttons)$/, rect: [0.025, 0.79, 0.465, 0.975], art: "map" },
      { match: /\|(Screens|Buttons)$/, rect: [0.49, 0.79, 1, 0.975], fill: [8, 10, 14] },
      { match: /\|(Screens|Buttons)$/, rect: [0.425, 0.09, 0.465, 0.12], fill: [0, 0, 0] },
      { match: /\|Wheel$/, rect: [0, 0.13, 1, 1] },
    ],
    // (the left dial's face, lost on the way, drawn again; its needles with it)
    panels: [{ print: "dial", at: [0.5055, 1.258, 0.716], size: [0.094, 0.094], tilt: 0.17 }],
    covers: [
      { on: "wheel", r: 0.046, dome: 0.003 },
      // (the badge's bed in the tailgate)
      { on: "rear", at: [0, 1.185], r: [0.17, 0.085], skirt: true, like: /\|CarPaint$/ },
      // (a dark sheet behind the grille and the lamps: the cabin isn't seen through their slots)
      { on: "front", at: [0, 0.8], size: [0.86, 0.29], w: [[-0.87, 1.93], [0.87, 1.93]], lift: 0, step: 0.1, over: /^$/, like: /BlackPlastic_Rough/ },
      { on: "rear", at: [0.768, 1.065], size: [0.108, 0.105], w: [[0.65, 1.98], [0.84, 1.98], [0.88, 1.8]], lift: 0, step: 0.1, over: /^$/, like: /BlackPlastic_Rough/ },
      { on: "rear", at: [-0.768, 1.065], size: [0.108, 0.105], w: [[-0.88, 1.8], [-0.84, 1.98], [-0.65, 1.98]], lift: 0, step: 0.1, over: /^$/, like: /BlackPlastic_Rough/ },
    ],
    door: { x: 0.62, edge: false, jamb: false, not: /\|Fabric$/, outline: [[0.9, 0.455], [0.94, 0.52], [0.95, 0.8], [0.95, 1.1], [0.943, 1.28], [0.915, 1.345], [0.78, 1.43], [0.62, 1.58], [0.5, 1.67], [0.4, 1.72], [0.3, 1.755], [0.2, 1.777], [0.05, 1.797], [-0.25, 1.815], [-0.25, 1.25], [-0.155, 1.23], [-0.15, 0.9], [-0.15, 0.455]] },
  },
  // the ES: the maker's name across the boot lid and the model's under it, the emblem on the steering
  // wheel's boss, the name on the dashboard's screen and its two clocks, the hi-fi's on the speakers;
  // the dark glass its grille's emblem sat behind is plain trim
  "71e1a01dd61343cda07cb02fb55bbd9d": {
    drop: /_75444_78031_01_|ES300_Chrome/,
    roles: [[/WG_SP_05\.001_Light_glass_0\|/, "trim", [12, 12, 13]]],
    // (its tail lamps' strokes are red, drawn nearer orange; the light bar's ends the indicators; the reflectors low down don't light)
    lampAs: { back: "tail" },
    parts: [
      { match: /_81550_.*\|Light_Map$/, box: [0.6, 0.83, 0.89, 0.93, -2.36, -1.9], role: "indL" },
      { match: /_81550_.*\|Light_Map$/, box: [-0.83, -0.6, 0.89, 0.93, -2.36, -1.9], role: "indR" },
    ],
    // (and the strokes in its outer tail lamps are drawn yellow)
    repaint: [...[[0.3, 0.635], [-0.635, -0.3]].map(x => ({ match: /_81580_.*\|Light_Map$/, box: [...x, 0.76, 0.884, -2.45, -2.2], role: "tail", flat: [158, 14, 18] })), ...[[0.58, 0.83], [-0.83, -0.58]].map(x => ({ match: /_81550_.*\|Light_Map$/, box: [...x, 0.76, 0.889, -2.36, -1.85], role: "tail", flat: [158, 14, 18] })), { match: /WK_OBJ\.01[23]_red_glass/, box: [-1, 1, 0.35, 0.5, -2.5, -2.1], role: "trim", flat: [104, 12, 14] }],
    paints: [
      { match: /\|InnerMap$/, rect: [0, 0.48, 0.83, 1], art: "map" },
      { match: /\|InnerMap$/, rect: [0.885, 0.615, 0.945, 0.648] }, { match: /\|InnerMap$/, rect: [0.885, 0.848, 0.945, 0.88] },
      { match: /\|Speaker$/, rect: [0.47, 0.81, 0.68, 0.95] }, { match: /\|Speaker_2$/, rect: [0.6, 0.8, 0.82, 0.94] },
    ],
    covers: [
      { on: "wheel", r: 0.034, dome: 0.003 }, { on: "steer", r: [0.046, 0.033], dome: 0.002 },
      // (the open door's front end: the engine's bay isn't seen past the dashboard)
      { on: "front", at: [0.65, 0.65], size: [0.21, 0.31], w: [[0.4, 0.985], [0.88, 0.985]], lift: 0, step: 0.1, over: /^$/, like: /\|Balck_S$/ },
    ],
    // (the pillar's trim and belt, and the seat, stay where they are)
    door: { x: 0.57, edge: false, jamb: false, not: /NS_NB|_S_soft/, outline: [[0.995, 0.23], [1.035, 0.45], [1.07, 0.6], [1.068, 0.75], [1.04, 0.87], [1.015, 0.915], [0.9, 0.98], [0.8, 1.05], [0.7, 1.118], [0.6, 1.183], [0.5, 1.243], [0.4, 1.293], [0.3, 1.333], [0.2, 1.364], [0.1, 1.386], [0, 1.4], [-0.1, 1.41], [-0.29, 1.42], [-0.29, 1.2], [-0.285, 1.02], [-0.225, 1.0], [-0.2, 0.85], [-0.188, 0.7], [-0.19, 0.4], [-0.205, 0.23]] },
  },
  // the CT5: the holes its caps' crests left, the broadcaster's name on the instruments' screen, the
  // phone makers' on the middle one (a map now) and the tyres' lettering
  "2a95320db9e14714b70714904dd292f7": {
    paints: [
      { match: /\|Interior$/, rect: [0.445, 0.755, 0.555, 0.845], fill: [6, 8, 12] },
      { match: /\|Interior$/, rect: [0.367, 0.527, 0.628, 0.662], art: "map" },
    ],
    roles: [[/\|Cap_CaarP$/, "paint"]],
    // (the reversing camera beside the badge's place)
    logos: [{ match: /\|(PlasticD|red_glass)$/, box: [0.01, 0.06, 0.885, 0.945, -2.34, -2.25] }],
    rings: [{ match: /tyres2$/, at: [0.5, 0.5], r: [0.37, 0.5] }],
    // (the ribbed mat in its tray, a picture cut out for 26 faces, isn't worth a draw of its own)
    drop: /\|grille$/,
    // (its radiator kept, dark, behind the grilles' fine mesh, which hides it from a coarse look, and a sheet
    // like it behind its slots (`over` nothing: no piece is cut for it): the cabin isn't seen through them)
    repaint: [{ match: /Ext_radiator/, box: [-1, 1, 0, 1, 1.8, 2.6], role: "trim", flat: [16, 17, 18], keep: true }],
    covers: [
      { on: "wheel", r: 0.031, dome: 0.003 },
      { on: "front", at: [0, 0.5], size: [0.6, 0.27], w: [[-0.61, 2.05], [0.61, 2.05]], lift: 0, step: 0.1, over: /^$/, like: /Ext_radiator/ },
    ],
    // (the seat's rail and the pillar's latch beside it stay where they are)
    door: { x: 0.56, edge: false, jamb: false, not: /Int_(main|seats|plasticdiffuse)_|doorgap_(plastic|alum)/, out: [[0.845, 0.89, 0.45, 0.91, -0.24, -0.155]], outline: [[0.955, 0.23], [0.97, 0.4], [1.005, 0.6], [1.01, 0.72], [1.0, 0.85], [0.98, 0.94], [0.9, 1.005], [0.8, 1.085], [0.7, 1.155], [0.6, 1.215], [0.5, 1.27], [0.4, 1.315], [0.3, 1.35], [0.2, 1.375], [0.1, 1.393], [0, 1.405], [-0.295, 1.41], [-0.295, 1.2], [-0.29, 0.98], [-0.21, 0.97], [-0.2, 0.8], [-0.2, 0.5], [-0.21, 0.23]] },
  },
  // the Traverse: the bow tie on the tailgate and the gold one on the steering wheel, its name across
  // the tailgate, the two letters in the grille with their backing, the phone makers' names on its
  // screen, the hi-fi's label and the tyres' lettering
  "38fcef192b1342449314c5e968542b44": {
    drop: /chev_badge_rear|rearspoiler_2022_(chrome|plasticdiffuse)\.001|frontgrill_RS_(plasticshiny__red|chromebright)|goldrough/,
    logos: [
      { match: /frontgrill_RS_blackpaint/, box: [0.32, 0.46, 0.83, 0.885, 2.44, 2.52] },
      { match: /Int_traverse_2022_chrome/, box: [0.36, 0.45, 1.155, 1.2, 0.7, 0.74] },
    ],
    paints: [
      { match: /\|selfillumrough$/, rect: [0.565, 0, 1, 0.26], art: "map" },
      { match: /\|selfillumrough$/, rect: [0.29, 0, 0.35, 0.036], fill: [0, 0, 0] },
    ],
    covers: [
      // (the badge's bed in the tailgate's strip)
      { on: "rear", at: [0, 1.246], size: [0.1, 0.031], like: /\|blackpaint1$/ },
      // (a dark sheet behind the lamps: the seats aren't seen through their gaps)
      { on: "front", at: [0, 0.86], size: [0.84, 0.27], w: [[-0.85, 1.98], [0.85, 1.98]], lift: 0, step: 0.1, over: /^$/, like: /\|blackpaint1$/ },
    ],
    rings: [{ match: /^tire$/, at: [0.5, 0.5], r: [0.37, 0.5] }],
    door: { x: 0.62, edge: false, jamb: false, outline: [[1.095, 0.41], [1.105, 0.6], [1.112, 0.9], [1.112, 1.2], [1.1, 1.275], [1.04, 1.32], [0.9, 1.455], [0.8, 1.545], [0.7, 1.625], [0.6, 1.685], [0.5, 1.727], [0.4, 1.757], [0.3, 1.777], [0.15, 1.793], [0, 1.8], [-0.095, 1.8], [-0.095, 1.3], [-0.03, 1.28], [-0.012, 0.9], [-0.02, 0.62], [-0.03, 0.41]] },
    // (the back window's heating wires are no lamps; nor's the whole of each fog lamp's housing)
    roles: [[/plasticdiffuse__orange/, "trim", [40, 26, 20]], [/foglights_glassclear/, "cover"]],
  },
  // the tuned 1996 Mustang: its nose is told (its own names say nothing of which end is which); the
  // tuner's banner across the windscreen a plain dark strip, its name off the wheels' spokes, the
  // dashboard and the engine, the hi-fi's and the maker's off the dials' sheet, the tyre maker's off
  // the walls, the stickers under the bonnet out
  "71e33d42df9143919b554161a5963aca": {
    front: 1,
    recolour: false,
    // (its whip aerial: a car's as tall as its roof)
    // (and what stands behind the grille's mesh, some of it the badge's own shape)
    logos: [
      { match: /Coloured_Material1/, box: [-0.86, -0.77, 0.87, 1.69, 0.77, 0.83] },
      { match: /(Coloured|EngineA)_Material1/, box: [-0.35, 0.35, 0.53, 0.73, 1.98, 2.2] },
    ],
    // (its glass is one sheet inside another, clear but for a banner with its maker's name: the outer one, tinted)
    // (and the banner's letters out of the black band along the windscreen's top)
    drop: /TexturedA_Material1|WindowInside_Geo[^|]*\|([^|]*WindowA_Material1|Black_Window)$/,
    roles: [[/\|Black_Window$/, "trim"]],
    plainGlass: /WindowA_Material1$/,
    // (small pictures and much shape: a phone's file is only smaller with less of that)
    phone: { body: 100000 },
    // (the back window's low, and in many little pieces: a window all the same, no lamp's cover)
    parts: [{ match: /WindowA_Material1$/, box: [-1, 1, 0.8, 1.5, -1.8, 1], role: "glass" }],
    farFlat: [[/GrilleAlpha1A_Material1$/, [26, 27, 29]]],
    paints: [
      // (names and a badge pressed into the dashboard, the steering wheel, under the bonnet and round the tyres)
      { match: /InteriorA_Material1$/, rect: [0.685, 0.137, 1, 0.347], bump: true },
      { match: /InteriorA_Material1$/, rect: [0.235, 0.755, 1, 0.835], bump: true },
      { match: /InteriorA_Material1$/, rect: [0.325, 0.83, 1, 1], bump: true },
      { match: /(EngineA|BadgeA)_Material1$/, rect: [0, 0, 1, 1], bump: true },
      { match: /Wheel1A_Material1$/, rect: [0, 0, 1, 0.83], bump: true },
      { match: /Wheel1A_Material1$/, rect: [0, 0.83, 0.2, 1], bump: true },
      { match: /\|Black_Window$/, rect: [0, 0, 1, 1], fill: [0, 0, 0] },
      { match: /Wheel1A_Material1$/, rect: [0, 0, 0.53, 0.125], fill: [205, 205, 205] },
      { match: /Wheel1A_Material1$/, rect: [0, 0.64, 0.19, 1], fill: [16, 16, 16] },
      { match: /InteriorA_Material1$/, rect: [0.685, 0.14, 1, 0.36], fill: [30, 30, 30] },
      { match: /InteriorA_Material1$/, rect: [0.665, 0.525, 0.875, 0.595], fill: [30, 30, 30] },
      { match: /InteriorA_Material1$/, rect: [0.855, 0.42, 0.925, 0.46], fill: [30, 30, 30] },
      { match: /InteriorA_Material1$/, rect: [0.6, 0.695, 0.8, 0.76], fill: [30, 30, 30] },
      { match: /InteriorA_Material1$/, rect: [0.235, 0.762, 1, 0.838], fill: [30, 30, 30] },
      { match: /InteriorA_Material1$/, rect: [0.325, 0.835, 0.77, 1], fill: [30, 30, 30] },
    ],
    // (one skin from nose to tail, the doors' gaps drawn on)
    door: {
      outline: [[0.69, 0.262], [0.725, 0.3], [0.73, 0.5], [0.725, 0.78], [0.69, 0.848], [0.62, 0.862], [0.4, 1.0], [0.2, 1.115], [0.0, 1.19], [-0.2, 1.226], [-0.45, 1.23], [-0.595, 1.218], [-0.6, 0.9], [-0.675, 0.868], [-0.685, 0.8], [-0.69, 0.5], [-0.66, 0.3], [-0.62, 0.262]],
      cut: [{ match: /./, x: 0.64 }], edge: { top: 0.875 }, jamb: { top: 0.875 },
    },
    // (the model's name pressed into the back bumper; a dark sheet behind the grille and the lamps)
    covers: [
      { on: "rear", at: [0, 0.49], size: [0.4, 0.05], step: 0.012, lift: 0.002, like: /Paint_Material1$/ },
      { on: "front", at: [0, 0.63], size: [0.34, 0.095], w: [[-0.35, 1.97], [0.35, 1.97]], lift: 0, step: 0.1, over: /^$/, like: /1996Base_Material1$/ },
      { on: "front", at: [0, 0.62], size: [0.76, 0.1], w: [[-0.77, 1.74], [0.77, 1.74]], lift: 0, step: 0.1, over: /^$/, like: /1996Base_Material1$/ },
    ],
    rings: [{ match: /Wheel1A_Material1$/, at: [0.5, 0.5], r: [0.27, 0.385] }],
    // (its rims and tyres are one picture: where the rubber starts)
    wall: 0.8,
  },
  // the M4: its paint is three plain materials (the trim's sheet of pictures was taken for it); the
  // roundels on the bonnet, the boot lid, the wheels' caps and the steering wheel, the model's name in
  // the grille, on the boot lid and the wings' gills, the stripes on the calipers, the seats and the
  // sills, the car's own picture on the dashboard's screen and the tyres' lettering
  f8141ecd755547989c9209784b71ad43: {
    paintMat: "m4car_body1",
    roles: [[/car_(bodykit|hood)1_0\|/, "paint"], [/TireBlur/, "tyre", [20, 20, 21]]],
    drop: /car_grill1_0\||\|phong11$/,
    logos: [
      { match: /car_bodykit_plast1/, box: [-0.06, 0.06, 0.64, 0.73, 2.27, 2.38] },
      { match: /car_body_m4:car_plast1/, box: [-0.07, 0.07, 0.85, 0.99, -2.35, -2.28] },
    ],
    paints: [
      // (the same marks pressed in, and the tyres' names)
      { match: /\|m4car_interior1$/, rect: [0.578, 0.226, 0.606, 0.256], bump: true },
      { match: /\|m4car_interior1$/, rect: [0.825, 0.13, 0.888, 0.162], bump: true },
      { match: /\|m4car_interior1$/, rect: [0.322, 0.628, 0.345, 0.665], bump: true },
      { match: /TireBlur_Material1$/, rect: [0.5, 0, 1, 0.285], bump: true },
      { match: /TireBlur_Material1$/, rect: [0.77, 0.28, 1, 0.6], bump: true },
      { match: /TireBlur_Material1$/, rect: [0, 0.72, 1, 1], bump: true },
      { match: /TireBlur_Material1$/, rect: [0.05, 0.64, 0.23, 0.73], bump: true },
      { match: /\|m4car_(bodykit_)?plast1$/, rect: [0.335, 0.055, 0.5, 0.205], fill: [18, 18, 19] },
      { match: /\|m4car_(bodykit_)?plast1$/, rect: [0.805, 0, 1, 0.19], fill: [18, 18, 19] },
      { match: /\|m4car_(bodykit_)?plast1$/, rect: [0.66, 0.005, 0.805, 0.065], fill: [14, 14, 15] },
      { match: /\|m4car_interior1$/, rect: [0.715, 0.003, 1, 0.105], art: "map" },
      { match: /\|m4car_interior1$/, rect: [0.905, 0.11, 1, 0.22], fill: [14, 14, 15] },
      { match: /\|m4car_interior1$/, rect: [0.82, 0.125, 0.895, 0.17], fill: [14, 14, 15] },
      { match: /\|m4car_emissive1$/, rect: [0.42, 0.56, 0.76, 0.66], fill: [70, 8, 14] },
      { match: /\|m4car_interior1$/, rect: [0.16, 0.068, 0.2, 0.105] },
      { match: /Rim_072_Garage1$/, rect: [0.72, 0, 1, 0.27], fill: [0, 0, 0] }, { match: /Rim_072_Garage1$/, rect: [0.5, 0.9, 0.55, 0.95], fill: [228, 228, 228] },
    ],
    // (one skin from nose to tail, the doors' gaps drawn on)
    door: {
      outline: [[0.83, 0.258], [0.868, 0.3], [0.872, 0.5], [0.868, 0.757], [0.85, 0.83], [0.8, 0.905], [0.62, 0.99], [0.49, 1.08], [0.33, 1.19], [0.165, 1.26], [0, 1.29], [-0.24, 1.303], [-0.48, 1.284], [-0.55, 1.268], [-0.483, 0.96], [-0.523, 0.838], [-0.54, 0.692], [-0.5, 0.498], [-0.418, 0.352], [-0.32, 0.279], [-0.2, 0.258]],
      cut: [{ match: /^(?!.*body_Mesh.*interior1)/, x: 0.66 }], edge: { top: 0.915 }, jamb: { top: 0.915 },
    },
    covers: [
      { on: "wheel", r: 0.036, dome: 0.003 },
      // (the open door's front end: the engine's bay isn't seen past the dashboard)
      { on: "front", at: [0.68, 0.61], size: [0.15, 0.26], w: [[0.5, 0.895], [0.86, 0.895]], lift: 0, step: 0.1, over: /^$/, like: /car_plast1$/ },
    ],
  },
  // the Panamera: its lamps' glow is drawn in a code's colours (green the headlamps, blue the
  // reversing lamps): white; the crest on the steering wheel and the one in the wheels' picture, the
  // model's name on the dashboard and the dial, the maker's on the engine's cover and the tyres' walls
  f472abb10e07442b80f46ade49a24d64: {
    whiteGlow: /phong(6|14)SG1$/,
    paints: [
      // (the same marks pressed in: the steering wheel's, the engine cover's, the wheels')
      { match: /phong8SG1$/, rect: [0.258, 0.484, 0.33, 0.585], bump: true },
      { match: /phong8SG1$/, rect: [0.262, 0.462, 0.323, 0.482], bump: true },
      { match: /phong18SG1$/, rect: [0.17, 0.63, 0.23, 0.84], bump: true },
      { match: /phong18SG1$/, rect: [0.515, 0.63, 0.575, 0.84], bump: true },
      { match: /phong18SG1$/, rect: [0.29, 0.745, 0.445, 0.835], bump: true },
      { match: /phong1SG1$/, rect: [0, 0, 1, 1], bump: true },
      { match: /Wheel1A_8732324$/, rect: [0, 0, 0.205, 0.265], bump: true },
      { match: /phong8SG1$/, rect: [0.255, 0.495, 0.335, 0.59], fill: [41, 41, 41] },
      { match: /phong8SG1$/, rect: [0.415, 0.1, 0.535, 0.132], fill: [0, 0, 0] },
      { match: /phong8SG1$/, rect: [0.57, 0.795, 0.645, 0.83], fill: [41, 41, 41] },
      { match: /phong18SG1$/, rect: [0.17, 0.63, 0.23, 0.84] }, { match: /phong18SG1$/, rect: [0.515, 0.63, 0.575, 0.84] },
      { match: /phong18SG1$/, rect: [0.29, 0.745, 0.445, 0.835] }, { match: /phong18SG1$/, rect: [0.825, 0.295, 1, 0.455], fill: [0, 0, 0] },
      { match: /Wheel1A_8732324$/, rect: [0, 0, 0.205, 0.265] },
    ],
    // (one skin from nose to tail, the doors' gaps drawn on)
    door: {
      outline: [[0.88, 0.214], [0.911, 0.25], [0.913, 0.6], [0.908, 0.838], [0.87, 0.903], [0.765, 0.962], [0.587, 1.093], [0.392, 1.207], [0.198, 1.28], [0.003, 1.312], [-0.32, 1.325], [-0.353, 1.326], [-0.256, 0.96], [-0.199, 0.757], [-0.175, 0.547], [-0.167, 0.336], [-0.172, 0.214]],
      cut: [{ match: /./, x: 0.68 }], edge: { top: 0.95 }, jamb: { top: 0.95 },
    },
    // (the plate's bed, half of it through the bumper; its name's letters, let into the boot lid)
    logos: [{ match: /phong3SG1$/, box: [-0.16, 0.16, 0.54, 0.71, -2.46, -2.41] }],
    covers: [
      { on: "rear", at: [0, 0.883], size: [0.29, 0.02], step: 0.008, slope: 0.06, like: /phong2SG1$/ },
      // (the open door's front end: the engine's bay isn't seen past the dashboard)
      { on: "front", at: [0.5, 0.6], size: [0.36, 0.27], w: [[0.1, 0.945], [0.88, 0.945]], lift: 0, step: 0.1, over: /^$/, like: /phong10SG1$/ },
    ],
    rings: [{ match: /Wheel1A_8732324$/, at: [0.5, 0.5], r: [0.285, 0.41] }],
    // (its tail lamps' covers are red, all of them)
    roles: [[/\|FINAL_MODEL_17phong15SG1$/, "tail"]],
    farFlat: [[/phong15SG1$/, [120, 8, 12]], [/phong14SG1$/, [58, 62, 68], [-1, 1, 0.5, 0.95, 1.5, 2.6]]],
    panels: [{ print: "wide", at: [-0.01, 0.841, 0.5725], size: [0.285, 0.092], tilt: 0.195 }],
  },
  // the S 65 coupe: every star, the model's and the tuner's names are one sheet of labels (out), the
  // star in the grille a loose piece, the ones in the wheels' picture and the tuner's name beside
  // them, the tyre maker's round the walls; its steering wheel is one piece with the cabin, its
  // doors' gaps drawn on
  a9a2e24df28049ce83e9c35cc1a2b3fa: {
    // (its glass roof has no glass: a dark one, its blind drawn under it)
    sheets: [
      { corners: [[0.56, 1.341, 0.16], [0.52, 1.381, -0.73], [0, 1.407, -0.75], [0, 1.389, 0.115]], role: "black", flat: [12, 13, 15] },
      { corners: [[0, 1.389, 0.115], [0, 1.407, -0.75], [-0.52, 1.381, -0.73], [-0.56, 1.341, 0.16]], role: "black", flat: [12, 13, 15] },
      { corners: [[0.56, 1.33, 0.16], [0.52, 1.37, -0.73], [-0.52, 1.37, -0.73], [-0.56, 1.33, 0.16]], role: "interior", flat: [128, 126, 122] },
    ],
    recolour: false,
    far: 2000,
    drop: /\|lables$/,
    logos: [{ match: /\|Texture$/, box: [-0.1, 0.1, 0.47, 0.68, 2.48, 2.53] }, { match: /_f_bumper_s_lines_0\|/, box: [-0.55, -0.3, 0.36, 0.56, 2.1, 2.52] },
      // (its parking sensors, drawn as black rings as wide as a hand)
      ...[[0.27, 0.353, 0.37, 0.46, 2.4, 2.5], [0.71, 0.785, 0.44, 0.53, 2.2, 2.4], [0.91, 0.94, 0.52, 0.61, 1.9, 2.1], [0.2, 0.28, 0.59, 0.68, -2.55, -2.5], [0.67, 0.735, 0.59, 0.67, -2.45, -2.3], [0.85, 0.885, 0.41, 0.5, -2.2, -2]]
        .flatMap(b => [b, [-b[1], -b[0], ...b.slice(2)]]).map(box => ({ match: /_bumper_s_lines_0\|/, box }))],
    // (its panels' gaps are ribbons laid on them: as thin as a gap is, close by; too fine a line for the traffic's bodies)
    thin: { match: /\|lines$/, to: 0.22 }, nearOnly: /\|lines$/,
    roles: [[/\|lines$/, "trim", [7, 7, 8]]],
    // (the cabin's one black all over: the seats and the doors' lower halves tan, the roof's lining grey)
    repaint: [
      ...[[0.09, 0.66], [-0.66, -0.09]].flatMap(([a, b]) => [[a, b, 0.33, 1.19, -0.8, 0.24], [a, b, 0.33, 0.62, 0.24, 0.42], [a, b, 0.33, 1.19, -1.8, -0.8]]).map(b => ({ match: /\|interior$/, box: b, role: "interior", flat: [142, 98, 66] })),
      ...[[0.62, 0.84], [-0.84, -0.62]].map(([a, b]) => ({ match: /\|interior$/, box: [a, b, 0.36, 0.86, -1.3, 0.9], role: "interior", flat: [142, 98, 66] })),
      { match: /\|interior$/, box: [-0.84, 0.84, 1.18, 1.43, -1.9, 0.24], role: "interior", flat: [128, 126, 122] },
      // (only a shape, without a dial, a vent or a seam: they're drawn on it)
      { match: /\|interior$/, to: [0, 1.05, -0.4], box: [-0.83, 0.83, 0.735, 0.925, 0.36, 0.7], lean: 0.45, role: "interior", print: "dash #8e6242 #3d2415" },
      ...[[0.09, 0.66], [-0.66, -0.09]].flatMap(([a, b]) => [
        { match: /\|interior$/, to: [(a + b) / 2, 0.95, 0.6], box: [a, b, 0.45, 1.22, -0.56, -0.05], lean: 0.6, role: "interior", print: "seat #8e6242" },
        { match: /\|interior$/, to: [(a + b) / 2, 2, 0], across: "top", box: [a, b, 0.4, 0.62, -0.25, 0.34], lean: 0.6, role: "interior", print: "seat #8e6242" },
        { match: /\|interior$/, to: [(a + b) / 2, 0.95, 0], box: [a, b, 0.45, 1.1, -1.75, -0.95], lean: 0.6, role: "interior", print: "seat #8e6242" },
      ]),
      ...[[0.62, 0.84], [-0.84, -0.62]].map(x => ({ match: /\|interior$/, to: [0, 0.8, 0.1], across: "z", box: [...x, 0.36, 0.93, -0.52, 0.86], lean: 0.6, role: "interior", print: "card #8e6242 #3d2415" })),
    ],
    panels: [
      { print: "wide", at: [0.17, 0.973, 0.598], size: [0.62, 0.122], tilt: 0.308 },
      ...[0.51, 0.284].map(x => ({ print: "spoke", plain: true, steer: true, at: [x, 0.924, 0.319], size: [0.056, 0.037], tilt: 0.33 })),
    ],
    // (each tail lamp is one thin lens with its picture: all of it lights, not the triangles whose corners are bright)
    parts: [{ match: /\|Texture$/, both: true, box: [0.3, 0.9, 0.7, 0.95, -2.5, -1.9], role: "tail" }],
    // (its headlamps from afar the grey of their glass)
    farFlat: [[/\|Texture$/, [70, 74, 80], [-0.95, 0.95, 0.5, 0.85, 1.8, 2.45]]],
    wall: 0.79,
    paints: [
      // (the tyres' and the wheels' names, pressed in)
      { match: /Wheel1A_3D_3DWh_c96cb19$/, rect: [0, 0, 1, 0.86], bump: true },
      { match: /\|Texture$/, rect: [0.67, 0, 0.99, 0.31], fill: [10, 10, 11] },
      { match: /Wheel1A_3D_3DWh_c96cb19$/, rect: [0, 0, 0.3, 0.27], fill: [52, 52, 52] },
      { match: /Wheel1A_3D_3DWh_c96cb19$/, rect: [0, 0.27, 0.145, 0.91], fill: [205, 205, 205] },
    ],
    rings: [{ match: /Wheel1A_3D_3DWh_c96cb19$/, at: [0.5, 0.5], r: [0.275, 0.41] }],
    steer: { match: /S65_Car_interior1_interior_0/, at: [0.3966, 0.9353, 0.331], r: 0.215, tilt: 0.36, depth: [-0.07, 0.05] },
    door: {
      outline: [[0.84, 0.305], [0.882, 0.35], [0.882, 0.6], [0.88, 0.903], [0.814, 0.976], [0.765, 0.99], [0.587, 1.114], [0.392, 1.203], [0.165, 1.268], [-0.094, 1.292], [-0.32, 1.292], [-0.531, 1.276], [-0.499, 1.0], [-0.548, 0.838], [-0.54, 0.66], [-0.491, 0.498], [-0.418, 0.384], [-0.288, 0.32]],
      cut: [{ match: /./, x: 0.68 }], edge: { top: 0.985 }, jamb: { top: 0.985 },
    },
    covers: [
      { on: "wheel", r: 0.04, dome: 0.003 },
      // (the middle of the grille, where the badge was)
      { on: "front", at: [0, 0.578], r: 0.086, w: [[-0.09, 2.475], [0.09, 2.475]], dome: 0.012, lift: 0, over: /^$/, like: /\|plasGloss$/ },
      // (the open door's front end: the engine's bay isn't seen past the dashboard)
      { on: "front", at: [0.67, 0.63], size: [0.21, 0.3], w: [[0.4, 0.875], [0.92, 0.875]], lift: 0, step: 0.1, over: /^$/, like: /\|plas_R$/ },
    ],
  },
  // the 2011 Cayenne: its lamps' glow is drawn in a code's colours (green the headlamps, blue the
  // reversing lamps): white; the crest on the steering wheel, a stray white piece
  // of the floor that shows in the grille (the blank shield pressed into the bonnet's nose stays: a cover
  // there shows more than it does)
  c781eeb2c0e14f6e94d21feef6b5e7b3: {
    whiteGlow: /^(Light_Ref|Lights)$/,
    paints: [{ match: /\|internal$/, rect: [0, 0, 1, 1], dim: 0.9 }, { match: /\|internal$/, rect: [0.215, 0.545, 0.305, 0.595], fill: [30, 30, 30] }],
    logos: [{ match: /\|Chassis$/, box: [-0.07, 0.07, 0.62, 0.72, 2.1, 2.2] }],
    door: { outline: [[0.875, 0.37], [0.895, 0.5], [0.905, 0.75], [0.9, 0.95], [0.88, 1.03], [0.8, 1.13], [0.7, 1.215], [0.6, 1.3], [0.5, 1.38], [0.4, 1.455], [0.3, 1.52], [0.2, 1.565], [0.1, 1.592], [0, 1.607], [-0.2, 1.62], [-0.39, 1.627], [-0.36, 1.4], [-0.325, 1.18], [-0.285, 1.0], [-0.265, 0.7], [-0.27, 0.37]], cut: [{ match: /./, x: 0.7 }], edge: { top: 1.05 }, jamb: { top: 1.05 } },
    // (its cabin's one small picture, bright metal by its numbers: leather, with the dials and the screen drawn sharp over it)
    roles: [[/\|internal$/, "interior"]],
    repaint: [[0.143, 0.664], [-0.664, -0.143]].map(([a, b]) => ({ match: /\|internal$/, to: [(a + b) / 2, 1.1, 0.6], box: [a, b, 0.6, 1.24, -0.45, -0.02], lean: 0.6, role: "interior", print: "seat #4a4b4f" })),
    panels: [
      { print: "dials", at: [0.389, 1.162, 0.502], size: [0.29, 0.1], tilt: 0.05 },
      { print: "map", at: [0, 1.023, 0.452], size: [0.168, 0.116], tilt: 0.19 },
    ],
  },
  // the NX: the emblem in the grille, on the wheels and the steering wheel, the names across the
  // tailgate, the name on the screen, its show plates, the tyre maker's names
  "6ec3585436b8434a89e0023d30b877d1": {
    drop: /Trunk_Chrome_Shiny/,
    steer: { at: [0.37, 0.985, 0.403], r: 0.195, tilt: 0.464 },
    // (its light grey metal, by its name taken for a lamp)
    roles: [[/\|MetalLight$/, "auto"]],
    logos: [
      { match: /./, box: [-0.09, 0.09, 0.675, 0.81, 2.272, 2.335] },
      { match: /\|MetalLight$/, box: [0.33, 0.41, 0.985, 1.035, 0.34, 0.372] },
      { match: /./, box: [-0.28, 0.28, 0.465, 0.605, 2.275, 2.315] },
      { match: /./, box: [-0.28, 0.28, 0.75, 0.89, -2.265, -2.185] },
    ],
    // (the last: a dark sheet close behind the grille: the orange seats showed through its slits)
    covers: [
      { on: "wheel", r: 0.03, dome: 0.003 },
      { on: "front", at: [0, 0.755], size: [0.3, 0.1], w: [[-0.3, 2.197], [-0.15, 2.215], [0.15, 2.215], [0.3, 2.197]], cell: 0.15, lift: 0, over: /^nothing$/, like: /Body_PlasticDark/ },
    ],
    door: { match: /FrontLeftDoor_/ },
    paints: [
      { match: /\|Screens$/, rect: [0.07, 0.13, 0.92, 0.505], art: "map" },
      { match: /\|Wheels$/, rect: [0.335, 0.435, 0.445, 0.525], normal: true },
      { match: /\|Wheels$/, rect: [0.095, 0.44, 0.145, 0.63], normal: true }, { match: /\|Wheels$/, rect: [0.205, 0.46, 0.255, 0.63], normal: true },
      { match: /\|Wheels$/, rect: [0.855, 0.51, 0.905, 0.71], normal: true }, { match: /\|Wheels$/, rect: [0.765, 0.51, 0.815, 0.67], normal: true },
      { match: /\|Wheels$/, rect: [0.33, 0.82, 0.61, 0.875], normal: true }, { match: /\|Wheels$/, rect: [0.35, 0.915, 0.67, 0.975], normal: true },
    ],
  },
  // the Hummer: its name spelt out in the light bar, the marks on its doors, tailgate, seats,
  // steering wheel and dashboard, the wheel caps, the maker's tiles on the screen, the tyre maker's names
  // (and the seats' stitching and the front doors' switch marks: a draw call each, cut out of pictures that repeat)
  "7cd584fc9ba54acd9002d4286a08e419": {
    recolour: false,
    door: { match: /_Door_FL_/ },
    drop: /Ext_Hummer_boot_blackpaint|hummerev|\|Alpha_L$|dash_edition_icons|Door_F[LR]_Buttons_icons|\|(stitches|SW_Costura)$/,
    covers: [
      { on: "wheel", r: 0.045, dome: 0.003 }, { on: "steer", at: [0, -0.1495], size: [0.036, 0.0115], like: /steeringwheel_plasticdiffuse/ },
      // (the letters were holes in the light bar's six middle panes: each pane laid again, whole)
      ...[[0.0907, 2.446, 2.439], [0.275, 2.439, 2.428], [0.4605, 2.427, 2.399]].flatMap(([u, a, b]) => [1, -1].map(m => (
        { on: "front", at: [u * m, 1.095], size: [0.0752, 0.0158], w: m > 0 ? [[u - 0.075, a], [u + 0.075, b]] : [[-u - 0.075, b], [-u + 0.075, a]], lift: 0, cut: true, over: /LightsMain__Etrunk/, like: /LightsMain__Etrunk/ }))),
    ],
    paints: [
      { match: /\|screen1$/, rect: [0.125, 0.15, 0.925, 0.45], art: "map" },
      // (the driver's own is drawn dark on white: too bright to read)
      { match: /\|screen1$/, rect: [0.1, 0.57, 0.94, 0.94], dim: 0.62 },
      { match: /\|tire$/, rect: [0.32, 0.3, 0.71, 0.385], fill: [20, 20, 20] }, { match: /\|tire$/, rect: [0.33, 0.815, 0.71, 0.895], fill: [20, 20, 20] }, { match: /\|tire$/, rect: [0.215, 0.47, 0.275, 0.71], fill: [20, 20, 20] },
    ],
    // (the back window's heating wires: orange, they're no lamps)
    roles: [[/\|orange_defrost$/, "trim", [40, 26, 20]]],
  },
  // the Sierra: the letters in the grille, on the tailgate, the doors, the bed's wall and the wings'
  // vents, the red ones on the steering wheel and the sills, the speakers' maker; the seats' and doors'
  // stitching and the switches' lit marks (a draw call each, cut out of pictures)
  "41d0b29e3d2f4854a9b6349ccf918a1e": {
    drop: /Ext_Sierra_AT4_rearcab_plasticdiffuse__grey|Frontgrill_gmc_|Ext_Door_F[LR]_AT4_|Ext_At4x?_Front_|Ext_AT4logo|stealingwheel_selfillumrough__gmc|__gmcred|doorsill_front_selfillumdiffuse__at4x[^|]*\|Interior_ICon|Ext_Door_Trunk_(AT4x|Denali)_chromebright|Trunk_Denali_plasticdiffuse__red1|Frontside_plasticdiffuse__exteriortex|Frontlight_plasticdiffuse__gmc|\|bose$|\|(Costuras|costura_roja|Red_Stitch)$|\|Interior_ICon$/,
    // (a peg left standing out of the bed's side)
    logos: [{ match: /rearcab_/, box: [1.005, 1.05, 0.965, 1.055, -1.175, -1.095] }],
    door: { match: /Door_(details_)?FL_/i, out: [[-2, 0.3, -1, 3, -4, 4]] },
  },
  // the Malibu: the bow ties front and rear, on the wheels and the steering wheel, its name on the
  // boot and the doors, the maker's on the screen, the speakers' maker
  "c689df3e4b6a4df1b0b409309d00a728": {
    drop: /goldshiny/,
    logos: [
      // (the frame of its own number plate: it stood through ours)
      { match: /blackpaint1/, box: [-0.25, 0.25, 0.39, 0.54, 2.26, 2.45] },
      { match: /Malibu_LS_chrome/, box: [0.4, 0.57, 0.95, 0.985, -2.37, -2.32] },
      { match: /Malibu_LS_chrome/, box: [-0.1, 0.1, 0.57, 0.66, 2.35, 2.46] }, { match: /Malibu_LS_chrome/, box: [-0.09, 0.09, 0.92, 0.99, -2.42, -2.38] },
      { match: /Door_FL_chrome/, box: [0.9, 0.93, 0.62, 0.66, 0.59, 0.88] }, { match: /Door_FR_chrome/, box: [-0.93, -0.9, 0.62, 0.66, 0.59, 0.88] },
    ],
    covers: [{ on: "wheel", r: 0.03, dome: 0.003 }, { on: "steer", at: [0, 0.034], size: [0.042, 0.022] }],
    // (both front doors' skins are named the right's, both mirrors' the left's)
    door: { match: /Ext_Door_FL_|Int_[dD]oor_FL_|Ext_interior_FL_carpaint|Ext_Door_FR_carpaint/, out: [[-2, 0.3, -1, 3, -4, 4]] },
    paints: [
      { match: /\|dash$/, rect: [0.765, 0.86, 0.995, 0.995], art: "map" },
      { match: /\|dash$/, rect: [0.87, 0.77, 0.99, 0.835], fill: [60, 60, 60] }, { match: /\|dash$/, rect: [0.6, 0.055, 0.725, 0.115] },
    ],
  },
  // the 2010 Raptor: the name across the grille, the names on the tailgate and the wings, the
  // letters on the wheels, the oval on the steering wheel; its cab's skin is one piece, the door's gaps drawn on
  "607459e78b8141beb99c9e347aabef9a": {
    recolour: false,
    paintMat: "CaarP",
    drop: /winga_body_2_EXT_Metal|body_body_2_EXT_Metal/,
    roles: [[/digital_gauge/, "interior", [12, 14, 16]]],
    paints: [{ match: /\|Int_Display$/, rect: [0.165, 0.85, 0.275, 0.898], fill: [7, 8, 9] }],
    // (what's left of the letters on the right front door)
    logos: [{ match: /EXT_Metal/, box: [-1, -0.975, 0.8, 0.855, 0.91, 1.04] }],
    covers: [
      { on: "rear", at: [0, 1.174], r: [0.135, 0.06], lift: 0.001, like: /winga_body_2_CaarP/ },
      { on: "front", at: [0, 0.99], size: [0.46, 0.06], w: [[-0.47, 2.655], [-0.4, 2.68], [-0.3, 2.705], [-0.2, 2.72], [-0.1, 2.731], [0, 2.736], [0.1, 2.731], [0.2, 2.72], [0.3, 2.705], [0.4, 2.68], [0.47, 2.655]], thick: 0.05, lift: 0, deep: 0.1, cut: true, step: 0.012, like: /hooda_plastic2/ },
      { on: "wheel", r: 0.045, dome: 0.003 }, { on: "steer", size: [0.05, 0.024] },
    ],
    door: {
      outline: [[1.173, 0.508], [1.195, 0.75], [1.206, 0.93], [1.206, 1.365], [1.157, 1.414], [1.0, 1.542], [0.844, 1.669], [0.648, 1.806], [0.53, 1.839], [0.256, 1.874], [-0.061, 1.89], [-0.07, 1.4], [-0.086, 0.52]],
      cut: [{ match: /body_(body|plastic2|rubber_trim|frame|black|weatherstrip)_/, x: 0.7 }, { match: /interior_(plastic|bump_plastic|metal|chrome|mottled)_/, x: 0.78 }],
      // (the seat's side, the dashboard's end, the pillars' trim)
      out: [[0.55, 0.785, 0, 2.2, -0.2, 1.3], [0.7, 0.79, 1.5, 1.75, -0.05, 0.05]],
      // (a thin pillar: an edge along it would show inside the windscreen)
      edge: { bare: [[0.55, 1.3, 1.25, 1.9]] }, jamb: { bare: [[0.55, 1.3, 1.25, 1.9], [-0.2, 0.02, 1.32, 1.95]] },
    },
  },
  // the 2014 C 63: the star in the grille, on the boot and the wheels, the badge on the bonnet, the
  // tuner's name round the rims; one skin for the whole body, the door's gaps drawn on
  "f3b3da1832294845be7b05a21b5ad8fd": {
    recolour: false,
    logos: [
      { match: /./, box: [-0.12, 0.12, 0.49, 0.72, 2.18, 2.31] },
      { match: /./, box: [-0.05, 0.05, 0.74, 0.8, 2.09, 2.19] },
      { match: /./, box: [-0.07, 0.07, 0.87, 1.0, -2.27, -2.23] },
      // (the maker's label on the pillar behind each door; the tuner's name on the seats' backs)
      { match: /Engine_Geo/, box: [0.745, 0.82, 0.44, 0.655, -0.44, -0.375] }, { match: /Engine_Geo/, box: [-0.82, -0.745, 0.44, 0.655, -0.44, -0.375] },
      { match: /Interior_Geo/, box: [0.31, 0.39, 0.845, 0.865, -0.335, -0.32] }, { match: /Interior_Geo/, box: [-0.405, -0.33, 0.84, 0.855, -0.37, -0.35] },
    ],
    covers: [
      { on: "wheel", r: 0.036, dome: 0.003 }, { on: "steer", r: 0.03, dome: 0.002 },
      // (the grille's bar goes on across where the star stood)
      { on: "front", at: [0, 0.6125], size: [0.096, 0.0115], w: [[-0.1, 2.2665], [0, 2.2745], [0.1, 2.2665]], thick: 0.04, lift: 0, over: /Kit0_Coloured/, like: /Kit0_Coloured/ },
    ],
    paints: [
      { match: /d8d3721/, rect: [0, 0, 0.27, 0.27], fill: [70, 70, 70] }, { match: /d8d3721/, rect: [0.29, 0.015, 0.79, 0.095] },
      // (the tuner's name on the speedometer, the plaque on the dashboard, the crest by the gear lever)
      { match: /InteriorA_Material/, rect: [0.262, 0.779, 0.338, 0.803], fill: [9, 9, 9] }, { match: /InteriorA_Material/, rect: [0.212, 0.708, 0.4, 0.742] },
      { match: /InteriorA_Material/, rect: [0.598, 0.222, 0.692, 0.31], fill: [120, 122, 122] },
    ],
    door: {
      outline: [[0.852, 0.249], [0.864, 0.338], [0.878, 0.457], [0.886, 0.594], [0.881, 0.697], [0.86, 0.817], [0.78, 0.93], [0.67, 1.045], [0.46, 1.075], [0.381, 1.125], [0.21, 1.228], [0.004, 1.288], [-0.236, 1.3], [-0.4925, 1.305], [-0.4925, 1.0], [-0.5045, 0.851], [-0.4925, 0.697], [-0.458, 0.543], [-0.415, 0.389], [-0.376, 0.286]],
      cut: [{ match: /Kit0_(Paint|Coloured|Base|Window|WindowInside)_Geo/, x: 0.55 }, { match: /Interior_Geo/, x: 0.7 }],
      // (the seat's switches and its belt's buckle)
      out: [[0.5, 0.685, 0.2, 0.75, -0.55, 0.95]],
      // (a thin pillar: an edge along it would show inside the windscreen)
      edge: { bare: [[-0.1, 0.82, 0.9, 1.35]] }, jamb: { bare: [[-0.1, 0.82, 0.9, 1.35], [-0.6, -0.4, 0.97, 1.35]] },
    },
    // (bits of the windscreen's frame and the wing's trim that the line catches)
    notDoor: [[0.55, 0.7, 1.0, 1.06, 0.63, 0.71], [0.78, 0.82, 0.82, 0.89, 0.805, 0.862]],
    panels: [{ print: "map", at: [0.004, 0.8915, 0.6145], size: [0.15, 0.072], tilt: 0.12 }],
  },
  // the C 63 S: the star in the grille, on the boot, the wheels and the steering wheel, the badge on
  // the bonnet, the names on the boot, the tuner's on the rims and the brakes, the tyre maker's
  "07f1e84892384aa08891b1f4cf266dd0": {
    recolour: false,
    paintMat: "c63MAT_AMG_C63_Base_004",
    door: { match: /ANC_Door_L_/ },
    // (the red strips low in its bumper don't light: drawn in one picture with the lamps, they'd light in shards)
    repaint: [[0.4, 0.7], [-0.7, -0.4]].map(x => ({ match: /MAT_Lights1$/, box: [...x, 0.565, 0.612, -2.32, -2.2], role: "reflector" })),
    // (the grille's bright bars are thin: from afar it's the dark behind them)
    farFlat: [[/MAT_Details_MAT1$/, [40, 40, 42], [-0.5, 0.5, 0.46, 0.735, 2.1, 2.4]]],
    // (the corner of the sheet behind the wing, that would swing out in the air)
    notDoor: [[0.75, 0.85, 0.84, 0.97, 0.715, 0.86]],
    logos: [
      { match: /./, box: [-0.105, 0.105, 0.48, 0.7, 2.27, 2.36] },
      { match: /./, box: [-0.04, 0.04, 0.79, 0.85, 2.13, 2.22] },
      { match: /SM_FrontKit/, box: [0.25, 0.335, 0.555, 0.58, 2.25, 2.325] },
      { match: /./, box: [0.2, 0.41, 0.73, 0.78, -2.32, -2.25] }, { match: /./, box: [-0.41, -0.22, 0.73, 0.78, -2.31, -2.24] },
      { match: /MAT_Details_MAT1/, box: [0.85, 0.88, 0.69, 0.73, 0.9, 1.13] }, { match: /MAT_Details_MAT1/, box: [-0.88, -0.85, 0.69, 0.73, 0.9, 1.13] },
    ],
    covers: [{ on: "rear", at: [0, 0.838], r: 0.058, like: /MAT_AMG_C63_Base_004/ }, { on: "wheel", r: 0.04, dome: 0.003 },
      // (the grille's bars go on across where the star stood)
      ...[-0.062, 0, 0.062].map(u => ({ on: "front", at: [u, 0.592], size: [0.0045, u ? 0.076 : 0.1], w: [[-0.1, 2.338], [0.1, 2.338]], thick: 0.04, lift: 0, over: /SM_FrontKit.*MAT_Details_MAT1/, like: /ANC_SteeringWheel_16/ })),
      { on: "steer", at: [0, -0.0236], r: 0.038, dome: 0.002, like: /ANC_SteeringWheel_25/ }],
    paints: [
      // (the tuner's name on the sills, the steering wheel and the speedometer, the speakers' maker's)
      { match: /Details_INT1/, rect: [0.085, 0.05, 0.405, 0.095] }, { match: /Details_INT1/, rect: [0.745, 0.497, 0.965, 0.542] }, { match: /Details_INT1/, rect: [0.09, 0.78, 0.168, 0.796], fill: [2, 3, 5] },
      { match: /Details_INT1/, rect: [0.8, 0.742, 0.92, 0.768] }, { match: /Details_INT1/, rect: [0.828, 0.825, 0.872, 0.872] },
      { match: /c96cb19/, rect: [0.03, 0.29, 0.11, 0.88] }, { match: /c96cb19/, rect: [0.135, 0.3, 0.205, 0.7] }, { match: /c96cb19/, rect: [0.8, 0.3, 0.885, 0.7] },
      { match: /MAT_Tire_Brake1/, rect: [0.06, 0.32, 0.95, 0.72], fill: [146, 92, 40] },
      { match: /MAT_Tire_Hub1/, rect: [0.34, 0.01, 0.96, 0.16], fill: [204, 204, 204] },
    ],
  },
  // the Boss: the pony in the grille and on the steering wheel; its lamps' glow is a picture in
  // signal colours (green, blue), not light: painted out, and the bulbs' discs that are nothing else left out;
  // a body all of a piece, the door's gaps drawn on
  "e15676ce063f41d4aeffde06f36087b2": {
    recolour: false,
    paintMat: "Livery",
    roles: [[/_lod14_Internal_0/, "interior"]],
    logos: [{ match: /Chrome/, box: [-0.07, 0.08, 0.6, 0.75, 2.23, 2.3] }],
    covers: [{ on: "steer", r: 0.035 }],
    paints: [{ match: /\|Light$/, rect: [0, 0, 1, 1], only: "glow" }, { match: /\|Internal$/, rect: [0.09, 0.612, 0.165, 0.642] }],
    drop: /\|Refr$/,
    door: {
      outline: [[0.66, 0.278], [0.711, 0.475], [0.721, 0.594], [0.728, 0.8], [0.677, 0.946], [0.656, 0.97], [0.502, 1.1], [0.331, 1.165], [0.194, 1.228], [0.057, 1.276], [-0.114, 1.3], [-0.286, 1.3], [-0.457, 1.293], [-0.628, 1.276], [-0.666, 1.228], [-0.614, 0.985], [-0.628, 0.834], [-0.611, 0.697], [-0.568, 0.56], [-0.517, 0.423], [-0.465, 0.286]],
      cut: [{ match: /_lod(11_Livery|16_Plas1|2_Chrome|3_glass|15_glass_surr)_0/, x: 0.6 }, { match: /_lod14_Internal_0/, x: 0.72 }],
      // (a thin pillar: an edge along it would show inside the windscreen)
      edge: { most: 0.07, bare: [[-0.1, 0.72, 0.9, 1.35]] }, jamb: { bare: [[-0.1, 0.72, 0.9, 1.35], [-0.75, -0.55, 0.97, 1.35]] },
    },
    // (its cabin's one small picture: the dials and the radio's screen drawn sharp over it)
    panels: [
      ...[0.51, 0.298].map(x => ({ print: "dial", at: [x, 0.941, x > 0.4 ? 0.388 : 0.383], size: [0.096, 0.096], tilt: 0.78 })),
      { print: "map", at: [0.002, 0.8105, 0.278], size: [0.15, 0.066], tilt: 0.37 },
    ],
  },
  // the Q5: an Indian one, its wheel on the right and in pieces the finder takes a head restraint's hoop for;
  // the rings on the grille, the tailgate, the wheels' caps and the steering wheel's boss, the names on the
  // grille and the tailgate, its own plates, and the makers' names on its screens and a speaker
  a79c9a6542664da6ad15641d7e2b2b7c: {
    rhd: true, words: /\|(Texture|Icons|Disply)$/,
    phone: { tiles: 2 },
    // (the lamps low in its bumper, a picture of many colours: they'd light in shards)
    roles: [[/(Q5_Ext_Body79|polySurface2715)_Texture/, "reflector"]],
    steer: { at: [0.3915, 1.066, 0.335], r: 0.215, tilt: 0.49 },
    door: /Q5_Ext_Door_F_R\//,
    drop: /Q5_Ext_Body64_Texture|Boot23_Texture|Door_F_R15_Icons/,
    logos: [
      { match: /Map_Chrome_S/, box: [-0.15, 0.15, 0.76, 0.865, 2.25, 2.34] },
      { match: /Body(23|42)_Map_PlasS/, box: [-0.03, 0.03, 0.765, 0.862, 2.2, 2.33] },
      { match: /Body42_Map_PlasS/, box: [-0.155, 0.155, 0.755, 0.895, 2.225, 2.33] },
      { match: /Map_Chrome_S|Map_PlasS/, box: [0.26, 0.365, 0.755, 0.78, 2.285, 2.31] },
      { match: /Map_Chrome_S/, box: [-0.11, 0.11, 0.975, 1.056, -2.26, -2.215] },
      { match: /Map_Chrome_S/, box: [-0.61, -0.485, 0.775, 0.825, -2.195, -2.155] },
      { match: /Map_Chrome_S|Map_PlasS/, box: [0.43, 0.61, 0.77, 0.815, -2.195, -2.15] },
      { match: /Dash_chrome/, box: [0.35, 0.435, 1.068, 1.1, 0.31, 0.34] },
    ],
    paints: [
      { match: /\|Texture$/, rect: [0.1, 0.058, 0.2, 0.082], fill: [0, 0, 0] }, { match: /\|Texture$/, rect: [0.335, 0.52, 0.425, 0.55], fill: [0, 0, 0] }, { match: /\|Texture$/, rect: [0.415, 0.44, 0.45, 0.46], fill: [0, 0, 0] },
      { match: /\|Disply$/, rect: [0.455, 0.56, 0.58, 0.59], fill: [0, 0, 0] }, { match: /\|Disply$/, rect: [0.565, 0.44, 0.615, 0.47], fill: [0, 0, 0] },
      { match: /\|Icons$/, rect: [0.44, 0.1, 0.66, 0.135], clear: true },
    ],
    // (the rings are pressed into the steering wheel's boss)
    covers: [{ on: "wheel", r: 0.031, dome: 0.003 }, { on: "steer", at: [0.0065, 0.018], size: [0.041, 0.024], like: /Dash_Plas_N/, lift: 0.001 }],
  },
  // the two-door Bronco: its materials carry each other's names: the paint a chassis's, the tyres the tailgate's, the tail lamps the bumper's;
  // the name across the grille, the marks on the bonnet, the doors and the tailgate
  "98b8590146a8447da52a1fefce064f0b": {
    paintMat: "BRChassis_XZSG1",
    roles: [[/\|BRTrunk_XSG1$/, "tyre"], [/\|BRChassis_XZSG1$/, "paint"], [/\|BRChassis_XZSG(3|5|7|9)$/, "auto"], [/Taillights_XTaillights.*BRBumperRear_XSG(5|7)$/, "lamp"]],
    // (the lamps' clear covers are white pictures with a see-through part: off, the lamps behind are whole without them)
    drop: /Grille_XGrille.*BRBumperFront_XSG5|(Grille|Hood|Trunk|Doors)_X\w+.*\|BRDoors_XSG1|Taillights_X.*BRBumperRear_XSG7|Headlights_X.*BRHeadlights_XSG1/,
    panels: [{ print: "dials", at: [0.385, 1.3375, 0.578], size: [0.13, 0.066], tilt: 0.1 }, { print: "map", at: [-0.001, 1.3, 0.46], size: [0.25, 0.142], tilt: 0.175 }],
    // (a whip aerial that would count as its height)
    logos: [{ match: /Mirrors_XMirrors.*BumperFront_XSG3/, box: [-0.7, -0.65, 1.38, 2.2, 0.79, 0.84] }],
    // (the grille's middle bar has the name's letters cut through it too: a plain bar across them)
    covers: [{ on: "wheel", r: 0.035, dome: 0.004 }, { on: "front", at: [0, 1.0395], size: [0.415, 0.026], w: [[-0.42, 2.13], [0, 2.149], [0.42, 2.13]], thick: 0.012, lift: 0, deep: 0.03, like: /Grille_XGrille.*BRBumperFront_XSG3/ }],
    // (its doors are whole loose shells without frames: the glass goes with the door, the mirror and the roof's seals stay, and
    // the outline is only what's inside it, not a line to put edges along)
    door: { outline: [[0.76, 0.55], [0.76, 1.38], [0.72, 1.4], [0.58, 1.81], [-0.47, 1.81], [-0.52, 1.38], [-0.52, 0.55]], not: /Roof_XRoof|Mirrors_XMirrors|Seats_XSeats/, edge: false, jamb: false,
      // (its card is one piece with the whole cabin)
      cut: [{ match: /Interior_XZInt.*BRBumperFront_XSG7$/, x: 0.69, line: [[0.605, 0.664], [0.585, 1.37], [-0.39, 1.37], [-0.372, 1.2], [-0.298, 0.664]] }] },
    phone: { room: 1.3e6 },
    strict: false,
  },
  // the Captiva: the gold bow ties on the wheels' caps and the steering wheel's boss, the maker's name in its buttons' picture;
  // its doors' pieces are named by the door, a few of them by the wrong one
  e951a6fb3c8640cf9090cb7974d080ad: {
    phone: { tiles: 2, little: /steer|wheel|door/ },
    drop: /Ext_wheel_RV8_goldshiny|int_Steering_wheel_goldshiny|int_Steering_wheel_chrome\.001|_inner_glassclear/,
    door: { match: /door_FL_|doorFL_(?!plasticdiffuse5?\.001)|doorFR_aluminiumbrushed2/i, out: [[-2, 0, -1, 3, -4, 4]] },
    // (the driver's screen shares its picture with the buttons, bright metal; the big one is plain black)
    roles: [[/int_dashboard_plasticdiffuse8/, "screen"]],
    panels: [{ print: "tall", at: [-0.0095, 1.112, 0.699], size: [0.17, 0.225], tilt: 0.5 }],
    // (the maker's shape is pressed into the steering wheel's boss)
    covers: [{ on: "steer", at: [0, -0.0155], size: [0.044, 0.016], like: /plasticdiffuse__airbag/, lift: 0.001 }],
    paints: [{ match: /\|icons$/, rect: [0.02, 0.02, 0.21, 0.06], clear: true }],
  },
  // the X5: the roundels on the bonnet, the tailgate, the wheels' caps and the steering wheel, the names on the tailgate,
  // the dashboard and the sills, the three-coloured tags: the tailgate's letters loose pieces, the rest drawn in its pictures
  b453ba441ff04f9290955d09c3d46b9f: {
    door: /SK_Door_FL|SM_SideMirror_L/,
    phone: { tiles: 2, little: /steer|wheel|door/ },
    logos: [
      { match: /SK_Trunk.*material_7$/, box: [0.5, 0.645, 0.885, 0.925, -2.33, -2.275] },
      { match: /SK_Trunk.*material_7$/, box: [-0.655, -0.47, 0.888, 0.912, -2.33, -2.275] },
    ],
    paints: [
      { match: /RIM_0\|material$/, rect: [0, 0.035, 1, 1], fill: [57, 57, 61] },
      { match: /\|DISK$/, rect: [0.48, 0.17, 1, 0.4] }, { match: /\|DISK$/, rect: [0.75, 0.45, 1, 1], fill: [10, 10, 12] },
      { match: /\|INT_MAT$/, rect: [0, 0.645, 0.355, 1] }, { match: /\|INT_MAT$/, rect: [0.34, 0.9, 0.55, 1] }, { match: /\|INT_MAT$/, rect: [0.02, 0.065, 0.215, 0.105] },
      { match: /\|INT_MAT$/, rect: [0, 0.17, 0.15, 0.225] }, { match: /\|INT_MAT$/, rect: [0.72, 0.78, 0.8, 0.93] },
      { match: /\|INT_A$/, rect: [0, 0.645, 0.355, 1], clear: true }, { match: /\|INT_A$/, rect: [0.33, 0.9, 0.55, 1], clear: true }, { match: /\|INT_A$/, rect: [0.02, 0.06, 0.22, 0.105], clear: true },
      { match: /\|INT_A$/, rect: [0, 0.17, 0.15, 0.225], clear: true }, { match: /\|INT_A$/, rect: [0.72, 0.77, 0.81, 0.93], clear: true },
    ],
    covers: [{ on: "rear", at: [0, 1.143], r: 0.047, lift: 0.0005, like: /CARPAINT/ }, { on: "top", at: [0, 2.37], r: [0.052, 0.062], slope: 0.12, lift: 0.0005, like: /CARPAINT/ }],
  },
  // the Avalon: its steering wheel is in pieces of four materials; the emblems front and rear, on the wheel's boss and the wheels' caps,
  // the names along the tail and on the front wings
  f69f35f15ea74b29ae8be8e56751fe58: {
    steer: { at: [0.363, 0.912, 0.485], r: 0.19, tilt: 0.34 },
    // (the door with its window's frame and glass: everything loose inside this line but the belt on the pillar behind it)
    door: { outline: [[1.09, 0.25], [1.09, 1.0], [0.75, 1.25], [0.3, 1.4], [-0.27, 1.4], [-0.27, 0.25]], x: 0.55, not: /D_230_roof|D_232_METAL/, out: [[0.57, 0.7, 0.3, 1.25, -0.26, -0.08]], edge: false, jamb: false },
    drop: /D_66_Chrome|D_50_Chrome|D_95_phong26|shuangqinweizi|zuomenzi/,
    // (the sill's steps under the shut door: kept, though only an open door shows them)
    repaint: [{ match: /D_387_CarPaint/, box: [0.7, 0.93, 0.24, 1.0, -0.45, 1.12], role: "paint", keep: true }],
    logos: [{ match: /D_75_Chrome/, box: [0.325, 0.4, 0.888, 0.937, 0.445, 0.48] }],
    covers: [{ on: "rear", at: [0, 0.97], r: [0.069, 0.05], like: /\|CarPaint$/ }, { on: "wheel", r: 0.035, dome: 0.004 }],
    // (its screen is plain black)
    panels: [{ print: "map", at: [-0.0135, 0.9705, 0.6805], size: [0.245, 0.137], tilt: 0.523, turn: 0.1 }],
  },
  // the IS F: its badges' material has its grille's mesh too (that stays); the rest of its marks are drawn in its pictures: on the
  // radio, the screen, the steering wheel's boss and foot, the wheels' caps and the brakes. A special saloon that keeps its blue
  "9da178e523944b37bf70e2594e430c6d": {
    recolour: false,
    roles: [[/FRONTBUMPER_mm_badges|mm_chassis$/, "auto"]],
    // (the boot's halves of the tail lamps, drawn in many reds: lit whole)
    repaint: [[0.34, 0.615, 0.872, 0.975], [0.34, 0.42, 0.815, 0.872]].flatMap(([a, b, c, d]) => [[a, b], [-b, -a]].map(x => ({ match: /BOOT_mm_lights/, box: [...x, c, d, -2.25, -1.9], role: "tail" }))),
    panels: [{ print: "map", at: [-0.0145, 0.829, 0.523], size: [0.166, 0.099], tilt: 0.463 }],
    // (the grille's mesh is mostly the dark behind it)
    farFlat: [[/FRONTBUMPER_mm_misc/, [34, 35, 37]]],
    logos: [
      { match: /FRONTBUMPER_mm_badges/, box: [0.36, 0.49, 0.34, 0.46, 2.2, 2.34] },
      { match: /FRONTBUMPER_mm_badges/, box: [-0.1, 0.1, 0.5, 0.64, 2.2, 2.3] },
    ],
    door: /LOD_A_(INT_)?DOOR_LEFT_mm|GLASS_LEFT_mm_windows|MIRROR(_GLASS)?_LEFT_mm/,
    paints: [
      { match: /\|Vehicle_Interior_mm_int$/, rect: [0.235, 0.36, 0.335, 0.39] }, { match: /\|Vehicle_Interior_mm_int$/, rect: [0.75, 0.52, 0.985, 0.99], fill: [0, 0, 0] },
      { match: /\|Vehicle_Interior_mm_sw$/, rect: [0, 0.9, 0.25, 1], fill: [53, 60, 86] }, { match: /\|Vehicle_Interior_mm_sw$/, rect: [0.86, 0.8, 1, 1] },
      { match: /\|Vehicle_Exterior_mm_wheel$/, rect: [0.462, 0.465, 0.538, 0.535], fill: [30, 30, 32] }, { match: /\|Vehicle_Exterior_mm_wheel$/, rect: [0.865, 0.86, 0.98, 0.96], fill: [30, 30, 32] },
      { match: /\|Vehicle_Exterior_mm_ext$/, rect: [0.185, 0.035, 0.285, 0.105] }, { match: /\|Vehicle_Exterior_mm_ext$/, rect: [0.305, 0.365, 0.375, 0.455] },
      { match: /\|Vehicle_Exterior_mm_ext$/, rect: [0.325, 0.42, 0.47, 0.525] }, { match: /\|Vehicle_Exterior_mm_ext$/, rect: [0.96, 0.49, 1, 0.71] },
      { match: /\|Vehicle_Exterior_mm_ext$/, rect: [0.955, 0.04, 1, 0.26] }, { match: /\|Vehicle_Exterior_mm_cab$/, rect: [0.37, 0.2, 0.48, 0.27], fill: [0, 0, 0] },
      { match: /\|Vehicle_Exterior_mm_cab$/, rect: [0.14, 0.8, 0.21, 0.86] }, { match: /\|Vehicle_Exterior_mm_cab$/, rect: [0.15, 0.955, 0.2, 0.985] },
    ],
  },
  // the K5 Blazer: all of it but its paint and wheels is one material, black where it isn't white: its cabin gets the browns such a one was
  // sold with. Its lamps are pictures on its trim's material; the bow tie in the grille stands in outline
  "419524234c7043679abbb9bf6eb0f869": {
    front: 1,
    recolour: false,
    roles: [[/\|Det_2$/, "lamp"]],
    door: { outline: [[0.67, 0.5], [0.715, 0.7], [0.745, 0.9], [0.755, 1.15], [0.745, 1.36], [0.71, 1.455], [0.59, 1.605], [0.495, 1.715], [0.39, 1.865], [-0.25, 1.865], [-0.285, 1.75], [-0.31, 1.45], [-0.312, 1.1], [-0.322, 0.75], [-0.335, 0.5]], 
      // (its card only as high as the window: the pillars' trim and the headliner's edge stay; and nothing of the seat, close beside it)
      cut: [{ match: /\|(Details|card73)$/, x: 0.78, line: [[0.67, 0.5], [0.715, 0.7], [0.745, 0.9], [0.755, 1.2], [0.64, 1.3], [0.47, 1.385], [-0.31, 1.385], [-0.312, 1.1], [-0.322, 0.75], [-0.335, 0.5]] }],
      jamb: { depth: 0.2, most: 0.25, over: [1.3, 0.02] } },
    logos: [{ match: /\|Details$/, box: [-0.13, 0.13, 0.95, 1.06, 2.21, 2.24] }],
    // (each over the one before, and only what faces the cabin: the cards and the sides, the carpet, the headliner, the dashboard, the seats,
    // the spare; then the steering wheel, the dials and the radio, the doors' cards)
    repaint: [
      [[-0.97, 0.97, 0.6, 1.9, -2.2, 0.86], [128, 100, 72]], [[-0.86, 0.86, 0.45, 0.87, -2.2, 1.05], [70, 54, 40]], [[-0.8, 0.8, 0.5, 1.1, 0.55, 1.2], [70, 54, 40]], [[-0.95, 0.95, 1.5, 1.9, -2.2, 0.75], [170, 158, 138]],
      [[-0.85, 0.85, 0.95, 1.46, 0.5, 0.83], [76, 56, 38]],
    ].map(([box, flat]) => ({ match: /\|Details$/, dark: 0.3, to: [0, 1.25, -0.4], box, role: "interior", flat })).concat([
      [[0.11, 0.77, 0.86, 1.66, -0.45, 0.2], [146, 108, 70]], [[-0.77, -0.11, 0.86, 1.66, -0.45, 0.2], [146, 108, 70]], [[-0.72, 0.72, 0.86, 1.5, -1.3, -0.9], [146, 108, 70]],
      [[-0.12, 0.12, 0.7, 1.04, -0.5, 0.6], [92, 70, 50]], [[0.6, 0.93, 0.45, 0.95, -2.2, -1.2], [44, 37, 31]], [[-0.93, -0.6, 0.45, 0.95, -2.2, -1.2], [44, 37, 31]],
      [[-0.69, -0.38, 0.95, 1.6, -2.02, -1.24], [22, 22, 23]], [[0.2, 0.67, 1.12, 1.56, 0.2, 0.446], [36, 28, 22]], [[0.37, 0.5, 1.17, 1.35, 0.38, 0.57], [36, 28, 22]],
    ].map(([box, flat]) => ({ match: /\|Details$/, dark: 0.3, box, role: "interior", flat })), [
      { match: /\|Details$/, dark: 0.3, to: [0, 1.4, -0.4], box: [-0.83, 0.77, 1.245, 1.43, 0.54, 0.66], role: "interior", print: "dash73" },
      ...[[0.7, 0.97], [-0.97, -0.7]].map(x => ({ match: /\|Details$/, dark: 0.3, to: [0, 1.2, 0.1], across: "z", box: [...x, 0.75, 1.4, -0.3, 0.62], role: "interior", print: "card73" })),
      // (the tailgate's strip, black on one half and bright on the other)
      { match: /\|Details$/, box: [-0.01, 0.87, 0.9, 0.922, -2.25, -2.2], role: "chrome", flat: [219, 219, 219] },
    ]),
    strict: false,
  },
  // the Continental: the winged letter on the steering wheel, the gear knob, the dials, the clock (and its maker's name) and the wheels'
  // caps, the name on the brakes: all drawn in its pictures. Its door's parts are named so
  "6abdf1c602ad4f9d8dc64dc84d2cc702": {
    recolour: false,
    roles: [[/mm_chassis1$/, "auto"]],
    door: /LOD_A_(INT_)?DOOR_LEFT_mm|GLASS_LEFT_mm_windows|MIRROR(_GLASS)?_LEFT_mm/,
    paints: [
      { match: /mm_wheel_\d+$/, rect: [0.455, 0.455, 0.545, 0.545] }, { match: /mm_wheel_\d+$/, rect: [0, 0.83, 0.17, 1], fill: [10, 10, 10] }, { match: /mm_wheel_\d+$/, rect: [0.77, 0.92, 0.86, 1], fill: [10, 10, 10] },
      { match: /mm_ext1$/, rect: [0, 0.565, 0.078, 0.735], fill: [20, 20, 20] }, { match: /mm_ext1$/, rect: [0.435, 0.255, 0.48, 0.335] },
      { match: /mm_misc1$/, rect: [0.745, 0.4, 0.885, 0.445] }, { match: /mm_misc1$/, rect: [0.35, 0.66, 0.44, 0.71] }, { match: /mm_misc1$/, rect: [0.38, 0.71, 0.42, 0.98] }, { match: /mm_misc1$/, rect: [0.16, 0.725, 0.25, 0.76] }, { match: /mm_misc1$/, rect: [0.545, 0.725, 0.64, 0.76] },
      { match: /mm_int1$/, rect: [0.51, 0.565, 0.572, 0.625], fill: [14, 14, 14] }, { match: /mm_int1$/, rect: [0.387, 0.448, 0.45, 0.472], fill: [14, 14, 14] }, { match: /mm_int1$/, rect: [0.372, 0.512, 0.46, 0.543], fill: [14, 14, 14] },
      { match: /mm_int1$/, rect: [0.375, 0.925, 0.43, 0.975] }, { match: /mm_int1$/, rect: [0.78, 0.925, 0.835, 0.975] },
      { match: /mm_sw1$/, rect: [0.365, 0.445, 0.635, 0.55], smooth: true },
      { match: /mm_cab1$/, rect: [0.54, 0.61, 0.6, 0.67] }, { match: /mm_cab1$/, rect: [0.36, 0.7, 0.43, 0.745] }, { match: /mm_cab1$/, rect: [0.03, 0.535, 0.13, 0.565] },
    ],
    // (scraps of its sheet of pictures on the strips behind the front wheels; and its roof's lining, as red as its seats: black)
    repaint: [
      ...[[0.9, 0.95], [-0.95, -0.9]].map(x => ({ match: /mm_misc1$/, box: [...x, 0.32, 0.355, 0.85, 1.04], role: "trim", flat: [22, 22, 23] })),
      { match: /Interior_mm_(int1|mat\d+)$|mm_cab1$|leather_B$/, to: [0, 0.95, -0.4], box: [-0.75, 0.75, 1.16, 1.5, -1.7, 0.62], role: "interior", flat: [58, 56, 55] },
    ],
  },
};

/** the hand-written configs (and the overrides of the automatic one: logos, front, drop, category …), by the model's uid */
export const HAND = { ...Object.fromEntries(CARS.map(c => [c.uid, c])), ...TWEAKS };

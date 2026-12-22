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
 * over: { match, rect: [left, top, right, bottom] as shares, fill, clear, art }), `steer` (`at` its middle, `r`, `tilt`, and `match` to cut it off its column).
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
    steer: { at: [0.378, 0.8755, 0.384], r: 0.21, tilt: 0.6015 },
    paints: [{ match: /phong5SG1/, rect: [0.01, 0.325, 0.2, 0.36], fill: [22, 22, 24] }, { match: /phong5SG1/, rect: [0.33, 0.765, 0.53, 0.815], fill: [22, 22, 24] }, { match: /Wheel1A/, rect: [0, 0, 0.37, 0.125], fill: [26, 26, 28] }],
    door: { outline: [[0.916, 0.21], [0.943, 0.381], [0.965, 0.588], [0.967, 0.696], [0.953, 0.804], [0.926, 0.903], [0.89, 0.955], [0.72, 1.068], [0.54, 1.18], [0.36, 1.272], [0.199, 1.317], [0, 1.337], [-0.325, 1.348], [-0.253, 0.975], [-0.217, 0.894], [-0.203, 0.696], [-0.205, 0.498], [-0.214, 0.336], [-0.224, 0.21]] },
    // (the emblem on the steering wheel's boss)
    logos: [{ match: /phong5SG1/, box: [0.3, 0.46, 0.82, 0.93, 0.32, 0.375] }],
    // (the plate's black panel, with a window in it the paint shows through)
    covers: [{ on: "wheel", r: 0.032, dome: 0.002 }, { on: "rear", at: [0, 0.5355], size: [0.149, 0.07], step: 0.01, lift: 0.004, like: /PlasticRoughBlack/ }],
  },
  "53c739ff5512413e8d6c373c65b95047": {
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
    paints: [{ match: /phong3SG1/, rect: [0.64, 0.5, 0.72, 0.63], fill: [58, 60, 62] }, { match: /phong3SG1/, rect: [0.112, 0.82, 0.168, 0.848] }, { match: /phong3SG1/, rect: [0.282, 0.746, 0.408, 0.772] }],
    // (one piece with its column, and over half a metre across: a third too big)
    steer: { match: /phong3SG1/, at: [0.4725, 1.211, 0.7715], r: 0.3, tilt: 0.385, depth: [-0.06, 0.1], scale: 0.74 },
    door: { outline: [[1.247, 0.362], [1.267, 0.651], [1.276, 0.946], [1.276, 1.218], [1.258, 1.29], [1.228, 1.326], [1.054, 1.451], [0.918, 1.565], [0.737, 1.69], [0.6, 1.758], [0.465, 1.783], [-0.061, 1.812], [-0.067, 1.286], [-0.067, 0.362]], cut: [{ match: /phong3SG1/, x: 0.72 }] },
    // (its badges: all one material)
    // (and the black round the windscreen: called a mirror, and bright as one in the traffic)
    roles: [[/phong9SG1/, null], [/GlassOpaque_Mirror[^|]*phong2SG1/, "black"]],
    covers: [{ on: "rear", at: [0, 0.988], r: [0.136, 0.062], like: /phong4SG1/ }, { on: "wheel", r: 0.042, dome: 0.003 }, { on: "steer", size: [0.04, 0.03] }],
  },
  // the NX: the emblem in the grille, on the wheels and the steering wheel, the names across the
  // tailgate, the name on the screen, its show plates, the tyre maker's names
  "6ec3585436b8434a89e0023d30b877d1": {
    drop: /Trunk_Chrome_Shiny/,
    // (its light grey metal, by its name taken for a lamp)
    roles: [[/\|MetalLight$/, "auto"]],
    logos: [
      { match: /./, box: [-0.09, 0.09, 0.675, 0.81, 2.272, 2.335] },
      { match: /./, box: [-0.28, 0.28, 0.465, 0.605, 2.275, 2.315] },
      { match: /./, box: [-0.28, 0.28, 0.75, 0.89, -2.265, -2.185] },
    ],
    // (the last: a dark sheet close behind the grille: the orange seats showed through its slits)
    covers: [
      { on: "wheel", r: 0.03, dome: 0.003 }, { on: "steer", size: [0.05, 0.035], dome: 0.002 },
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
      { match: /\|tire$/, rect: [0.32, 0.3, 0.71, 0.385], fill: [20, 20, 20] }, { match: /\|tire$/, rect: [0.33, 0.815, 0.71, 0.895], fill: [20, 20, 20] }, { match: /\|tire$/, rect: [0.215, 0.47, 0.275, 0.71], fill: [20, 20, 20] },
    ],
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
    covers: [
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
      // (the tuner's name on the seats' backs)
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
  },
  // the C 63 S: the star in the grille, on the boot, the wheels and the steering wheel, the badge on
  // the bonnet, the names on the boot, the tuner's on the rims and the brakes, the tyre maker's
  "07f1e84892384aa08891b1f4cf266dd0": {
    recolour: false,
    paintMat: "c63MAT_AMG_C63_Base_004",
    door: { match: /ANC_Door_L_/ },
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
  },
};

/** the hand-written configs (and the overrides of the automatic one: logos, front, drop, category …), by the model's uid */
export const HAND = { ...Object.fromEntries(CARS.map(c => [c.uid, c])), ...TWEAKS };

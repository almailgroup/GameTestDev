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
    door: /SK_Door_FL/,
    steer: { match: /Body_Bones_101_001_MI_Exhaust_02[1-5]/, at: [0.435, 1.24, 0.5], r: 0.24 },
    eyes: [[0.42, 1.62, -0.05], [-0.42, 1.62, -0.05], [0.4, 1.6, -1.0]],
  },
  {
    name: "qx80", uid: "ed9cdb2c7fc04459bd51e316b7928fb5", title: "2021 Infiniti QX80", author: "Ddiaz Design", user: "ddiaz-design",
    label: "luxury full-size SUV (QX80 style)",
    length: 5.34,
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
    wheels: /LZ_4/,
    door: /DOORLQ_(001|007|011|012|014)_|DOORLQ_DOORLQ_|DOORBA_1_002_|HSJ_CQ_1_|_67610_6AD90_47_/,
    steer: { match: /IMP_003_/, at: [0.441, 1.163, 0.44], r: 0.21, tilt: 0.42, depth: [-0.045, 0.1] },
    eyes: [[0.44, 1.47, -0.25], [-0.44, 1.47, -0.25], [0.42, 1.45, -1.1]],
  },
];

/**
 * The automatic build's overrides for some of the added models (what the automatic one can't tell:
 * a badge that's a loose piece among others of its material), by the model's uid.
 */
const TWEAKS = {
  // the G-class: the star in the grille and the little one on the bonnet's nose
  f583b5bfc17346c08573dc4f1edebefe: {
    logos: [
      { match: /./, box: [-0.17, 0.17, 0.7, 1.02, 2.15, 2.45] },
      { match: /./, box: [-0.06, 0.06, 1.05, 1.22, 1.95, 2.25] },
    ],
  },
  // the Land Cruiser 250: the maker's name across the grille, and the badges and lettering on the tailgate
  b53e78d5e3474474a788e7ef4deccda0: {
    drop: /53101_60N60_04_shell/,
    logos: [{ match: /\|(metal|chrome)$/, box: [-0.45, 0.7, 1.1, 1.25, -2.47, -2.33] }],
  },
  // the Raptor R: the maker's name in the grille and across the tailgate (its own material)
  "91aedf1119724f3396dcfe87686545c1": { drop: /Grille_F/ },
  // the RAV4: the badges front and back, and the maker's name lit on the dashboard's screen
  ed155ad0cb7d447085a519eaff9aa2df: {
    logos: [
      { match: /./, box: [-0.1, 0.1, 0.79, 0.95, 2.25, 2.33] },
      { match: /./, box: [-0.07, 0.07, 1.06, 1.16, -2.28, -2.22] },
      { match: /./, box: [-0.14, 0.12, 1.09, 1.24, 0.59, 0.64] },
    ],
  },
  // the Escalade: the crests front and back, and a trim on each back pillar printed from the wrong
  // part of its picture (white)
  "54a2bdd83bb048fb8ef5b539c1b82346": {
    logos: [
      { match: /./, box: [-0.16, 0.14, 0.99, 1.14, 2.63, 2.71] },
      { match: /./, box: [-0.16, 0.13, 1.27, 1.41, -2.61, -2.53] },
      { match: /combined_texture_maps_004/, box: [0.65, 1.0, 1.38, 1.92, -1.55, -0.9] },
      { match: /combined_texture_maps_004/, box: [-1.0, -0.65, 1.38, 1.92, -1.55, -0.9] },
    ],
  },
  // the Silverado: the bow ties on the grille and the tailgate
  "652324cc8a974d3a9869ce2b0f3beaaa": {
    logos: [
      { match: /./, box: [-0.18, 0.18, 0.98, 1.11, 2.86, 2.94] },
      { match: /./, box: [-0.14, 0.14, 1.26, 1.36, -2.92, -2.83] },
    ],
  },
  // the 2009 F-150: the ovals on the grille and the tailgate
  "04bf160284ff4eb89f937954d6a859fd": {
    logos: [
      { match: /./, box: [-0.12, 0.12, 0.88, 0.98, 2.84, 2.9] },
      { match: /./, box: [-0.14, 0.14, 0.92, 1.06, -2.89, -2.81] },
    ],
  },
};

/** the hand-written configs (and the overrides of the automatic one: logos, front, drop, category …), by the model's uid */
export const HAND = { ...Object.fromEntries(CARS.map(c => [c.uid, c])), ...TWEAKS };

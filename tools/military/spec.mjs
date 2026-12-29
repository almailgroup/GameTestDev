/**
 * What the converter (tools/build-military.mjs) has to know about each aircraft's model, in the game's frame for a plane: metres, nose +z,
 * left wing +x, the ground under the main wheels at 0. Measured from straight-down and side views of the models against a metre grid.
 *
 * `cuts`: what's cut free of the body to move: where it is (a corner of space: every `[axis, sign, value]` or slanted `{ a, b }` line it lies
 * behind), its hinge (from `a` to `b`), and what it does. Left side only; the right is its mirror. `gear`: each leg, which of the lowered
 * gear's pieces are its own (nose: further forward than `split`), the pin it swings about and how far it folds, degrees.
 */
const jet = (scale, y, z) => ({ from: "x", scale, y, z });
export const SPEC = {
  f16: {
    src: "da6d", canopy: [4.6, 6.2], frame: jet(0.1, 1.887, -0.79),
    cuts: [
      { name: "tail", box: { x: [1.07, 3.2], y: [0.6, 2.1], z: [-6, -2.85] }, whole: true, a: [1.07, 1.86, -4.25], b: [2.8, 1.5, -4.25] },
      { name: "flap", box: { x: [1.16, 3.35], y: [1.2, 2.4], z: [-2.2, 0] }, a: [1.16, 1.88, -1.08], b: [3.35, 1.88, -1.08] },
      { name: "rudder", mid: true, box: { x: [-0.3, 0.3], y: [3.03, 4.86] }, a: [0, 3.03, -4.22], b: [0, 4.86, -5.13] },
    ],
    gear: { split: 2.2, floor: 0.95, nose: { pin: [0, 1.15, 3.55], fold: -88 }, main: { pin: [0.55, 1.2, 0.35], fold: 88 } },
  },
  f18: {
    src: "46eb", canopy: [3, 6.5], frame: jet(0.1, 2.426, -0.62),
    cuts: [
      { name: "tail", box: { x: [1.1, 3.8], y: [1.8, 2.75], z: [-7.4, -3.4] }, whole: true, a: [1.1, 2.42, -5.05], b: [3.4, 2.3, -5.05] },
      { name: "flap", box: { x: [1.85, 4.36], y: [2.0, 3.0], z: [-2.9, 0] }, a: [1.85, 2.55, -1.42], b: [4.36, 2.5, -1.36] },
      { name: "aileron", box: { x: [4.38, 6.3], y: [2.0, 3.0], z: [-2.9, 0] }, a: [4.38, 2.5, -1.36], b: [6.3, 2.45, -1.52] },
      { name: "rudder", box: { x: [0.9, 2.2], y: [3.25, 5.0] }, a: [1.12, 3.25, -3.72], b: [1.72, 5.0, -4.12] },
    ],
    gear: { split: 3, floor: 1.1, nose: { pin: [0, 1.95, 5.72], fold: 95 }, main: { pin: [0.85, 1.75, 0.25], fold: -88 } },
  },
  f15: {
    src: "7bb7", canopy: [3, 7.5], frame: jet(0.1, 2.411, -2.32),
    cuts: [
      { name: "tail", box: { x: [1.99, 4.6], y: [1.9, 2.75], z: [-7.8, -4.2] }, whole: true, a: [1.99, 2.35, -5.75], b: [4.2, 2.35, -5.75] },
      { name: "flap", box: { x: [2.02, 3.86], y: [2.0, 3.0], z: [-3.3, 0] }, a: [2.02, 2.52, -2.42], b: [3.86, 2.48, -2.42] },
      { name: "aileron", box: { x: [3.9, 5.55], y: [2.0, 3.0], z: [-3.8, 0] }, a: [3.9, 2.48, -2.42], b: [5.55, 2.42, -2.76] },
      { name: "rudder", box: { x: [1.4, 2.05], y: [3.05, 5.1] }, a: [1.72, 3.05, -5.35], b: [1.75, 5.1, -5.72] },
    ],
    gear: { split: 3, floor: 1.2, nose: { pin: [0, 1.75, 5.55], fold: 92 }, main: { pin: [1.1, 1.7, 0.15], fold: 88 } },
  },
  a10: {
    src: "4f22", canopy: [3, 5.6], frame: jet(0.1, 2.196, -0.5),
    cuts: [
      { name: "tail", box: { x: [0.36, 2.77], y: [2.2, 2.9] }, a: [0.36, 2.56, -6.9], b: [2.77, 2.56, -6.9] },
      { name: "flap", box: { x: [0.72, 5.0], y: [1.9, 3.2], z: [-2.2, 0] }, a: [0.72, 2.3, -0.86], b: [5.0, 2.45, -0.8] },
      { name: "aileron", box: { x: [5.08, 8.3], y: [2.0, 3.4], z: [-2.2, 0] }, a: [5.08, 2.5, -0.5], b: [8.3, 2.9, -0.42] },
      { name: "rudder", box: { x: [2.72, 3.1], y: [2.0, 5] }, a: [2.9, 2.0, -6.79], b: [2.9, 4.9, -6.79] },
    ],
    gear: { split: 3, floor: 1.4, nose: { pin: [0.3, 2.0, 5.4], fold: 92 }, main: { pin: [2.55, 1.95, 0], fold: 80 } },
  },
  // (the two big ones: their textures laid in one sheet, their landing gear built here: neither model has any that's down)
  b52: {
    src: "4777", off: -4.5, frame: { from: "-z", scale: 1, y: 4, z: 0 }, sheet: true, dull: true,
    cuts: [
      { name: "tail", box: { x: [0.9, 7.7], y: [1, 6.2], z: [-23, -14] }, a: [0.9, 4.6, -17.75], b: [7.7, 4.6, -18.0] },
      { name: "rudder", mid: true, box: { x: [-1.4, 1.4], y: [5.6, 12.1] }, a: [0, 5.6, -17.1], b: [0, 12.1, -18.35] },
      { name: "flap", box: { x: [2.4, 12.5], y: [3.4, 5.8], z: [-6, 8] }, a: [2.4, 4.6, 6.1], b: [12.5, 4.7, 1.2] },
    ],
  },
  e767: {
    src: "8479", frame: { from: "-z", scale: 3.418, y: 4.55, z: 0 }, sheet: true,
    cuts: [
      { name: "tail", box: { x: [1.2, 9.4], y: [4, 7.5], z: [-26, -17] }, a: [1.2, 5.5, -20.3], b: [9.4, 6.2, -22.35] },
      { name: "rudder", mid: true, box: { x: [-0.5, 0.5], y: [7.7, 15.2] }, a: [0, 7.7, -20.2], b: [0, 15.2, -22.85] },
      { name: "aileron", box: { x: [16.2, 21], y: [3, 7], z: [-12, 0] }, a: [16.2, 5, -4.75], b: [21, 5.5, -6.75] },
      { name: "flap", box: { x: [2.8, 15.8], y: [2.4, 6], z: [-7, 2.5] }, a: [2.8, 4, 0.55], b: [15.8, 5, -4.55] },
    ],
  },
};

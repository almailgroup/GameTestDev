import * as THREE from "three";

/**
 * A lamp that doesn't reach a spot costs next to nothing there. The world always has the same number
 * of lamps (the street's few, a headlamp's beams: another count would mean every material compiled
 * again), out by day and mostly out of reach by night; three.js works out what each does to every
 * pixel all the same. Its own light code, then, with that left out where a lamp's light is nothing.
 *
 * (Replaced before anything compiles, as the haze is: fog3d.ts.)
 */
const LIT = "RE_Direct( directLight, geometryPosition,";
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replaceAll(LIT, `if ( directLight.visible ) ${LIT}`);

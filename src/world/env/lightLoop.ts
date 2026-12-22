import * as THREE from "three";

/**
 * Every light worked out only where it shines.
 *
 * three.js works out every light in the scene on every pixel of everything, whether it reaches it or
 * not. The world always has its street lamps' real lights and its headlight beams in the scene (taking one
 * out would mean building every material again), so by day nine lights that are switched off
 * were still most of the arithmetic of each pixel, and at night so was every lamp out of reach.
 * Here a light that's off, or doesn't reach the pixel, is stepped over, and so is the sun (with the five
 * reads of its shadow) on a face turned away from it. The picture's the same: each of those added nothing.
 *
 * It's three.js's own light loop, with those tests written in before anything compiles.
 */

/** one light's turn of the loop, as three.js has it, only if `on`; its shadow and its light only if `reached` */
function guard(src: string, from: string, to: string, on: string, reached: string): string {
  const a = src.indexOf(from), b = src.indexOf("#pragma unroll_loop_end", a);
  if (a < 0 || b < 0) return src;
  const loop = src.slice(a, b), body = loop.lastIndexOf("}"), info = loop.indexOf(to), after = loop.indexOf(";", info) + 1;
  if (info < 0 || body < after) return src;
  const start = loop.indexOf(";") + 1;
  return `${src.slice(0, a)}${loop.slice(0, start)}
		if ( ${on} ) {${loop.slice(start, after)}
		if ( ${reached} ) {${loop.slice(after, body).trimEnd()}
		} }
	}
	${src.slice(b)}`;
}

/** three.js's light loop (its `lights_fragment_begin`) with the lights that add nothing stepped over */
export function skipDarkLights(src: string): string {
  let s = src;
  s = guard(s, "pointLight = pointLights[ i ];", "getPointLightInfo(", "pointLight.color != vec3( 0.0 )", "directLight.visible");
  s = guard(s, "spotLight = spotLights[ i ];", "getSpotLightInfo(", "spotLight.color != vec3( 0.0 )", "directLight.visible");
  // (a clear coat has a normal of its own: lit wherever that or the surface's faces)
  s = guard(s, "directionalLight = directionalLights[ i ];", "getDirectionalLightInfo(", "directionalLight.color != vec3( 0.0 )",
    "max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0");
  return s;
}

THREE.ShaderChunk.lights_fragment_begin = skipDarkLights(THREE.ShaderChunk.lights_fragment_begin);

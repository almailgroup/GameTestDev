/**
 * Where the skyline's towers (and the landmarks city.json doesn't carry) really stand: latitude and
 * longitude, from OpenStreetMap (building outlines' middles, ODbL) and Wikipedia, put on the city's
 * ground the way tools/kuwait/build_city.py puts the rest (4 times smaller than real). See
 * docs/landmarks.md for each building's numbers and sources.
 */
export const SKYLINE_LATLON: Record<string, [number, number]> = {
  nbk: [29.37789, 47.99187],
  arraya: [29.37637, 47.99031],
  assima: [29.37334, 47.98658],
  kipco: [29.37586, 47.98693],
  crystal: [29.37688, 47.97782],
  // (the Central Bank's new tower, on Abu Obaida bin Al-Jarrah Street, by the Investment Authority)
  cbk: [29.38035, 47.97820],
  kia: [29.38209, 47.97951],
  tijaria: [29.37014, 47.99236],
  alshaya: [29.36214, 47.98060],
  awadi: [29.38178, 47.98712],
  // (both on Fahad Al-Salem Street: Al Jon by Baitak Tower, Panasonic by the Four Points hotel)
  jon: [29.37070, 47.97390],
  panasonic: [29.36230, 47.96440],
  sharq: [29.38914, 47.98051],
};

// the same as build_city.py: its origin, the degrees-to-metres of the map, the city's area, its scale
const LAT0 = 29.36, LON0 = 47.985, KX = 97078.75140714366, KY = 110600.0, RX0 = -2400, RY0 = -4100, SCALE = 4;

/** a real (lat, lon) on the city's ground, whose north-west corner (rect[0], rect[1]) is the area's */
export function cityXZ(lat: number, lon: number, rect: [number, number, number, number]): [number, number] {
  return [rect[0] + ((lon - LON0) * KX - RX0) / SCALE, rect[1] + ((LAT0 - lat) * KY - RY0) / SCALE];
}

/** every mark above, on the city's ground */
export function skylineMarks(rect: [number, number, number, number]): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const [name, [lat, lon]] of Object.entries(SKYLINE_LATLON)) out[name] = cityXZ(lat, lon, rect);
  return out;
}

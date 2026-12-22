# Parks, cultural hubs, stadiums, Green Island, Failaka and the ferry

Where Kuwait's best-known hangouts are on the map, how each is built, and what they're modelled on.
Kuwait City is drawn 4 times smaller than life, the country 40 times smaller and laid 10 times
larger round the city (see WORLD.md and KUWAIT_MAP.md); a real position (lat, lon) in the old town
maps to the game as `x = 14375 + ((lon − 47.985) · 97078.75 + 2400) / 4`,
`z = −550 + ((29.36 − lat) · 110600 + 4100) / 4` (the same transform as tools/kuwait/build_city.py).

Code: the builders are in `src/world/kit/lib/places.ts`; where they go in the city in
`src/world/kuwait/metro/places.ts` (called from `Metro`); Failaka in `src/world/kuwait/Failaka.ts`;
the ferry in `src/playground/world/ferry.ts`. Tests: `tests/places.test.ts`.

Every place records its benches, café terraces, lawns, picnic spots, queues and strolls as
`Hangout`s (`metro.hangouts`, `failaka.life.hangouts`: kind `sit`, `chat`, `wait`, `queue`,
`browse` or `stroll`, with a radius and a head count), the same notion the city's crowd
(`CityLife`) already uses for its co-ops and cafés, so people can be put there.

## Al Shaheed Park

- **Where:** in the old town, on the green strip between Soor Street and the First Ring Road under
  the old city wall's line, x 15126…15230, z 80…305 (real: 29.370 N, 47.994 E; its curve along
  the line of the wall, here 230 m long). Its outline (`SHAHEED`, 46 stations of [z, west, east]) is the
  strip the real streets leave (city.json), 4.5 m clear of every carriageway; the old town's
  buildings keep out of it (`inShaheedPark`).
- **What:** from the north end: the gateway portal framing Al Hamra Tower to the south-west (the
  arrival spot looks through it), the Remembrance Museum (a low grassed mound with a glass slot),
  the reflecting lake with its fountains, the botanic garden (beds of desert plants on terraces,
  the glasshouse), the Habitat Museum, contemporary sculptures on plinths, a second lake and the
  Park Café's terrace, picnic lawns, benches along the paths, the red jogging track and the winding
  walking path the length of it, palms, lamps, and the open amphitheatre at the south end.
- **References:** [Al Shaheed Park (Wikipedia)](https://en.wikipedia.org/wiki/Al_Shaheed_Park):
  Kuwait's largest urban park, 78.5 acres (about 320,000 m²), opened 2015 (phase II 2017), the Remembrance and
  Habitat museums, botanic garden, lakes, the jogging track, the amphitheatre.

## Green Island

- **Where:** the round artificial island off the Arabian Gulf Street that the coastline already
  has, centre (16012, 332), about 55 m across here (real 29.3646 N, 48.0302 E); the bridge
  (26 m, an arched footbridge) runs down the neck of land from the mainland, at (15940, 358),
  yaw −1.22.
- **What:** a lawn and paving platform round the island following its shore (ray-marched from the
  coast data), a seawall with a parapet all round (a gap at the bridge), three shaded pergola walks,
  lamps and benches, the amphitheatre facing the open sea, the 35 m watchtower by the bridge (a
  slim shaft, the viewing deck, the tank, a red light), palms, the Island Café's terrace, a play
  area and picnic spots.
- **References:** [Green Island (Wikipedia)](https://en.wikipedia.org/wiki/Green_Island_(Kuwait)):
  opened 1988, 785,000 m², the 35 m tower, the 400–700 seat amphitheatre; designed by Sasaki
  Associates.

## The Scientific Center (Ras Salmiya)

- **Where:** on the Salmiya waterfront at Ras Al Ardh, on the Gulf Road's sea side: centre
  (16497, 946), 104 × 46 m, its front facing the road (yaw −0.79), the boardwalk out over the water
  behind it.
- **What:** the aquarium's long hall under a barrel roof with its band of blue glass, the white
  sail rising from the seaward corner (30 m), swooping fabric canopies over the doors, the IMAX
  theatre's drum, Discovery Place, the timber boardwalk along the sea with lamps, benches and a
  stroll, and two old dhows moored at it (the real centre keeps a dhow harbour).
- **References:** [The Scientific Center of Kuwait (Wikipedia)](https://en.wikipedia.org/wiki/Scientific_Center_of_Kuwait);
  [Cambridge Seven Associates](https://www.cambridgeseven.com/) (architects; aquarium, Discovery
  Place, IMAX, opened 2000; the 1,900 m² dhow harbour); PCI's article on its precast concrete.

## The ferry terminal and Failaka ferry

- **Where:** the terminal beside the Scientific Center, 22 × 18 m, its pier from the
  terminal's back straight out to sea, 70 m, deck 2.4 m above the water (root (16556, 991.5),
  heading (0.707, −0.707)). On Failaka the pier leaves the shore at Az-Zour, (22200, −1560), due
  south, 120 m.
- **How it works:** see "The ferry" below.
- **References:** the real Failaka ferries (KPTC, Ikarus Marine) run from Ras Salmiya / Marina
  Crescent to Failaka, about an hour; [Failaka Island (Wikipedia)](https://en.wikipedia.org/wiki/Failaka_Island).

## Sheikh Abdullah Al Salem Cultural Centre

- **Where:** in Salmiya inland of the Gulf Road, opposite the coast: centre (16456, 1074),
  150 × 88 m, turned to the road.
- **What:** four angular faceted museum halls in white and grey with glazed wings (Space, Science
  & Technology, Natural History, Arabic Islamic Science), each with its name on it, joined by a long
  shaded canopy spine with a reflecting pool down it; a rocket outside the Space hall, the
  planetarium's dome, an astrolabe sculpture outside the Islamic Science hall, the centre's sign.
- **References:** [Sheikh Abdullah Al Salem Cultural Centre (Wikipedia)](https://en.wikipedia.org/wiki/Sheikh_Abdullah_Al-Salem_Cultural_Centre):
  13 ha, opened 2018, designed by SSH; museums of Natural History, Science & Technology, Space,
  Arabic Islamic Science and Fine Arts, the glazed wings along a shaded spine.

## Stadiums

- **Jaber Al-Ahmad International Stadium:** past the Seventh Ring to the south-west, towards Ardiya
  (real 29.2714 N, 47.9186 E): centre (13598, 1404), its plot 200 × 166 m (yaw 0.87); the bowl
  184 × 150 m (a superellipse, 44 segments, 24 m of stands rising to 26 m) under a ring of roof
  canopy with floodlights along its front edge, an athletics track round the pitch, gates at the
  ends, the name over them.
  [Wikipedia](https://en.wikipedia.org/wiki/Jaber_Al-Ahmad_International_Stadium): 60,000 seats,
  opened 2015.
- **Al-Sadaqua Walsalam Stadium:** Kazma's ground, in Adailiya: the first of the district's home
  blocks big enough is given to it, a 150 × 118 m open bowl, 17 m high, orange and yellow seats,
  four corner floodlight masts, a car park round it (see Wikipedia's Al-Sadaqua Walsalam Stadium).
- **Floodlights at night:** the pitches glow (the Kit's night glow) and every floodlight head
  (26 of them) is drawn as a big white glow with a pool of light under it by a second `NightLights`
  (white, 4 times the glow size, no real lights: two draws, cheap on phones), seen from across the
  city (4.2 km; 2.4 km on phones).

## Failaka Island

- **Where:** the island is already on the country's map, about 3 × 1.5 km here, 5.5 km of sea off
  Salmiya (20 km in life). Everything is at Az-Zour, its old town on the south-west shore facing
  the mainland. The ground under the village and the sites is levelled (`levelFailaka`, map pads).
- **What:**
  - the ferry pier and its terminal;
  - **Failaka Heritage Village** at (22330, −1600): a square of packed earth with its mosque (mud
    walls, a small minaret), a diwaniya's palm-frond shade, a well, palms; rows of mud-brick
    courtyard houses (thick plain walls, rooms under flat roofs on palm-trunk beams with their
    ends showing, parapets, carved doors, shutters) along the lanes off it; old lanterns on posts;
    the village's sign;
  - the **Hellenistic temple of Ikaros** (columns, some fallen, on its platform) inside the low
    ruined walls of its fort, at (22740, −1615);
  - the **Bronze Age (Dilmun) footings** to the west, (22030, −1630): low stone wall lines;
  - **houses left broken since 1990**, roofless, along the road inland;
  - **the beaches** east along the shore (x 22820…23380): umbrellas and chairs at the water's
    edge, a few fishing boats pulled up.
- **Spots:** "Failaka ferry pier", "Failaka Heritage Village", "Ikaros temple ruins (Failaka)",
  "Failaka beach" (teleport and the map screen's list).
- **References:** [Failaka Island (Wikipedia)](https://en.wikipedia.org/wiki/Failaka_Island):
  14 × 6.5 km, about 20 km offshore; Ikaros, the Hellenistic fortress and temples; the Dilmun
  sites; Al-Zour; the heritage village; the ferry from Ras Salmiya. Visitors' guides (e.g.
  kuwaitexpat.com's Failaka guide) for the ferry and the village.

## The ferry

Two boats (34 m, white with a blue band, a glazed saloon below, an open upper deck with benches and
the bridge), one waiting at each pier, stern to the pier's end, bows out to sea.

- **Boarding:** walk to the end of either pier: "Press E to board the ferry to …" (Y on a
  controller, the Get in button on a touch screen). Chosen approach: **a seated-style ride**, not a
  walk on a moving deck. The player's body is handed to the boat the way the drive code hands it to
  a car (the ragdoll's physics put away), stood on the open deck at the stern, idling and carried
  with the boat; the camera follows and looks round as usual. This needs no moving physics
  platform (the character controller never has to stand on something moving), so nothing can
  slip, fall through or be left behind.
- **The crossing:** it pulls straight out, sweeps across on a smooth curve (each boat keeps to its
  own side of the way, so the two pass well apart), slows off the far pier, swings round in 14 s
  and backs in to the berth: about 5.5 minutes (6.3 km at up to 24 m/s). E again runs it 8 times
  faster (both boats), E once more back to its own pace.
- **Arriving:** set down on the pier a few metres in from its end, facing the shore, with the
  body back. When you board one boat, the one at the other end leaves at the same time, so there's
  always one waiting at each end. Teleporting, the map screen or hover mode take you off.
- **Logic:** `Voyage` (pure arithmetic: the curve, a speed-up/cruise/slow-down profile along it,
  the swing, the backing in), `berthOf`, `atBoarding`, `landingOf`; tested for: starting and
  ending at the berths facing out to sea, never faster than it cruises, slowing to a stop before
  the swing, the two ways keeping apart, and every point of both ways at sea (6 m clear of the
  shore, on the city's and the country's coast data).

## Cost

The places replace what was built on their ground before (a home block, the old town's buildings
on the park's strip, scrub and promenade bits), so the city's kit is about the same (2.006 M
triangles over all its levels of detail, against 2.024 M before). Failaka adds about 20 k, the two
boats about 2 k each; the floodlights two draws.

## Known gaps

- The Scientific Center's and ferry boat's sign lettering: the boat is drawn as one standalone
  geometry, which leaves out the Kit's sign atlas (no name on its bows).
- The ferry's deck is not walkable: you ride it standing at the stern.
- The football stadiums have no crowds or matches; the hangouts are there for the crowd code to use.

# In real-size Kuwait

The places below stand in the real-size country (the default world) at their real positions and
sizes; the ones above are the small world's (`?world=small`). Their rows are in
`src/world/real/sitesSouth.ts`, their builders in `siteSouth.ts` (Al Kout), `siteKoutGrounds.ts`
(its car parks, gardens and walks), `siteSeif.ts` and `siteAhmadi.ts`, with the parts they share (walls of arches, battlements, floors, hipped roofs,
hedges, café tables) in `southParts.ts`. Tests: `tests/sitesouth.test.ts`. Plans were read off
OpenStreetMap's outlines and the satellite picture, looks off photographs; no picture is in the
project. Heights are estimated from the photographs unless a source is named.

A site's row can have a `clear` circle: a spot outside its footprint where the map's own buildings are
left out. The Grand Mosque uses it, because the map has its minaret as a building of its own, which stood
as a plain grey column beside the modelled one.

## Al Kout, Fahaheel

- **Where:** 29.0803 N, 48.1418 E, on the shore between the two marinas: `kout` (the court, its north
  wing and the quays), `kout-wing` (the south wing), `fahaheel-fish` (the hall at the south wing's sea
  end), `kout-marina` (the yachts north of it), `kout-mall` and `kout-bridge`. The grounds round them are
  sites of their own: eight car parks (`kout-park-1` to `-8`), the gardens (`kout-garden`, `kout-lawn`,
  `kout-lawn-s`) and the walks by the two harbours (`kout-walk-n`, `kout-walk-s`).
- **What:** two long ochre wings of low segmental arches between buttressed piers (a dark tile band
  over each plinth, dark red steel ties across the arches, a carved strip under the parapet), either
  side of a court of water. From the road you go up into the upper court with its pool; the water runs
  through the great arch and over a turquoise weir into the big pool, where a ring and an S of
  fountains dance (`src/world/env/Jets.ts`: one draw for all of them, lit white at night). Behind the arches
  are galleries with shop fronts; round the pool, black bollards on chains, turquoise urns, cafés
  under parasols, kiosks and a karak stand; at the sea end, wide steps down to the little harbour and
  the round tower with its red gallery and pointed roof. Eight-sided lantern towers stand on the roofs. The south wing has
  the souk's own tall arch at the road and the food markets' doors along its back street.
- **The fish market:** a hall open through the arches on three sides, four rows of white-tiled
  counters with the catch laid on ice (zubaidi, hamour, nagroor, shrimp, crab), the quay with its
  crates and karak stall, and dhows and skiffs lying off it.
- **The marina:** a domed gate pavilion on its own base in the water, joined to the shore by a walk, and
  from it three long pontoons (the map's own) with finger berths, motor yachts and sailing boats.
- **The grounds:** the car parks have their bays marked, parked cars and rows of trees; palms, shade trees,
  flower beds, paths and benches fill the gardens before the wings and the mall.
- **Heights:** the quays' decks are laid over the highest ground under them, with a wall down into the
  water; the tests measure deck against ground all along.
- **The mall over the road:** the glazed bow along the coast road, white panels round the rest, the
  hotel's two brown brick towers with blue glass between, and the enclosed bridge over the road.
- **References:** OpenStreetMap ways 167494074 (the mall), 310339966 (the hotel, 15 storeys) and
  311102494; [World Architecture's page on the Al Kut project](https://worldarchitecture.org/architecture-projects/fhvz/kuwaitalkut-project-pages.html)
  (photographs and plan; it credits Rasem Badran, while the developer's award notice names Dar
  Al-Omran). Built by Tamdeen; an Islamic architecture award in 2007.
- **Left out:** the galleries' ends and gate pavilions on the far side of the coast road; the mall's
  inside. The shops' and the hotel's names are not the real ones.

## Seif Palace

- **Where:** 29.3804 N, 47.9726 E, between the Gulf Road and the sea; six sites round the clock
  tower's foot: `seif` (the old palace), `seif-north`, `seif-mid`, `seif-west`, `seif-court` (the new
  palace) and `seif-square` (the island in the road before it).
- **What:** the old palace in yellow-brown brick with battlements: the clock tower (42 m to its tip) with
  four dials in blue-green frames and an open lantern under a golden dome, the great hall with its
  tall pointed portal, the gate with the inscription "لو دامت لغيرك ما اتصلت إليك" over it, the road
  wing of ten tall arches, the arcaded range under red tiles, the paved court, the shaded garden and
  the formal garden. Behind it, the new palace's pale stone blocks round their courts, the
  great arch on the old gate's axis between two canals with trees and fountains, the middle block
  with its long hedges and the lawn down to the road, and to the west the great hall with two
  lanterns, the cross-shaped pool, the long pools and the gate pavilion. A wall and railings run all
  round, with gates; along the sea, a walk behind a stone parapet with round bastions you can walk into.
  The new palace's roofs step up and are cut by light wells, its fronts are deep bays, and beds, hedges and
  trees stand against the walls and fill the courts, as the satellite picture shows.
- **The tiles:** only round the clock's dials, and as stars under the dome: see
  [heritage.md](heritage.md#seif-palaces-tower-brick-or-tile).
- **The harbour** behind the breakwater is missing from the coastline's data (it has land there):
  `src/world/real/basins.ts` puts it in as a closed ring of shore, with the kind of each side.
- **References:** the palace was rebuilt in 1961-63 (the first is from 1904) and extended in 1973-83 by
  Reima and Raili Pietilä; the plan is off the satellite picture and OpenStreetMap, the looks off
  published photographs.
- **Left out:** the insides (the gate lets you into the court; the buildings are shut), and the guards.
  How the new palace's courts look from inside is a guess from above.

## Al Ahmadi and the oil and gas exhibition

- **Where:** the exhibition at 29.0954 N, 48.0759 E (`exhibition`, and `exhibition-walk` for the rest
  of its walk and its car parks); the old houses round a roundabout at 29.0976 N, 48.0674 E in eight
  blocks (`ahmadi`, `ahmadi-north`, `-west`, `-court`, `-mid`, `-south`, `-lane`, `-hill`), five green
  roundabouts (`ahmadi-circle-1` to `-5`), and the trees and hedges down the other sides of the streets
  that join them (`ahmadi-street-1` to `-13`).
- **The exhibition:** a round building of pale blocks with small square windows, wrapped by a great
  sweep of grey standing-seam roof that rises to a glass drum; the tall dark glass front under it
  with one square stone panel hung in the middle; before it the court of flags and red-brown paving
  and the long walk with lantern bollards, palms and cycads in white stones between the shaded car
  parks. Inside the front is one dark hall: the relief map of Kuwait on its table, and a drawn
  picture on each of three walls: the first well at Burgan in 1938, the first tanker in 1946, the well
  fires of 1991.
- **The oil town:** 59 company houses on their real outlines, and the company's hall round its court with
  its car park: pale brick in courses with their joints (drawn close by only), one storey (a few two),
  hipped red tile roofs, white verandas, shutters, chimneys, lawns, flower beds, clipped hedges
  along the pavement, a path and a drive with a shade for the car, and old trees all through.
- **References:** Kuwait Oil Company's own map link and photographs of the exhibition; OpenStreetMap way
  1585407246; the town was planned in 1947 by James Mollison Wilson for the oil company; the
  company's archive photographs of the 1950s houses; the satellite picture for the roofs, hedges and trees.
- **Left out:** Ahmadi's blocks further out keep the ordinary villas of the generated town; the
  exhibition's service building and its other rooms aren't there.

## Cost

| Site | Triangles (all levels of detail) |
|---|---|
| Al Kout's court, north wing and quays (`kout`) | 59,311 |
| the south wing (`kout-wing`) | 23,028 |
| the fish market (`fahaheel-fish`) | 33,527 |
| the marina (`kout-marina`) | 26,938 |
| the mall and its bridge (`kout-mall`, `kout-bridge`) | 8,050 + 2,844 |
| the gardens and walks (five) | 22,586 |
| the car parks (eight) | 20,155 |
| the old palace (`seif`) | 57,196 |
| the new palace (`seif-north`, `-mid`, `-west`, `-court`) | 42,537 + 21,120 + 53,578 + 33,696 |
| Seif Square (`seif-square`) | 6,094 |
| the exhibition (`exhibition`, `exhibition-walk`) | 11,401 + 11,797 |
| the oil town's largest block (`ahmadi`); the other seven | 58,774; 15,787 to 45,971 each |
| the oil town's streets of trees (thirteen) | 1,470 to 5,585 each |
| a green roundabout (five of them) | 1,446 |

Each is built a part at a time, so no frame waits long for one, and most of the small detail is only
drawn close by. None is over the 60,000 a big site is meant to stay under.

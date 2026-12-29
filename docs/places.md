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
  (white, 4 times the glow size: one draw, cheap on phones), seen from across the
  city (4.2 km; 2.4 km on phones).

## Failaka Island

(The small world's. Real-size Kuwait has the island again, from its real plan: docs/heritage.md, "In real-size Kuwait".)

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

In real-size Kuwait a pier may have a way out of its own (`out`: points from the berth to the open sea):
Failaka's goes round by the harbour's mouth, and the ferry keeps to it both ways. There the boats also run by themselves,
on a timetable, with passengers, on the moving sea, and look otherwise (docs/boats.md, "The others out there").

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

## The parks of real-size Kuwait

The default world is Kuwait at its real size (the sections above are the old small one,
`?world=small`). Its parks and gathering places have builders of their own, each in the metres of
its site: `src/world/real/siteBoulevard.ts`, `siteBoulevardMall.ts`, `siteMurouj.ts`,
`siteRacecourse.ts` and `siteShaheed2.ts`, listed in `siteParks.ts`, their rows in `sitesParks.ts` and their outlines in
`siteParksData.ts`. What they share is in `parkLand.ts` (ground that follows the terrain, lawns and
paving draped on it, paths, water, slabs, beds, planting), `parkFronts.ts` (glazed fronts: frames,
door leaves, a furnished room a couple of metres deep behind the glass) and `parkProps.ts` (tables,
benches, swings, lamps, rows of parked cars). Tests: `tests/siteparks.test.ts`. Outlines, paths and
buildings' footprints are OpenStreetMap's; the satellite picture was looked at for what the map
hasn't got, never copied into the game. Shop and restaurant names are made up.

### Boulevard Park and its shopping building, Salmiya

- **Where:** 29.3319 N, 48.0737 E (`boulevard`, OSM way 362515452) and the building at its
  south-east corner (`boulevardmall`, OSM way 590141439) with its three outlying wings
  (`boulevardquarter`, `boulevardcrescent`, `boulevardsouth`: OSM ways 590689546, 590142065 and
  590697445). You arrive on the paving by the lake, looking across it to the dining village.
- **What:** the lake with its ring of fountains, the promenade round it and a low kerb to the
  water; the dining village's nine houses joined in one arc under hipped terracotta roofs, paved to
  the water, tables out front; the round restaurant on its island, its bridge landing between the
  promenade and the path across the lawn; the spiral garden on its mound, the hedge maze, two
  garden lakes, playgrounds; the cricket oval and its stand, the open-air theatre by the round
  pond, pitches and clubs at the west end. The shopping building curves along its car park, its
  bays painted and about half full, its round food hall under a wide roof on the lake; covered
  bridges join it to the quarter-round wing (a tall glazed front under a roof on forked columns),
  and to the south wing with its slanting dark roof; the crescent has a terrace of white parasols.
- **References:** [Marafie Group: Boulevard Park](https://marafiegroup.com/boulevard-park.php) (over
  353,000 m², built for the Public Authority for Agriculture Affairs and Fish Resources);
  [the designers' pictures](https://www.behance.net/gallery/Boulevard/5050711); OpenStreetMap.
- **Not known:** the shopping building's front past what the pictures show, the backs of its wings,
  the pale hall by the park's east path and the clubs' buildings at the west end are plain guesses at
  the right size.

### Murouj

- **Where:** 29.2596 N, 48.0219 E (`murouj`, OSM way 1285884394), between the ring roads and the
  racecourse. You arrive on the walk between the restaurants' terraces and the lawn, looking
  down it.
- **What:** the first restaurants in a bent row down the west side of the lawn, each its own shape,
  in timber, stone, render and planted walls, with roof terraces and tables to the grass; the lawn's
  crescent of stone by the long pond with its row of jets, and two smaller ponds; the grey hall; the third phase's seven
  white pavilions, glass below and a plain white box above, dark steel canopies either side; the
  long walk under date palms and violet-flowering trees with its red running lane; the children's
  end with bouncing pillows and splash pools; and the car park on the map's own aisles, about half
  full, trees in its kerbs, the blue bays for disabled drivers by the pavilions.
- **References:** [Landscape Middle East, July 2020](https://issuu.com/landscapemiddleeast/docs/july_20/s/10745407)
  (phase 3: Jazeera Real Estate for the Public Authority for Youth and Sport; PROEM Architects,
  Stroop Landscape); the architects' pictures of phase 3; OpenStreetMap.
- **Not known:** what the grey hall is for and what its front looks like (it has a plain glazed porch
  with the place's name, no more), and which front belongs to which of the first restaurants. The
  restaurants' roof terraces are furnished but have no stairs you can use: they'd be indoors.

### The racecourse and Sahara Golf, beside Murouj

- **Where:** inside and along the Hunting and Equestrian Club's track, 29.2596 N, 48.0219 E's east
  side (`golf`). It takes the place of a generic golf course that stood on the club's riding ring.
- **What:** the brown earth track with its harrowed stripes and white rails, the start's straight up
  along Murouj's walk; inside it the course as islands of green in the sand, bunkers, flags, two
  long lakes, scrub, water tanks and floodlight masts. You can walk all of it. At night the grass and
  the track are lit by how near the masts are: the ground is drawn with the floodlights' light in it.
- **References:** eighteen holes, par 70, about 6,700 yards, by Peter Harradine, opened in 2005,
  floodlit, within the racetrack (golf press and course guides); OpenStreetMap for the track.
- **Not known:** the fairways, lakes and bunkers are placed by eye from the satellite picture; how
  the ground rolls and where the masts stand is a guess. The clubhouse isn't built.

### Al Shaheed Park, the second phase

- **Where:** three plots between the museums' phase and Al Soor Gardens: the main one
  (`shaheed2`, 29.3648 N, 47.9895 E), the Shaab Gate's (`shaheed2gate`) and the palm court
  (`shaheed2west`). They join the two parts already built (`siteShaheed.ts`) along the old wall's line.
- **What:** the glass gate building on Soor Street, with the mouths of the car park under the park
  either side of it; the multipurpose hall under its sloping green roof; the miniature of old
  Kuwait, a sand-floored island town between zigzag white walls with water round it and a dhow in
  its harbour; the new city's white miniatures on the lawn; white portal pergolas over the stone
  walk; the lake, its round lawn, its steps down to the water, its fountains and the stone bridge;
  the oval cafés, kiosks under planted roofs; the skate plaza, parkour yard and ropes; the red track
  round it all; the open-air theatre by the Shaab Gate.
- **References:** [Wikipedia](https://en.wikipedia.org/wiki/Al_Shaheed_Park) (phase 2 opened in 2017);
  [Water Cube: Al Shaheed Park phase II](https://www.watercube.it/al-shaheed-park-phase-ii/) (the
  fountains); the project pictures of TAEP's architecture, Stroop's landscape and the green roofs;
  OpenStreetMap.
- **Not known:** where exactly the skate plaza, the parkour yard and the climb in the trees are. The
  published plan has the skaters in the middle of the west half by the water, parkour in the corner of
  Soor and Al Maghreb Streets and the climb on the south bank; they're put as near to that as what the
  satellite picture shows leaves room for. The park was built differently from the plan in places, so
  the plan is a guide, not proof.
- **Not built:** the car park itself (the ground can't be dug: the ramps go down to closed
  mouths), and the real footbridge over the First Ring Road.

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

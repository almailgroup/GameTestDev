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
Failaka's goes round by the harbour's mouth, and the ferry keeps to it both ways.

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

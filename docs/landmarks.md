# Kuwait City's skyline and landmarks: reference numbers

How each landmark replica is sized and shaped, and where the numbers come from. Code:
`src/world/kit/lib/skyline.ts` (the towers, JACC) and `src/world/kit/lib/landmarks.ts` (Kuwait
Towers, Liberation Tower, Al Hamra, Grand Mosque, Seif Palace, National Assembly, Souq Sharq, water
towers). Positions: `src/world/kuwait/skylineMarks.ts` (lat/lon) and `public/assets/maps/city.json`.

## Scale

The old town's ground is 4 times smaller than real across (tools/kuwait/build_city.py). Buildings
can't shrink that far and still read as towers, so every landmark is built at **0.6 of its real
size, height and plan alike** (`TOWER_SCALE`). Al Hamra (413 m) is 248 m, Liberation (372 m) is
223 m, and the rest follow, so the skyline keeps its real proportions from one tower to the next.
Generic city buildings are capped at 30 storeys (about 103 m) so the real skyline stands above them.

## Towers

| Building | Real height | Built (0.6) | Shape as built | Sources |
|---|---|---|---|---|
| Al Hamra Tower (SOM, 2011) | 413 m, 80 fl | 248 m | Square plan (37 m) with a quarter cut away; the cut turns 90° anticlockwise from SW at the foot to SE at the top between two flared limestone wings; glass on three sides, stone veil with slit windows, sloping peak. LED rim on the sloping top and up the wings' edges; beacons on the peak and back corner | Wikipedia "Al Hamra Tower"; SOM project page; CTBUH Skyscraper Center |
| Liberation Tower (1996) | 372 m tip, 308 m roof | 223 m | Round two-tier base; eight-ribbed fluted shaft tapering to the pod; pod 252–297 m real: saucer, ribbed amber drum (lit), white ring, blue-grey dome, gold lantern; concrete stem and red/white mast. Lit flutes, saucer ring, drum band; beacons on saucer, mast and tip | Wikipedia "Liberation Tower (Kuwait)"; SkyscraperPage (b150) |
| Assima Tower (2019) | 302 m (some list 300) | 181 m | Four stepped glass tiers, each setback shifted SW, vertical fins, LED ring at each setback, spire; Assima Mall block beside it | Wikipedia "Assima Tower"; Wikipedia "List of tallest buildings in Kuwait" |
| NBK Tower (Foster + Partners, 2022) | 300 m | 180 m | Bullet/leaf profile, narrowest at the foot, widest about two-thirds up, pointed crown; a shell of 24 curved concrete fins round S/E/W, flat glass wall to the north. LED along both shell edges and the fins' top 30 % | Foster + Partners; designboom; Wikipedia |
| Arraya Tower (2009) | 300 m | 180 m | Square chamfered glass tiers (three), a white marble pier up the middle of each face, angled pyramidal glass crown (lit), spire | Wikipedia "Arraya Tower"; CTBUH |
| KIPCO / United Tower (2011) | 240 m | 144 m | Lens plan with a bowed north face, glass bands; top cut off on a slant (126 → 144 m) with a blue LED rim and a blade at the high corner | Wikipedia "KIPCO Tower"; CTBUH |
| Crystal Tower | 240 m (approx.) | 144 m | Octagonal faceted anti-prism bands every 22 m (split facets read as cut crystal), pointed crown with LED edges | Wikipedia "List of tallest buildings in Kuwait"; photos |
| Central Bank of Kuwait HQ (HOK, 2015) | 240 m listed; 230.5 m CTBUH | 144 m (to lantern 138) | Truncated triangular pyramid (sail/wedge), glass to the north, stone with slot windows on the sun-facing SE/SW faces, glowing lantern top, podium and auditorium | HOK project page; CTBUH; Wikipedia |
| Kuwait Investment Authority HQ (KEO) | 220 m | 132 m | 48 m square, chamfer growing upward, glazed atria bays on N and E (4 atria of 8 floors), mashrabiya-screen faces with small windows, sloped "dhow sail" top with LED rim | Global Design News (KIA HQ); KEO; Wikipedia |
| Al Tijaria Tower (2009) | 218 m | 131 m (body 95 m) | Rounded rectangle twisting 80° (2° a floor) to the top floor, silver bands winding with the twist, twisting glass crown narrowing to a spire, five-storey mall podium | Wikipedia "Al Tijaria Tower"; CTBUH |
| Burj Alshaya (Gensler, 2018) | West tower 205 m; hotel tower 96 m | 123 m / 58 m | Two slabs on one podium; east and west walls behind a diamond lattice of perforated aluminium (mashrabiya), top rows lit | Gensler; Dezeen; Wikipedia |
| Dar Al Awadi (2005) | 171 m | 103 m | Stadium-shaped plan, dark long faces and pale ends, light bands, lit oval crown frame, mast | Wikipedia; SkyscraperPage |
| Panasonic Tower | 167 m | 100 m | Banded square with a rooftop sign frame ("Panasonic", N and S), mast | Wikipedia "List of tallest buildings in Kuwait" |
| Al Jon Tower | 160 m | 96 m | Notched square plan, bronze glass, pyramid cap, mast | Wikipedia "List of tallest buildings in Kuwait" |

## Other landmarks

| Landmark | Real numbers | As built | Sources |
|---|---|---|---|
| Kuwait Towers (VBB / Malene Bjørn, 1979) | Main 187 m: lower sphere about 32 m across, centred about 82 m up (restaurant, water); upper sphere about 20 m at 123 m (turning viewing deck). Water tower 147 m, sphere about 29 m at about 73 m. Needle 113 m | 0.6: 112 m (spheres r 9.7 at 49, r 6 at 74), 88 m (sphere r 8.6 at 44), 68 m; spheres in blue, blue-green, sea-green and pale-grey discs; lit window rings at the waists, floodlit discs and halos at night, beacons on each tip | Wikipedia "Kuwait Towers"; photos |
| Kuwait water towers ("mushroom" towers, VBB 1970s) | About 30–40 m, striped blue/white cones | Clusters of 3–9 at 36 m, radial stripes (blue, teal or sand), beacon on each; four clusters past the Seventh Ring | Wikipedia "Kuwait Water Towers" |
| Grand Mosque (1986) | Dome 26 m across, 43 m high; minaret 74 m | Hall, dome, portico, forecourt arcades as before; minaret now 45 m (0.6), floodlit halo at night | Wikipedia "Grand Mosque (Kuwait)" |
| Seif Palace (1904, tower 1960s) | Blue-tiled clock tower with gold dome | As before, plus a halo on the floodlit tower | Wikipedia "Seif Palace" |
| National Assembly (Jørn Utzon, 1982) | Concrete canopy like a Bedouin tent, on Gulf Road | As before | Wikipedia "National Assembly Building (Kuwait)" |
| Souq Sharq (1998) | Ochre waterfront market with square wind towers and a marina | 88 × 24 m hall, two storeys, arcaded both sides, five wind towers with lit slats, quay promenade with palms; marina of pontoons, two dhows and launches when there is sea in front | OSM (29.38914, 47.98051); photos |
| Sheikh Jaber Al-Ahmad Cultural Centre (2016) | Four halls clad in titanium, Islamic star-pattern screens, at 29.3600, 47.9559 | Four faceted halls (theatre, music, library, conference) on a 90 × 50 m lot with a reflecting pool; star screens glow at night. Placed on the old town's south edge (its real spot falls inside the ring districts' blocks) | Wikipedia; photos |

## Night lighting

- **Crown lights** (`{ crown: k }` in the Kit): LED strips, crown bands and lit crowns, in their own
  material, on by the clock: `ENV.crown` rises from 17:50 to 18:00 and falls from 05:20 to 05:30
  (Environment.ts), whatever the weather.
- **Aviation beacons** (`k.beacon`): a red lamp plus a point in the sky-lights layer
  (`src/world/env/SkyLights.ts`), all flashing together, once every 1.5 s; never smaller than 3 px.
- **Halos** (`k.halo`): soft additive point sprites round lit crowns (Liberation's pod, the Kuwait
  Towers' spheres, NBK's tip and the rest), a stand-in for bloom that costs one draw on phones too.
- **Clouds**: `ENV.skylineGlow` lights the cloud undersides over the skyline after dark
  (`Clouds.ts`, a Gaussian round the old town's middle).

## Positions

From OpenStreetMap building outlines (Overpass, ODbL) and Nominatim; estimated from photos and street
addresses where OSM had no outline: the Central Bank (Abu Obaida bin Al-Jarrah St, by KIA), Al Jon
and Panasonic (Fahad Al-Salem St). Each piece is then settled on clear ground near its mark
(`landmarkSites.ts`), so it can move a little off its real spot.

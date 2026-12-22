# The world: Kuwait as the game builds it

How the game's Kuwait is put together, and where each part lives in the code. The aim is a place
that could only be Kuwait: its zoning, its buildings, its roads and signs, its desert, its sky.

## The sky, the weather and the hour (`src/world/env`)

One number drives everything: `Environment.timeOfDay`, 0 … 24.

- **Sun and moon** circle the sky for Kuwait's latitude (sunrise about 05:50 in the east, noon in
  the south, sunset about 17:50 in the west).
- **The sky's colour** comes from how light scatters in air (`sky.ts`): Rayleigh scattering off the
  air (blue overhead, red through a long low path) and Mie scattering off dust (the pale horizon,
  the glow round the sun). The same sum runs in the sky's shader and on the CPU, so the fog, the
  sea and the lights take the sky's own colours. Stars and the moon show on clear nights, and the
  city's lights glow on the low sky and on the clouds' undersides.
- **Clouds** (`Clouds.ts`) are a slab of cloud marched through per pixel: its shape from a
  Perlin-Worley noise block and a coverage map, both drifting with the wind; light soaked up along
  the ray by Beer-Lambert; a short second march towards the sun or moon for the cloud's own shadow
  and silver lining. Each ray starts a jittered part-step in (no banding at 16–48 steps); the picture
  is drawn at half size (a quarter on software renderers) and blended with the last frame's,
  looked up where that bit of sky was then. The same coverage map, slid along the sun's direction,
  shades the ground: every material made with `lit()` (`shared.ts`) takes the clouds' shadows.
- **Weather** (`WEATHER` in `Environment.ts`): *clear* (the arid summer: wisps, dusty haze), *winter*
  (a rain front: thick low cloud going north-west, soft light, wet reflecting roads), *toz* (a dust
  storm: amber fast cloud, thick fog, a muted sun, sand sheets blowing over the asphalt). Weather
  eases from one to the next.
- **Night** (`ENV.night`, 0 … 1) switches on everything that lights up: lamp heads, shop signs and
  neon, windows, minarets, vehicle lights, fuel stations. A few real lights (`NightLights.ts`) follow
  the player from lamp to lamp. Flare stacks burn (and flicker) day and night.
- At midday far asphalt shimmers with the sky (a mirage); in the rain it darkens and reflects.

The panel's "Sky and weather" section sets the hour, the day's length, the weather and the clouds'
detail; the page's address can too: `?time=18.2&weather=toz&day=0&clouds=high`.

## The building kit (`src/world/kit`)

Everything the world is furnished with is put together in code from a few flat-coloured shapes
(`Kit.ts`: boxes, cylinders, domes, roofs, beams, bilingual signs) and joined into a few meshes per
patch of ground, at three levels of detail. `kit.html` (in development) shows every piece on its
own, by day or night.

| File | What's in it |
| --- | --- |
| `lib/props.ts` | road furniture (gantries, lamps, kerbs, footbridges, speed cameras, bus shelters, roundabout islands), rooftop clutter, bins, carports, palms, beach and harbour things |
| `lib/homes.ts` | villas behind their walls, neighbourhood mosques, pocket parks, the baqala, substations, apartment blocks, ministries, glass towers |
| `lib/commerce.ts` | the co-op and its strip of shops, fuel stations, coffee shops, shawarma stands, drive-thrus, shop rows, the concrete souq, malls, the old market's alleys, the bus hub |
| `lib/industry.ts` | garages, tyre shops, warehouses, lumber yards, vacant lots, building sites and heavy plant |
| `lib/desert.ts` | winter camps, farms, camel and sheep pens, pylons, pipelines, wellheads, gathering centres, flare stacks, beach chalets, scrub |
| `lib/landmarks.ts` | the Kuwait Towers, Liberation Tower, Al Hamra, the striped water towers, the Grand Mosque, the National Assembly, Seif Palace, the causeway, the corniche |
| `../traffic/vehicles.ts` | the vehicle pool |

Company names on signs and liveries are invented.

## Greater Kuwait City (`src/world/kuwait/metro`)

The old town is the real street map (see KUWAIT_MAP.md). Round it, on the land to its south:

- **Ring Roads** two to seven as arcs about the old town (the First Ring is the old town's own
  edge), crossed by the radial highways that leave it: Ghazali Road (60), Airport Road (55),
  Riyadh Street (50), King Fahd Road (40), the Fahaheel Expressway (30); Jahra Road (80) round
  the bay to the west and Arabian Gulf Street down the coast to the east. Distances are compressed:
  the Seventh Ring is 18 km out in life and under 2 km here.
- **Districts** between them, zoned as in life: Shuwaikh Industrial and Al-Rai to the west;
  numbered residential blocks (Kaifan, Khaldiya, Shamiya, Faiha, Rawda, Surra …) in the middle;
  Hawalli's and Salmiya's apartment-and-shop streets to the east. Each block is cut by collector
  roads with roundabouts; a residential block has its mosque, pocket park, corner grocery and
  substation; each district has a co-op centre with a fuel station and a drive-thru.
- On the old town's edge: ministries, glass towers, the bus station, a concrete souq. Past the
  Seventh Ring: the mall, the water towers, the last fuel, the first desert camps.
- The **Gulf Road's** corniche, beach, boats and waterfront mall, and the **causeway** over the bay.

## The whole country, one map (`src/world/kuwait/country`)

The city's ground (a 3.6 km square) is set into the country's terrain, so the game is one map with
no areas to switch between. `country/layout.ts` places the survey in the world: 10 world metres to
a survey metre, heights × 6, with the survey's point under the city's centre at the city's centre.
The terrain under the city's square is cut away (and the country's sea, so the city's own coast
and sea show there).

- **Roads** (`plan.ts`): Kuwait's real routes drawn simply on the survey, starting where the city's
  highways reach its edge: Jahra Road (80) to the Abdali border, Salmi Road (70), King Fahd Road (40)
  to Nuwaiseeb, the Fahaheel Expressway (30), Arabian Gulf Street, Riyadh Street, Airport Road,
  Ghazali Road and a southern ring, with main roads to Wafra, Khiran, Ahmadi, Subiya, and tracks out
  to camps, pens and oil fields. Roads that would run into the sea or over a border are cut back.
  The causeway carries on from the city's deck to the Subiya shore. The ground is levelled under
  every road before the terrain is built, so roads lie on it.
- **Junctions** where roads cross, with lights where a highway is involved; **U-turn openings** in
  highway medians every 1.15 km, away from junctions. Both are handed to the traffic.
- **Towns** (`Country.ts`) along their main road: shops, flats, a co-op, a mosque, a fuel station,
  cafés and grills on the frontage; side streets every five plots, joined by back streets with up
  to three rows of villas behind, a park and another mosque; seafront towns get a corniche and boats.
- **Paint and kerbs** are laid as one draped mesh (`Drape.ts`) on the ground, layered so nothing
  fights: sand shoulders, asphalt, junction discs, paint, kerbs, paving.

## The desert (`KuwaitMap.ts`, `Outskirts.ts`)

The country's map is nearly flat at its scale, so its relief is sculpted on load: the Jal Az-Zor
escarpment up to Mutla Ridge, and fields of dunes. The ground is coloured by biome: gravel plain
(with a few wandering tyre tracks), dunes, bare rock on the scarp, salt flats by the sea. On it stand the winter
camps, the farms of Wafra and Abdali, the pens, the oil fields (wells, pipelines, gathering centres,
flares), the pylons, and the chalets of the southern coast.

## Traffic (`src/world/traffic`)

Vehicles drive the old town's real roads and the new ones, on the right, in lanes, keeping their
distance and stopping for the player: mostly white 4×4s and pickups, with saloons and vans, picked
by category from the vehicle catalog (`catalog.json`), each a model of its own. The categories it has
no model of yet (taxis, buses, lorries, motorbikes) give their share to the others.

### Signals and U-turns

Whoever lays roads tells the traffic where the lights and the median openings are; the traffic
works out the rest from its own road graph. `new Traffic(scene, roads, { signals, uturns })` takes
two lists of points (`{ x, z }`):

- **`signals`**: the centre of each crossing with lights. The road ends that meet there are its
  arms; arms in line with each other share a phase (a T's stem has its own), and each junction runs
  its own cycle (`signals.ts`: 20–26 s green, 3 s amber, 1–1.5 s all red, started at its own point
  in it, the same every run). Crossings close together (the rings where they meet two highways side
  by side) are run as one junction. Vehicles pull up at the stop line (`STOP_LINE` metres short of
  the crossing road's edge, where the line is painted) on red, and on amber when they comfortably
  can; queue; and go on green. What's past the line clears the junction. Nothing waits for ever: a
  vehicle held at a line for more than a whole cycle goes, and one refused its turn at any junction
  for 40 s takes it.
- **`uturns`**: the middle of each opening in a two-way road's median. About one vehicle in ten
  coming up to one in the inside lane slows, gives way to what's coming the other way, swings round
  the median's end and joins the other carriageway (in the lane its turning circle reaches: long
  vehicles only where the road's wide enough). At a dead end everything turns back the same way.
- `traffic.signalAt(x, z, heading)` gives `"red" | "amber" | "green" | null` for something at a
  junction heading that way; `traffic.time` is the lights' clock.

The lamps are `SignalLamps.ts`: the props' poles (`props.trafficLight`) have dark lamps only, and
one instanced mesh draws the lit one of each head, by day and at night. It takes the poles as
`{ x, y, z, yaw, jx, jz }` (the pole's foot, the way its lamps face, 0 being +z, and its junction's
centre) and asks `signalAt` what each shows. A new road set needs only to push to those three
lists: `Metro` does for the city's arteries (`signals`, `signalHeads`, `uturns`: lights at every
artery crossing, an opening every 450–700 m of straight median at least 120 m from a crossing, with
its arrows on the road and a blue sign on each median end), and `Country` for the highways.

## People (`src/playground/crowd`)

The city's people keep round the player wherever they go in it: whoever is left far behind turns
up again somewhere ahead, out of sight or a long way off, never in plain view close by. Fewer are
out in the small hours and the midday heat, most in the evening.

- **Walking somewhere**: along a ring road's or a collector's sidewalk, the old town's kerbed
  paving, or the edge of a side street that has none (as people do), round the corners and over
  side streets and collectors after a look for traffic. Nobody crosses a highway or a roundabout
  on foot. A walk steps round whatever stands in it: a lamp post, a planter, a parked car.
- **At the places the city marks as it is built** (`metro/hangouts.ts`): waiting at a bus stop or
  a mosque gate, sitting on the shelter's bench, queueing at a shawarma stand or the co-op's cash
  machine and moving up as the front is served, looking in a shop window or at a stall and then at
  the next, talking in twos and threes (the others look at whoever is speaking), ambling about a
  park, the corniche, Souk Al-Mubarakiya's alleys or Safat Square. Done with one thing, they go on
  to the next or off down the street.
- **Who they are** still tells: joggers run the long sidewalks, commuters walk and wait, loiterers
  stand about and talk, nervous people keep clear of you.

A place's point is checked against what was actually built before anyone is put there, and moved
a step or two onto open ground (or left empty) if something solid stands on it. Everything they
do about the player is unchanged: they step out of the way, get barged, flinch, fight back or run,
fall and get up, and stop to watch a fight; afterwards they go back to what they were doing or find
something new. `CityLife.ts` directs them (`life.add(roads, hangouts)` takes any number of towns);
`walks.ts` is its map of where one can walk; `Crowd.ts` still moves the bodies.

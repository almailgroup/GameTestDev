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

## The desert (`KuwaitMap.ts`, `Outskirts.ts`)

The country's map is nearly flat at its scale, so its relief is sculpted on load: the Jal Az-Zor
escarpment up to Mutla Ridge, and fields of dunes. The ground is coloured by biome: gravel plain
(with tyre tracks), dunes, bare rock on the scarp, salt flats by the sea. On it stand the winter
camps, the farms of Wafra and Abdali, the pens, the oil fields (wells, pipelines, gathering centres,
flares), the pylons, and the chalets of the southern coast.

## Traffic (`src/world/traffic`)

Vehicles drive the old town's real roads and the new ones, on the right, in lanes, keeping their
distance and stopping for the player: mostly white 4×4s and pickups, with saloons, vans, taxis,
three bus liveries, delivery scooters and tankers.

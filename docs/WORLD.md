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
  neon, windows, minarets, vehicle lights, fuel stations. Every street lamp lights the ground, the cars and
  the walls round it as far as the world is drawn, and looks the same from any distance: their light is drawn
  into one map of the ground that every lit material reads (`lampMap.ts`, `NightLights.ts`), so no lamp is
  switched on as you come near. Flare stacks burn (and flicker) day and night.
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

A shape can say what it's made of (`grain`: grass, pavers, slabs, sand, brick, cut stone, plain stone,
clipped leaves), and the shader draws that into its colour for whoever's close by (`GRAIN_GLSL` in
`env/shared.ts`); the lawns, paths and walls of real-size Kuwait's parks and museums use it (places.md,
heritage.md). A site hundreds of metres across calls `patch(x, z)` as it goes, so its far end and its
small things are dropped by themselves, and `meshing()` makes its meshes one at a time.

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
up again somewhere ahead, out of a door, out of sight or a long way off, never in plain view close by. Fewer are
out in the small hours and the midday heat, most in the evening.

- **Somewhere to go** (`agenda.ts`): each is out for something, by who they are, the hour and the
  heat: work, a shop, the co-op, a café, a restaurant, the mall, the souq, a bus, the park, the
  corniche of an evening, home. They walk there, go in at the door, and come out later, some with a
  shopping bag or a coffee, and go on to something else.
- **The five prayers** (`src/world/life/prayer.ts`: Kuwait's angles, and the game's own sun): from a
  while before each, most of the men drop what they're about and make for the nearest mosque; they
  stay in till it's over and come out together. Inside (`interiors/visits.ts`) they leave their shoes on the racks by
  the hall (`shoesLeft.ts` draws the very pairs; `Character.feet` is who's barefoot, the player too), go round by
  the back and sides, and stand in rows on the carpet's own lines (`walk.ts` `ROW`): one before the mihrab, then side
  by side from the middle, a new row once the last is full.
- **Ramadan** (`src/world/life/season.ts`; the setting `world.season`): the curves of who's out and what for change
  with it, by the day's own dawn and sunset. By day there's no cup in anybody's hand and no café is wanted;
  a quarter of an hour either side of sunset hardly anybody's out; cafés are wanted till after two. From nine, by shops and
  cafés (`lateOut`), whoever's out turns up and walks before you and near rather than behind you or far off
  (`CityLife.drawn`): no more people, more of them where you are. The street arches
  are planned with the streets, in their worker (`src/world/real/season/arches.ts`: over named main streets, clear of
  crossings, lamps and signals, a hundred metres apart); `SeasonStreets.ts` puts up those and the
  balconies' lights tile by tile, and takes them all down when it's over. The tables by the mosques are
  `src/game/season/` (`iftarPlan.ts` where and when, `Iftar.ts` who).
  **Gergean** is there too: `gergeanPlan.ts` (which doors, and where everybody stands: nothing within 0.6 m of a road),
  `gergeanDoor.ts` (the lights and the table), `Gergean.ts` (a family of children and a parent from door to door).
  Whoever has `Walker.cared` can't be struck, pushed, frightened or put on a road (`Crowd.ts`), and any car of
  the player's stops short of them (`drive/spare.ts`). Another season is a name in `SEASONS`.
- **The way there** (`routes.ts`, `walks.ts`, `footmap.ts`): along pavements and the edges of side
  streets, crossing where there's a crossing if one's near. Nobody crosses a highway or a roundabout
  on foot. `FootMap` is a map of everything solid at walking height, on a 25 cm grid, drawn from the
  very boxes and meshes the physics is given, so it streams with the tiles; ways bend round what's
  in them (a parked car, a planter, a lamp post).
- **Crossing**: they stop at the kerb and look both ways; at lights they go only while the cars'
  light is red and there's enough of it left; elsewhere in a gap, or when a driver lets them over.
  `life.warn(traffic.obstacles)`, called just before `traffic.update`, tells the drivers who's on the
  road, stepping onto it or waiting; the traffic brakes for them as it does for you.
- **Getting by each other** (`steer.ts`): they see who they'd meet a couple of seconds ahead and
  bear right in time, overtake, and glance at each other as they pass.
- **Company** (`social.ts`, `src/engine/animation/Manners.ts`): couples, friends and families walk
  abreast in step with whoever leads. People who know each other stop and greet: a handshake, nose to
  nose or cheek to cheek, a hand on the heart; then talk a while, one with their hands while the other
  looks and nods, and part with a wave. Some ask the way and are shown it. A vendor serves whoever's
  first in the queue. The arms, leaning and nodding are worked out over the animation, not clips.
- **At the places the city marks as it is built** (`metro/hangouts.ts`): waiting at a bus stop,
  sitting on the shelter's bench, queueing at a shawarma stand or the co-op's cash machine, looking
  in a shop window or at a stall, talking in twos and threes. `enter` places are doors.
- **Who they are** still tells: joggers run the long sidewalks, commuters walk and wait, loiterers
  stand about and talk, nervous people keep clear of you. Each has their own pace (0.9 to 1.6 m/s;
  older people slower) and the stride goes with it.

A place's point is checked against what was actually built before anyone is put there, and moved
a step or two onto open ground (or left empty) if something solid stands on it. Everything they
do about the player is unchanged: they step out of the way, get barged, flinch, fight back or run,
fall and get up, and stop to watch a fight; afterwards they go back to what they were doing or find
something new; and they jump out of the way of a car coming at them fast. `CityLife.ts` directs them
(`life.add(roads, hangouts, crossings)` and `life.remove(...)` take any number of towns, or a
streamed tile's); `Crowd.ts` still moves the bodies. Where a door is, and going in at it and coming
out, are `CityLife.doorOf`, `goIn` and `comeOut`: the only functions that need to know.

## Diwaniyas (`src/world/real/diwaniyas`, `src/game/diwaniya`)

Some of the family houses keep a diwaniya: the men's evening gathering in the reception room with its own street
door (at a few houses, the women's). Which houses, on which nights, from when till when, how many come and what
kind of room it is all follow from the house's own seed (`diwaniyas/keepers.ts`; tests/diwaniyas.test.ts), so the
same house is the same every evening. More of them open from Thursday to Saturday. The street sees the open door,
the light on the step, the shoes left on either side of it and the guests' cars along the wall
(`game/diwaniya/Doorsteps.ts`); on the mini map there's a coffee pot at one that's open within 90 m.

Who comes is the house's own as well (`diwaniyas/company.ts`, tests/gathering.test.ts): the host, whoever pours, the
eldest, the regulars and the now-and-then guests, each with a name (a kunya), an age, clothes and a way of sitting that
stay his, and the hours he keeps that evening. `game/diwaniya/Gathering.ts` brings them, borrowed from the crowd like
the people of the winter camps, when you're within 40 m (25 on a phone): sat in their places if you've only just come
up, from the street after that. They step out of their shoes, say their salam to the room, take the eldest's hand and
sit; they talk, laugh, are poured for, and leave. They walk on the room's own grid (`interiors/walk.ts`) through
`Hall`, which `CityLife` asks for the way and for who's in it.

Which of the seats they have is `diwaniyas/places.ts`: only those that can be walked to and handed a cup in, and
the few houses whose majlis hasn't five such places keep none (`blocks/keeps.ts` lists them). The eldest is at the
head of the room, far from its door, the others near him; a big hall has a few more of them. On sofas, chairs and
benches everybody (the player too) sits with a lap and knees (`engine/animation/ChairSit.ts`, laid over the clips).
At the women's, the door's kept to for a man, with a word if he stands at it.

You: the host gets up as you come to the door, your shoes come off as you step in, and the greeting (its own button,
or the action button there) is for the whole room. Those you walk up to get up and take your hand. Sat down, a finjan's
put in your hand from the one who pours; it's filled again for as long as you don't shake it, and then there's tea. The
cups are really in the hands (`Sip`: held out, shaken, empty), the pot really in the left hand of whoever pours
(`game/diwaniya/Pot.ts`).

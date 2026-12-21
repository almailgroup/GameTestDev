# Assets

Every file this game ships that we did not make ourselves, where it came from and its licence.

## Characters and animations

`public/assets/characters/` (`body-female.glb`, `body-male.glb`, `animations.glb`) are built from
two packs by **Quaternius** (<https://quaternius.com>), both released under **CC0 1.0** (public
domain; credit is not required, but we give it):

| Pack | Download (OpenGameArt, CC0) | Used for |
|---|---|---|
| Universal Animation Library [Standard] | <https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip> | walk, jog, sprint, crouch, jump, roll, hits, sitting, driving and other clips, retargeted onto the second pack's skeleton |
| Universal Animation Library 2 [Standard] | <https://opengameart.org/sites/default/files/universal_animation_library_2standard.zip> | the male and female mannequins, the shared skeleton, and its own clips (T-pose, get up, knockback, climb, idles) |

What we changed: the first pack's clips are retargeted onto the second pack's skeleton, unused clips
are left out, and the files are re-packed. The body shapes (heavy, thin, muscular), proportions,
skin tones and clothes are made in code at run time (`src/character/`), not taken from the packs.

### Rebuilding them

1. Download both zips above and unzip them into one folder (the female mannequin is inside the
   second pack).
2. From the repository root, run:

   ```bash
   npm run characters -- /path/to/that/folder
   ```

The tool (`tools/build-characters.mjs`) lists exactly which clips it takes from each pack.

## Trees (`public/assets/trees/`)

Nineteen models by **PlantCatalog** (<https://sketchfab.com/PlantCatalog>), downloaded from Sketchfab,
licensed under **CC BY 4.0** (<https://creativecommons.org/licenses/by/4.0/>): credit is required,
and it's given file by file in [`public/assets/trees/CREDITS.md`](public/assets/trees/CREDITS.md)
(and in the README). Date palms (infant, juvenile, adult, old, dead), California fan palms
(Washingtonia: juvenile, adult, old), French tamarisks (standing in for the athel tamarisk), a
frangipani, a Hong Kong orchid tree, a bottlebrush and a common fig: trees that grow in Kuwait. For
real-size Kuwait's medians, roundabouts and gardens also a Canary Island date palm, and three
shrubs: a Chinese hibiscus, a golden dewberry (duranta, the clipped hedges of the medians) and a
rosemary willow (standing in for the conocarpus hedges: there's no conocarpus, ghaf or sidr model
on Sketchfab under a licence we can use).

What we changed: every part of each model joined into one mesh with one material, its pictures
packed into one atlas (WebP) and made smaller, the mesh simplified into two levels of detail
(about 2–12k and 0.5–4.5k triangles, from 4k–170k), leaf stalks and seed capsules left out; the
files are meshopt-compressed. From 3–14 MB a model to 0.06–0.44 MB (5.0 MB in all).

### Rebuilding them

1. Download each model's GLB from its Sketchfab page (the uids are in the tool; a Sketchfab account
   is needed) into one folder, named `<uid>.glb`. Never commit the raw downloads.
2. From the repository root, run `node tools/build-trees.mjs /path/to/that/folder`.

## Props (`public/assets/props/`)

Twenty-two models by different authors, downloaded from Sketchfab, all licensed under **CC BY 4.0**
(<https://creativecommons.org/licenses/by/4.0/>): credit is required, and it's given file by file in
[`public/assets/props/CREDITS.md`](public/assets/props/CREDITS.md) (and in the README). The small
things of Kuwait's desert and streets: dried-up scrub and dry grass, three scanned desert rocks, two
dromedaries, a black-and-white Bedouin tent (bait al-sha'ar), a generator, gas cylinders, old tyres,
white plastic chairs, a concrete jersey barrier, a split-AC condenser, a ribbed white rooftop water
tank, a satellite dish, a green municipal dumpster and a traffic cone; for real-size Kuwait's
streets and shore also a park bench, a bus shelter, a beach umbrella and a small fishing boat. None carries a real brand
(the dumpster's one stencilled mark is painted out). `flag-kuwait.png` in the same folder is ours.

What we changed: each model's parts joined into one mesh with one material, its pictures packed
into one atlas (WebP, 256–1024 px) and made smaller, the mesh simplified into two levels of detail
(12–4,000 and 12–1,200 triangles), things in the file we don't use left out (the second tank, the
AC's fan grille and feet, all but one pile of tyres); the files are meshopt-compressed. From
0.5–15 MB a model to 22–130 KB (1.3 MB in all).

In the game (`src/world/env/Props.ts`), every builder that draws one of these things in plain shapes
also writes it down (`Kit.prop`); close by, the model is drawn there instead (instanced, two levels
of detail, out to 60–260 m by kind; on phones about half as far and without shadows).

In real-size Kuwait (`src/world/real/flora/`) the trees and props are planted tile by tile in a
worker from the map: palms on the raised medians and round the roundabouts, along the town's main
roads, in the yards, courtyards, parks and farms, scrub, dry grass and rocks in the open desert,
tyres and gas cylinders at the workshops, chairs at the diwaniyas and cafes, bus shelters at the
bus stops, dumpsters at the corners, cones and barriers at road works, umbrellas on the beaches
and boats off them, and the tanks, AC units and dishes on the roofs. Close by each is drawn as
its model (instanced, two levels of detail); beyond, out to 1.5 km for the big palms, as an
impostor (pictures of the model baked when the game starts, on crossed cards).

### Rebuilding them

1. Download each model's GLB from its Sketchfab page (the uids are in the tool; a Sketchfab account
   is needed) into one folder, named `<uid>.glb`. Never commit the raw downloads.
2. From the repository root, run `node tools/build-props.mjs /path/to/that/folder` (add names, e.g.
   `camel dish`, to rebuild only those; CREDITS.md is written only when all are built).

## Vehicles (`public/assets/vehicles/`)

`cybertruck.glb`: "Tesla Cybertruck" by Lexyc16, downloaded from Sketchfab, licensed under
**CC BY 4.0** (<https://creativecommons.org/licenses/by/4.0/>): credit is required, and it's given
in [`public/assets/vehicles/CREDITS.md`](public/assets/vehicles/CREDITS.md) (and in the README).
About 8,000 triangles, no textures.

What we changed: the model scaled to the real truck's length (5.68 m; its wheelbase then comes out
at 3.67 m, 3.6 % short of the real 3.81), turned into the game's vehicle frame (front +z, wheels on
y = 0, +x the left) and centred; its meshes joined by material into named parts (steel, glass,
gloss, trim, front lamps, rear lamps, tyre, rim), one wheel kept (the four are the same) in its own
frame, with where the four go written in the file; meshopt-compressed (407 KB to 48 KB). In the game
(`src/world/traffic/cybertruck.ts`) the driver's door is cut out of the body by its panel seams and
hinged, the opening lined, and a cabin built inside (seats, dashboard, the squared-off wheel).

### Rebuilding it

1. Download the model's GLB from its Sketchfab page (a Sketchfab account is needed) into a folder,
   named `f12e67159f75486bb21213e573520612.glb`. Never commit the raw download.
2. From the repository root, run `node tools/build-vehicles.mjs /path/to/that/folder`.

### The full-size SUVs (`lc300.glb`, `qx80.glb`, `lx700h.glb`): non-commercial only

Made from three models by [Ddiaz Design](https://sketchfab.com/ddiaz-design) on Sketchfab, each
licensed under **CC BY-NC-SA 4.0** (<https://creativecommons.org/licenses/by-nc-sa/4.0/>):
**non-commercial use only**, credit required, and what's made from them shared under the same
licence. Our modified copies (these three files) are shared under CC BY-NC-SA 4.0. If the game is
ever sold, carries ads or earns money any other way, they have to come out. The credit lines are in
[`public/assets/vehicles/CREDITS.md`](public/assets/vehicles/CREDITS.md) and the README.

- `lc300.glb`: "2022 Toyota Land Cruiser 300 VX.R" (<https://sketchfab.com/3d-models/3dfcd7904cdb4e52afa3ce59fa59e1a5>)
- `qx80.glb`: "2021 Infiniti QX80" (<https://sketchfab.com/3d-models/ed9cdb2c7fc04459bd51e316b7928fb5>)
- `lx700h.glb`: "2025 Lexus LX700h" (<https://sketchfab.com/3d-models/1dd2df7c68e74ca3a3ea83fb6c4bd1a2>)

What we changed (`tools/build-model-cars.mjs`, the rules for each model's parts in
`tools/model-cars/cars.mjs`): each model scaled to the real car's length and put in the game's
vehicle frame; the makers' badges, logos and lettering taken out (their own meshes, and the loose
pieces of chrome in boxes round the grille's, the tailgate's, the steering wheel's and the wheels'
badges; one badge surround that's part of the grille made plain black); the models' pictures not
used at all (every corner coloured from its material, and the cabin's colours sampled from its
pictures), so no logo printed in a picture is shown; the engine, suspension, brakes and every face
not seen from outside or from the seats left out; each face told what it is for the game's car
material (paint, glass, chrome, the cabin, and the lamps: two headlamps, running lights, tail and
brake lamps, reversing lamps, indicators); the driver's door, one wheel (the front left, in its own
frame) and the steering wheel (in its own frame) made separate; simplified with meshoptimizer to
about 38,000 triangles for the near body (plus 5,000 for the door, 1,600 the steering wheel and 1,800
a wheel), about 11,000 and 3,500 for the cheaper bodies further off; meshopt-compressed: about
510 KB, 470 KB and 680 KB (from 17.7, 30.8 and 17.5 MB). In the game (`src/world/traffic/modelCars.ts`)
the door hinges at its front edge, the driver sits on the left with hands on the wheel, made-up
number plates go on, and the traffic and car parks use the same file's three levels.

### Rebuilding them

1. Download each model's GLB from its Sketchfab page (a Sketchfab account is needed) into one
   folder, named `<uid>.glb` (the uids above). Never commit the raw downloads.
2. From the repository root, run `node tools/build-model-cars.mjs /path/to/that/folder` (add names,
   e.g. `qx80`, to rebuild only those).

## Road signs (`public/assets/signs/`)

`road-signs.webp`: Kuwait's road signs, drawn from the SVGs in Wikimedia Commons'
[Category:SVG road signs in Kuwait](https://commons.wikimedia.org/wiki/Category:SVG_road_signs_in_Kuwait),
each file public domain (Kuwait's own signs, from its 1988 Traffic Signs Manual), CC0, or (the
filling-station sign) **CC BY-SA 4.0**: given file by file in
[`public/assets/signs/CREDITS.md`](public/assets/signs/CREDITS.md) (and in the README). Only the signs
the game puts up are used.

What we changed: each SVG drawn at 120 px on its longer side, over the grey of a sign's back plate,
into one strip 2048 px wide (WebP). In the game (`src/world/kit/Kit.ts`, `roadSign`) the strip is laid
along the bottom of the Kit's own sign picture, so the road signs draw with every other board; each
is cut to its real shape (disc, triangle, octagon, plate) and real size, with a grey metal back.
Where each sign is in the strip is in `src/world/kit/roadSignAtlas.ts`, written by the tool.

### Rebuilding it

1. Download the SVGs named in `tools/build-signs.mjs` from Commons into one folder, keeping their
   names (spaces as `_`). Never commit the raw downloads.
2. From the repository root, run `node tools/build-signs.mjs /path/to/that/folder` (it draws them in
   Chromium, through Playwright).

## Sound loops (`public/assets/audio/`)

Four short loops cut from field recordings on Freesound, each released under **CC0 1.0**
(<https://creativecommons.org/publicdomain/zero/1.0/>), credited file by file in
[`public/assets/audio/CREDITS.md`](public/assets/audio/CREDITS.md) (and in the README): the talk
in Doha's Souq Waqif (for Souq Al-Mubarakiya), steaks sizzling on a grill, waves lapping at a
concrete pier (for the Gulf Road seawall) and a small fire crackling (the camps' fire pits). Each
is mono, 14–29 s, as Opus in Ogg (36 kbps) and AAC in MP4 (48 kbps, for Safari): 870 KB in all.
Everything else the soundscape plays (wind, traffic, the city's hum, generators) is synthesised.

### Rebuilding them

1. Download each recording's preview (`https://cdn.freesound.org/previews/<first 3 digits of the
   id>/<id>_<user id>-hq.mp3`, linked from its page; no account needed) into one folder as `<id>.mp3`.
2. From the repository root, run `node tools/build-audio.mjs /path/to/that/folder` (needs ffmpeg
   with libopus). The cut points are in the tool.

## Rules for new assets

- CC0 first. Anything else needs its licence checked and written here before it is committed.
- Never commit raw files from paid or restricted sources (for example Mixamo downloads), and nothing
  taken from another game or its mods.

## Mixamo clips (removed)

The game no longer uses any Mixamo animation: the last three (the jab, cross and hook punches) and
`mixamo.glb` were removed. Punches are now made from the arm's bones in code, because the Unreal
sample has no punches. The old built-in clips in `animations.glb` were removed too; the file now
holds only the skeleton and its T-pose, which the converters in `tools/` read.

## Unreal mannequin (`public/assets/characters/body-mannequin.glb`)

The orange **UEFN Mannequin** from the same Game Animation Sample: its mesh (`UEFN_Mannequin.fbx`,
export step `meshes`) and texture (`T_UEFN_Mannequin_D` and `_N`, step `look`, shrunk to 1024 px
JPEG by `tools/unreal/shrink-look.ps1`), moved onto the game's skeleton by
`tools/build-mannequin.mjs` (`npm run mannequin`). It's the player's default body. The same licence
question as the clips below applies.

## Unreal Game Animation Sample clips (`public/assets/characters/ue/`)

Motion-capture animations from Epic Games' **Game Animation Sample** (Fab), exported from the
project owner's copy with `tools/unreal/export_gasp.py` and moved onto the game's skeleton with
`tools/import-ue.mjs`. Which clips go in which file is in `tools/unreal/groups.json`
(`locomotion`, `crouch`, `jump`, `traversal`). Only the converted clips are committed; the
Unreal project and its raw export (`unreal-sample/`) are git-ignored.

**Licence: to check before the game ships.** Fab content made by Epic comes under the Unreal Engine
EULA / Fab licence, which is written for use in Unreal Engine projects. Whether these clips may be
used in a game made with another engine, and published in a public repository and website as they
are now, isn't settled. Check the licence shown on the sample's Fab page (or ask Epic) before the
game ships, and before making the repository or site more widely known.



`public/assets/props/flag-kuwait.png` is the flag of Kuwait, taken from the texture in the
`Flag.fbx` model supplied for this project (made in Blender) and turned upright. The model's
cloth and wind simulation doesn't export to FBX, so the flag waves with the game's own cloth
physics (`src/playground/world/flag.ts`) instead. The `.fbx` itself isn't committed.

## Kuwait map (`public/assets/maps/`)

- **The coastline** is traced from Sentinel-2 cloudless 2016 by EOX IT Services GmbH
  (https://cloudless.eox.at), "Contains modified Copernicus Sentinel data 2016 & 2017", licence
  **CC BY 4.0**. The picture itself isn't shipped or shown; only the coast traced from it is
  (`tools/kuwait/build_kuwait.py`).
  - **Before release:** credit EOX in the game's credits, and confirm the commercial use with EOX.
- **`assets-src/maps/borders.json`:** cut from Natural Earth's 1:10m countries (public domain).
- **`kuwait.bin` and `kuwait.json`:** built from the two above, then Kuwait City's coast blended in
  (`tools/kuwait/build_city.py`; `assets-src/maps/kuwait-base.*` are the map before that).
- **Kuwait City (`city.json`, and its coast in `kuwait.bin`):** from **OpenStreetMap** data,
  © OpenStreetMap contributors, licence **ODbL 1.0** (https://www.openstreetmap.org/copyright):
  roads, the coastline and landmark positions, fetched 2026-12-19 through the Overpass API
  (`assets-src/maps/osm-kuwait-city.json`) and built by `tools/kuwait/build_city.py`.
  - **Before release:** show "© OpenStreetMap contributors" in the game's credits. `city.json` is a
    database derived from OSM, so under ODbL it must stay available under ODbL too (it's in this
    repository).
- **Real-size Kuwait (`public/assets/real/`: the street tiles, `index.json`, `terrain.bin`,
  `overview.bin`):** from **OpenStreetMap** data, © OpenStreetMap contributors, licence **ODbL 1.0**:
  the roads (HOT's export of 2026-11-03, `assets-src/maps/real/hotosm_kwt_roads_osm_gpkg.zip`), and
  the coastline, land use and road tags fetched through the Overpass API on 2026-12-20 (the other
  files in `assets-src/maps/real/`, see its `README.md`); built by `tools/kuwait/build_streets.py`.
  The land borders are Natural Earth's (public domain). The heights are made up to look like Kuwait's
  (no elevation data is used). The tiles are a database derived from OSM: under ODbL they stay
  available under ODbL (they're in this repository), and the game's credits must show
  "© OpenStreetMap contributors".
- **Real-size Kuwait's land cover (`public/assets/real/cover/`):** from **ESA WorldCover 2021 v200**
  (10 m), "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed
  by ESA WorldCover consortium", licence **CC BY 4.0** (https://esa-worldcover.org/en/data-access),
  combined with OpenStreetMap's land use, parking, parks, pitches, pedestrian areas, buildings and
  roads (© OpenStreetMap contributors, ODbL 1.0); built by `tools/kuwait/build_cover.py`, which
  downloads the four WorldCover tiles over Kuwait itself (not committed). The game's credits must
  show both lines. (Satellite imagery was only looked at to check the result; none of it is used.)
- **Real-size Kuwait's buildings (`public/assets/real/buildings/`):** OpenStreetMap's building
  outlines, land use and places (© OpenStreetMap contributors, ODbL 1.0, as above), and buildings
  generated where OSM maps none, but only where **ESA WorldCover 2021** (10 m land cover, v200,
  licence **CC BY 4.0**, https://esa-worldcover.org) says the land is built on (farms: built on or
  green): "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed
  by ESA WorldCover consortium"; and, for the suburbs built since 2021, the **2024 land cover by Impact
  Observatory** ("Esri 10m Annual Land Use Land Cover", Impact Observatory, Microsoft and Esri,
  licence **CC BY 4.0**). Built by `tools/kuwait/build_buildings.py`, which downloads the four
  WorldCover tiles and the two land-cover zones Kuwait is in from their open buckets into
  `assets-src/maps/.cache/worldcover/` (not committed) the first time it runs; nothing of either is
  shipped, only where generated lots went. The service lanes the lots keep clear of are HOT's export's `highway=service`.
  - **Before release:** credit both in the game's credits.

- **Real-size Kuwait's infrastructure (`public/assets/real/infra/`):** the power lines, substations,
  power stations, pipelines, oil wells, tanks, flares and farm plots are placed from OpenStreetMap data
  (© OpenStreetMap contributors, ODbL 1.0, as above: `assets-src/maps/real/osm-infra.json.gz` and the
  farmland in `osm-landuse.json.gz`), by `tools/kuwait/build_infra.py`; the models are made in code
  (`src/world/real/infra/parts.ts`). The Nuwaiseeb border post's canopies are where OSM maps them.
  - **Before release:** covered by the same "© OpenStreetMap contributors" credit.

## Sand texture (`public/assets/textures/sand/`)

- **What:** `sand-color.jpg` and `sand-normal.jpg`, from Quixel Megascans' "Bright Desert Sand"
  (id `sjzkfega`, a 2 × 2 m scan), downloaded from Fab.
- **Licence:** Fab's licence for Megascans. **To check before the game ships:** that it allows
  use in a web game that isn't made with Unreal Engine.
- **Changes:** shrunk from 8K to 2K with `tools/textures/shrink.ps1`. The normal map is
  OpenGL-style already (checked with `tools/textures/normal-convention.ps1`), so it's used as it is.
- **Raw download:** `assets-src/sand/`, not committed.

## Road texture (`public/assets/textures/road/`)

- **What:** `asphalt.jpg` and `asphalt-normal.jpg` (1024 px; `-512` copies for phones), made from
  **"Asphalt 015"** by **ambientCG** (Lennart Demes), <https://ambientcg.com/a/Asphalt015>, the
  1K-JPG download (a photogrammetry scan of road asphalt).
- **Licence:** **CC0 1.0** (public domain; credit not required, but we give it).
- **Changes:** packed by `tools/textures/pack-asphalt.py`: `asphalt.jpg` holds the photo's
  brightness (R), its height map high-passed (G) and a tileable soft noise of our own (B);
  `asphalt-normal.jpg` is the scan's OpenGL-style normal map (checked against its height map, as
  `tools/textures/normal-convention.ps1` does), as it is. Used by `src/world/kuwait/roadLook.ts` for every road in the game.
- **Raw download:** not committed (`python3 tools/textures/pack-asphalt.py <unzipped folder> Asphalt015 <out>`).

## Water textures (`public/assets/textures/water/`)

- **What:** `water-normal.png`, `foam-noise.png` and `caustics.png`, from the Unity package
  "ShoreLine – Stylized Water for URP" by HardArtcore (`HAW_Normal`, `HAW_FoamNoise`,
  `HAW_Caustics`). The sea's shader in `src/world/kuwait/water.ts` is a WebGL rewrite of the
  package's HLSL water (its Gerstner waves, ripples, foam, shore bands, caustics and "Tropical"
  colours), with light absorption added for the shallows.
- **Licence:** the Unity Asset Store's licence. **To check before the game ships:** that it
  allows the textures and the rewritten shader in a game not made with Unity.
- **Changes:** none to the textures.
- **Raw package:** `assets-src/*.unitypackage`, unpacked to `assets-src/water-unity/`, not
  committed.


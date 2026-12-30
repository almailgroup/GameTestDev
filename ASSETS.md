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

## People (`public/assets/characters/people/`)

The people out in the street: bodies, faces, hair, clothes and headwear, made by `tools/people/`.
Who made what, with links and licences (all **CC0** or **CC BY**), is in
[`CREDITS.md`](public/assets/characters/people/CREDITS.md) beside the files. In short:

- **Bodies, faces, skins and much of the everyday clothing** are from **MakeHuman**
  (<https://static.makehumancommunity.org>): its base mesh, targets and skin weights as shipped in the
  MPFB extension, and the MakeHuman Community's asset packs. MakeHuman's asset licence is CC0; the
  single pieces from the CC BY packs are credited one by one. (The Debian/Ubuntu package of the same
  data is marked AGPL, so it isn't used.)
- **All hair and beards** are grown here, in the game itself: lock by lock on each person's own head, from a page of numbers
  a style (`src/engine/character/people/cuts.ts`, `groom.ts`; what hangs, `falls.ts`). Nothing of them is downloaded. What
  the kit is made of must say CC0 or CC BY in every file that says anything (`mh.licence`), or the build stops.
- **The clothes' pictures** are painted by `tools/people/paint.py` as the kit is packed, over what each garment was made
  with: folds, creases, seams, stitches and wear are worked out there, by what kind of garment it is; the cloth's grain is
  from two CC0 photographs, ambientCG's "Fabric 001" and Poly Haven's "Denim Fabric". `paint_skin.py` does the same for
  faces, hands and the dishdasha. A computer fetches each garment's own in full (`fine/`) when somebody near first wears it.
- **The wrapped hijab** is a Sketchfab model under CC BY 4.0, by witmerad; the one wound twice round the neck, the pinned
  one and the shayla are made here (`gulf.py`).
- **The dishdasha, ghutra and agal, abaya, shalwar kameez, saree, long dress, loose trousers, niqab, gahfiya,
  sandals, hi-vis vest and hard hat** are made here: cut in code and hung on the bodies by Blender's cloth simulation.
  The dishdasha is made as a tailor would (`tools/people/tailor.py`): a flat pattern (front, back, sleeves,
  cuffs, collar) sewn together and dropped on the man by a cloth solver of our own (`drape.py`), whose pieces
  are also its places in its picture, so the weave runs with the cloth and every part is at one scale.
  Last, as the kit is packed, its back is laid in under the ghutra and its cuffs clear of the hands
  (`tailor.finish`). The ghutra is a square folded corner to corner, laid over the head, held where the agal
  sits and let fall (`headcloth.py`); its picture is the cloth laid flat, so a shemagh's checks (drawn by the
  shader) run with the threads into every fold.
- **The second wave's clothes**: made here are the bisht, the open abaya, the abaya worn from the head, the shayla, the
  pinned hijab (`gulf.py`), the long skirt, blouse and hood, the belt, the ghutra's pressed peak and the gahfiya's worked
  rim. The trousers, loose jeans, tucked and open shirts, cardigan, laced shoes, loafers and slip-ons are MakeHuman
  Community pieces, CC BY, each credited in `CREDITS.md`, re-cut, thinned and given new pictures (`cuts.py`, `shoes.py`).
  Work clothes, the tracksuit and the kurta (`work.py`) are cut like another piece, point for point, and have only a small picture of
  their own: the kit writes them as `like` and a place in the pictures. No maker's marks and no real company's colours.

The files: `people.bin` (every mesh, three levels of detail) and `people-lite.bin` (phones: without
the nearest), `people-own.bin` and `people-own-more.bin` (phones: what the player comes in, whole, and the rest of the
menu's wardrobe for when he changes), three pictures the clothes share, `colour` (light and dark only: they're dyed), `normal` and
`mask` (`-half` for phones), two of the skin's, `skin` (faces, hands, feet, eyes, and where hair grows) and
`skin-normal`, and `robe`, the dishdasha's own at 0.8 mm a texel (1.6 on a phone): one grey picture of three, one above the
other, the bumps across, the bumps down and the shade. The weave, the fuzz and the sheen of each cloth
are worked out as it's drawn (`fabric.ts`, `material.ts`), from no picture, and so are pores and single
hairs (`skin.ts`).
The numbers in the .bin files are no finer than can be seen (`squeeze.py`: places to a tenth of a millimetre or half that,
facings in two bytes, places in a picture to a quarter of a texel) and stand in the order that packs best. What comes over
the line for people is held by `tests/people.test.ts`: under 5.5 MB on a computer, 1.6 MB on a phone.
`src/engine/character/people/` reads them (`kit.ts`), puts a person together (`build.ts`), colours them
(`material.ts`) and decides who wears what (`look.ts`: the outfits, colours and the mix per kind of
place are plain tables there). `people.html` (with `npm run dev`) is a line-up of all of them.

The player's own body wears it too: the outfit `PLAYER_WEARS` in `src/engine/character/people/player.ts`
names, a dishdasha. `?player=suit` (or `abaya` and so on, the names in `look.ts`; `mannequin` for the
orange mannequin) tries another. (A phone asked for one that isn't in the menu's wardrobe fetches the whole
`people.bin` rather than the lighter one, as the player is always seen close.)

### Rebuilding them

1. A Python 3.13 environment with `pip install bpy numpy scipy pillow meshoptimizer`.
2. Download once and keep (the MakeHuman site asks bots not to fetch its packs over and over):
   MPFB (<https://extensions.blender.org/add-ons/mpfb/>), unzipped; these packs from
   <https://static.makehumancommunity.org/assets/assetpacks.html>, each unzipped in a folder of its own:
   system assets, shirts 01 and 02, pants 02, shoes 01 and 02, suits 01, skins 02;
   and the two Sketchfab models as `<folder>/<model id>/model.glb`.
3. `node tools/people/export-rig.mjs rig.json`, `python tools/people/unpack_models.py <folder>/*`, then
   `python tools/people/build.py --mpfb ... --packs ... --sketchfab ... --rig rig.json --cache ...`
   (the cloth takes a quarter of an hour the first time, four minutes of it the dishdasha's; `--only NAME`
   makes single pieces again).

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
(the dumpster's one stencilled mark is painted out). `flag-kuwait.png` in the same folder is ours,
and so are the streets' litter bin, electricity cabinet, planter, bollard, charity water cooler, builder's
skip, tree pit, end-of-road board, advert panels (`mupi-*`) and hoardings (`billboard-*`), made by
`tools/build-street-props.mjs`; what they advertise doesn't exist.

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

Every vehicle the game draws (the traffic, the parked cars, the ones you drive) is made from a model
published on Sketchfab and listed in the **vehicle catalog**, `src/world/traffic/catalog.json`: its
files, its credit and licence, its kind (`category`: suv, luxury_suv, pickup, sedan, hatchback,
coupe, van, taxi, bus, truck, motorbike), how common it is in its kind (`weight`), whether the traffic
may paint it other colours (`recolour`), the real vehicle's numbers (power, torque, mass, wheelbase,
gearbox, 0–100 km/h, top speed, which wheels drive, its suspension's kind) and what the build
measured (size, wheels, the steering wheel, whether the driver's door opens). Nothing in the game
names a model: the traffic picks a kind by the road's mix (`MIX` in `src/world/traffic/catalog.ts`:
buses and lorries only on main roads and highways; a kind with no model gives its share to the
others), then a model of that kind by weight; the car parks, camps and yards ask for a kind or a mix,
and so do the fuel stations' pumps and bays, the bus station's bays and the outskirts' farm and lorry
spots (`src/world/real/bayCars.ts`; a bus or lorry bay stays empty while the catalog has no bus or
lorry). Each traffic car crashes with its real mass (the kind's `mass`, read by `crash.ts`).
The game calls each by its kind ("full-size SUV"), never its maker's name. The winter camps' dune
buggy and quad bike are made in code (`src/world/traffic/sandCars.ts`), after no maker's.

The licences: each model's is in the catalog and in
[`public/assets/vehicles/CREDITS.md`](public/assets/vehicles/CREDITS.md) (written from the catalog,
with the credit line and what was changed). **Most are CC BY-NC-SA 4.0 or CC BY-NC 4.0:
non-commercial use only.** If the game is ever sold, carries ads or earns money any other way, they
have to come out. Our changed copies of the ShareAlike ones are shared under the same licence.
Several of these models are described by their author as based on game models (Need for Speed and
others); their Sketchfab licence is what we rely on.

### Each vehicle's files

- `<id>.glb`: what you drive and the few close by: the model's own materials and pictures (WebP,
  at most 2048 px; the badges printed in them painted over), the glass see-through, the whole cabin;
  pieces `near.body` (up to about 200,000 triangles), `near.door` (the driver's door, if the model's
  is a piece of its own: otherwise you get in without opening one), `near.steer` (the steering wheel,
  if found: otherwise one is drawn), `near.wheel` (the front left wheel, used for all four). Its
  materials say which are glass, paint and lamps (and which lamp: head, running, tail, brake,
  reversing, indicators), so the game lights and repaints them.
- `<id>.phone.glb`: the same for phones, about 60,000 triangles and 512 px pictures.
- `<id>.lods.glb`: the traffic's and the car parks': three bodies coloured by corner, about 30,000,
  10,000 and 3,000 triangles (each face told what it is: paint, glass, chrome, lamps), a few hundred
  KB each. A model's car isn't drawn anywhere until this file is in. Only the models in play are
  fetched and held (`src/world/traffic/carPool.ts`: a dozen of the catalog on a phone, eighteen on a
  computer, another coming in every minute or stretch of road in place of one that's been in
  longest), so the catalog can grow without the game's start, its memory or its draw calls growing
  with it; `?cars=all` on the game's address holds every model at once, to compare.

The small pictures in the phone's car app (`public/assets/phone/cars/<id>.webp`, a few KB each, and
`own.json`, the makers' own colours) are taken of these same models by `tools/build-car-pictures.mjs`,
so each has its model's author and licence, as in `CREDITS.md`. A car without one shows a drawn icon.

The Cybertruck (`cybertruck.glb`, CC BY 4.0, by Lexyc16) is built by its own tool,
`tools/build-vehicles.mjs`: it has no cabin, so the game cuts its door out and builds one inside it
(`src/world/traffic/cybertruck.ts`).

### Adding a vehicle

1. Find a model on Sketchfab whose licence lets a changed copy be shared (CC0, CC BY, CC BY-SA,
   CC BY-NC, CC BY-NC-SA; not Sketchfab's Standard or Editorial, and not NoDerivatives: the tool
   refuses those).
2. Put your Sketchfab API token in the `SKETCHFAB_TOKEN` environment variable (never in a file:
   `export SKETCHFAB_TOKEN=...` in your shell), then from the repository root run

   ```
   node tools/build-model-cars.mjs add <the model's Sketchfab link or uid> [--category suv] [--id name] [--weight 1]
   ```

   It reads the model's page (name, tags, categories, description, licence, author), downloads it
   (cached in `~/.cache/model-cars/`, never committed), finds its parts (wheels: four round pieces
   at the corners; the steering wheel: a ring in front of the driver's seat; the driver's door: the
   front left one, if it's a piece of its own; glass, paint and lamps by their materials, colours and
   places), puts it in the game's frame at its real length, takes the badges out, works out its kind
   from its page's words and its shape (its length and height, how many wheels, the roof's line: a
   pickup's cab and open bed, a van's long flat roof), looks its real numbers up (the table in
   `tools/model-cars/specs.mjs`; a kind's typical ones if it doesn't know the model), writes the
   three files and adds it to the catalog and to CREDITS.md. `--category` overrides the kind it
   works out. A model already downloaded: `add --file model.glb --meta page.json` (the page's JSON
   from `https://api.sketchfab.com/v3/models/<uid>`).
3. Look at it: `cars.html?kind=<id>&rig=1` (`&az=150` turns round it, `&in=1` sits in the driver's
   seat). A badge it missed: add a box for it in `tools/model-cars/cars.mjs` (`TWEAKS`, by the
   model's uid) and run `node tools/build-model-cars.mjs rebuild <id> --raw <folder of downloads>`.
   Either way, then run `npm run car-measures`: it writes down where each car's door, handles, lamps and
   plates are (`src/world/traffic/measured.ts`), so the game needn't work them out as you drive past one.

Other commands: `rebuild [ids]` builds the catalog's models again from their downloads,
`classify --meta page.json` says what kind a page reads as, `credits` writes CREDITS.md again.

### Number plates (`src/world/traffic/plateArt.ts`, `plates.ts`)

Kuwait's plates, drawn in code after the Ministry of Interior's own pictures of the ones in use
(<https://www.moi.gov.kw/gdt/plate>, General Traffic Department) and photographs of real ones: the
layouts, the colours (black on white for private cars, on yellow for public transport), the codes and
the sizes (335 × 155, 520 × 110 and 325 × 83 mm). None of those pictures is in the game: the digits
are our own strokes, "دولة الكويت" is set in **Noto Naskh Arabic Bold** (© The Noto Project Authors,
SIL Open Font License 1.1) and the long plate's KUWAIT in **Liberation Sans Bold** (© Red Hat, Inc.,
SIL Open Font License 1.1), both as outlines. The numbers are random; one that matches a real car's is
chance.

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

### The real-size world's

`sign-fields.webp` (1024 × 1024, lossless WebP, 80 KB) holds the signs the real-size world puts up as
distance fields: not a sign's colours but, in each channel, how far a point is inside its red, its black
or its ground's colour, so that its edges stay sharp however near you are (`src/world/real/roadside/`:
`signMaterial.ts` draws them, `signArt.ts`, written by the tool, says where each is and how big the real
one is). From Commons' own 480 px drawings of the same SVGs; public domain and CC0 ones only. To rebuild
it: save each file named in `tools/build_sign_fields.py` from
`https://commons.wikimedia.org/w/thumb.php?f=<file>&w=480` into one folder, then
`python3 tools/build_sign_fields.py /path/to/that/folder` (needs numpy and Pillow).

`fonts/`: the letters of the overhead signs and the street name plates, Almarai Bold (Arabic) and
Overpass Bold (Latin), both SIL Open Font License 1.1 (credited in the same CREDITS.md, their licences
beside them). The overhead signs, plates and cameras themselves are built by the game
(`signParts.ts`), from looking at photographs of Kuwait's; no photograph is in them.

## The phone's lettering (`public/assets/phone/`)

`figtree-latin.woff2` (English and numbers) and `readex-pro-arabic.woff2` (Arabic): Figtree, © The Figtree
Project Authors, and Readex Pro, © The Readex Project Authors, both variable fonts under the
**SIL Open Font License 1.1** (<https://openfontlicense.org>), as packed by Fontsource, unchanged; the
licences are beside them. The phone itself, its icons, its wallpapers and everything else on its screen are
drawn by the game (`src/engine/phone/`); it's no maker's phone.

## Sound loops (`public/assets/audio/`)

Four short loops cut from field recordings on Freesound, each released under **CC0 1.0**
(<https://creativecommons.org/publicdomain/zero/1.0/>), credited file by file in
[`public/assets/audio/CREDITS.md`](public/assets/audio/CREDITS.md) (and in the README): the talk
in Doha's Souq Waqif (for Souq Al-Mubarakiya), steaks sizzling on a grill, waves lapping at a
concrete pier (for the Gulf Road seawall) and a small fire crackling (the camps' fire pits). Each
is mono, 14–29 s, as Opus in Ogg (36 kbps) and AAC in MP4 (48 kbps, for Safari): 870 KB in all.
Everything else the soundscape plays (wind, traffic, the city's hum, generators, fishing (the reel, the line, the float), and all of Terminal 2: its murmur, chimes, calls and moving stairs) is synthesised.

The air force's jets (`jet`, `bomber`, `cockpit`: 36 s, 11 s and 9 s of loops and moments, 0.9 MB in all, both kinds; fetched the first
time one can be heard) are cut from eight more CC0 recordings, by `python3 tools/audio/build.py DIR jets`: an F-16 idling, an F-4 with its
power on, an F-15 taking off, a Eurofighter's crackle, a burner lighting, a sonic boom, a B-52 going over and a jet from inside.
`src/engine/audio/jetPath.ts` works out where each was when what's heard now left it; `JetSound.ts` plays them, `OwnJet.ts` the one you fly.

The phone's radio (`radio-*.mp3`, 13 MB in all, each fetched only while it's played) is ten pieces from
OpenGameArt, all **CC0 1.0**, credited one by one in the same CREDITS.md.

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
Unreal project and its raw export (`unreal-sample/`) are git-ignored. The sample's retargeter left
the feet behind the body by a twenty-fourth of the way gone; `tools/unreal/legs.mjs` put them back
(in the files here, and in any clip imported again), and left out the last frame, that the export had twice.

Which of them people in the street use for sitting down, getting up and standing about, and which are left
out and why, is in [`docs/people-gait.md`](docs/people-gait.md).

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
- **The streets as a net for finding the way (`public/assets/real/drive.bin`):** derived from those
  same tiles (so from **OpenStreetMap** data, © OpenStreetMap contributors, **ODbL 1.0**, as above) by
  `tools/build-drive-graph.mjs`; run it again whenever the tiles are rebuilt.
- **Real-size Kuwait's land cover (`public/assets/real/cover/`):** from **ESA WorldCover 2021 v200**
  (10 m), "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed
  by ESA WorldCover consortium", licence **CC BY 4.0** (https://esa-worldcover.org/en/data-access),
  combined with OpenStreetMap's land use, parking, parks, pitches, pedestrian areas, buildings and
  roads (© OpenStreetMap contributors, ODbL 1.0); built by `tools/kuwait/build_cover.py`, which
  downloads the four WorldCover tiles over Kuwait itself (not committed). The game's credits must
  show both lines. (Satellite imagery was only looked at to check the result; none of it is used.)
- **Kuwait International Airport (`public/assets/real/airfield.bin`, `src/world/real/airfield/*.json`,
  source `assets-src/maps/real/osm-airport.json.gz`):** OpenStreetMap's runways, taxiways, aprons and
  buildings (© OpenStreetMap contributors, ODbL 1.0, as above); built by `tools/kuwait/build_airport.py`.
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
  Which homes are villas and which blocks of flats, and how high, is decided street block by street block
  (`tools/kuwait/housing.py`) from: the **Global Human Settlement Layer** of the European Commission's Joint
  Research Centre, licence **CC BY 4.0**, (c) European Union (https://human-settlement.emergency.copernicus.eu):
  "Pesaresi M., Politis P. (2023): GHS-BUILT-H R2023A - GHS building height, derived from AW3D30, SRTM30, and
  Sentinel2 composite (2018). doi:10.2905/85005901-3A49-48DD-9D19-6261354F56FE" (100 m) and "Pesaresi M.,
  Politis P. (2023): GHS-BUILT-S R2023A - GHS built-up surface grid, derived from Sentinel2 composite and
  Landsat, multitemporal (1975-2030). doi:10.2905/9F06F36F-4B11-47EC-ABB0-4F8B7B1D72EA" (10 m, 2018), changed:
  read over each street block and building, none of the rasters shipped (both downloaded into
  `assets-src/maps/.cache/ghsl/`); OpenStreetMap's suburbs and blocks (`osm-blocks.json.gz`, ODbL 1.0, as
  above); and `assets-src/maps/real/housing.json`, facts about which suburbs and blocks have investment
  housing, each with the page it was looked up on (no text or tables copied). Satellite pictures (Esri World
  Imagery) were only looked at to check the result; none of them is used or shipped.
  - **Before release:** credit all three (ESA WorldCover, Impact Observatory, GHSL) in the game's credits.

- **Real-size Kuwait's infrastructure (`public/assets/real/infra/`):** the power lines, substations,
  power stations, pipelines, oil wells, tanks, flares and farm plots are placed from OpenStreetMap data
  (© OpenStreetMap contributors, ODbL 1.0, as above: `assets-src/maps/real/osm-infra.json.gz` and the
  farmland in `osm-landuse.json.gz`), by `tools/kuwait/build_infra.py`; the models are made in code
  (`src/world/real/infra/parts.ts`). The Nuwaiseeb border post's canopies are where OSM maps them.
  - **Before release:** covered by the same "© OpenStreetMap contributors" credit.

## The logo (`public/assets/ui/logo.webp`, `icon.png`, `favicon.png`)

- The game's official logo, given by the project's owner (`assets-src/logo/nation965.webp`); the three sizes are made by
  `tools/build-logo.py`.

## The planes at the airport (`public/assets/planes/`)

- **`dc10.bin`, `dc10-fine.bin`, `dc10-fedex.webp`:** **"DC-10-30 FedEx" by mudkipz321** (https://sketchfab.com/3d-models/dc-10-30-fedex-b71df28e7cf1464dadd04b6f0e076c77),
  licence **CC BY 4.0**, given by the project's owner as a GLB (not committed). Changed: cut to three levels of detail
  in the game's own packed form (`tools/build-planes.mjs`), its gear, flaps, fans, elevators and rudder tied to bones,
  its body's paint gathered into one picture seen from the side.
- **`b777`, `a330`, `a320`, `b787`, `a350`, `a380`** (each a `.bin` and a `-fine.bin`): built for the game by `tools/build-fleet.mjs`
  to each type's published size, on shapes worked out in `tools/fleet/shapes.mjs`. Their proportions (the body's and the nose's line, the
  wing's plan, where engines, doors, windows and wheels are) were measured off these models, given by the project's owner as GLBs, all
  under **CC BY 4.0**; none of their triangles or pictures is in the game:
  - Boeing 777-300ER: **"boeing 777 aeroflot" by tnikita** (https://sketchfab.com/3d-models/32c3ca1705bc4c05b5ea3b9052241491)
  - Airbus A330-300: **"airbus a330" by 1883** (https://sketchfab.com/3d-models/9f40c75533df4faf9de1854fb36add80)
  - Airbus A320: **"Airbus A320-200 V2" by fDlruosne** (https://sketchfab.com/3d-models/c078f9af15884a6b820c7e778831b110)
  - Boeing 787-8: **"Boeing787" by manilov.ap** (https://sketchfab.com/3d-models/b6984cf34f894d3d9ca3b696dca1c77a)
  - Airbus A350-900: **"Delta Airlines Airbus A350-900" by Tyler_Dave** (https://sketchfab.com/3d-models/b108d460122f4113960e000fc6f2ad44)
  - Airbus A380-800: **"Airbus-A380" by davidmarton1987** (https://sketchfab.com/3d-models/49687e726121405d96c7d5be03b5673a)
- **`<type>-<airline>.webp`** (with `-mid` and `-far`): painted for the game by `tools/build-plane-liveries.cjs`
  (`tools/fleet/liveries.html`) after the airlines' colours, on each type's own shape; the FedEx one from the DC-10's own picture. The names and
  emblems are their owners' trademarks: the game isn't connected with or endorsed by any of them.
- Their ways round the airport (`src/world/real/airfield/routes.json`) come from OpenStreetMap's taxiways
  (`tools/kuwait/build_planes.py`), © OpenStreetMap contributors, ODbL.

## The air force (`public/assets/military/`)

- Six aircraft, a launcher and sixteen weapons, each credited in `public/assets/military/CREDITS.md` (shown on the
  credits page): models by **bohmerang** (CC BY-NC-SA 4.0, the B-52 CC BY 4.0) and **Muhamad Mirza Arrafi** (CC BY 4.0),
  and the guards' rifles by **TORI106** and **Billy Jackman** (CC BY 4.0),
  given by the project's owner. **CC BY-NC-SA: not for commercial use, and changed copies stay under the same licence.**
- The rocket launcher (`himars.glb`, by 42manako, CC BY 4.0) is built by `tools/build-himars.mjs`, its desert paint by
  `tools/himars/paint.py`.
- Built by `tools/build-military.mjs` (what it knows of each: `tools/military/spec.mjs`) with every triangle and texture
  at the size it came; the two big ones' landing gear is ours (`tools/military/legs.mjs`).

## The moon (`public/assets/sky/`)

- **`moon.webp`:** the surface of **"The Moon" by SebastianSosnowski**
  (https://sketchfab.com/3d-models/the-moon-9916fcec59f04b07b3e8d7f077dc3ded), licence **CC BY 4.0**, given by the
  project's owner as a GLB (not committed). Changed: its colour and height pictures made smaller and put in one; the
  ball itself isn't shipped: the sky's shader draws a perfectly round one, lit by where the sun is
  (`src/world/env/Environment.ts`).

## The Earth as the game opens (`public/assets/earth/`)

- **`day.webp`, `day-first.webp`, `clouds.webp`, `night.webp`:** the three pictures of **"Earth" by AirStudios**
  (https://sketchfab.com/3d-models/earth-5f9c35be31a047928eace8b415a8ee3a), licence **CC BY 4.0**, given by the
  project's owner as `earth.glb` (64 MB, not committed). Changed: turned the right way up, made smaller (8192 to 4096
  and 2048 pixels), the sea's one flat blue deepened, the night's lights kept without its land. Its ball itself isn't
  shipped: the opening's shader draws a perfectly round one (`src/intro/earth.ts`).
- **`public/assets/far/far-land.webp`, `far-city.webp`** (and `-phone`): the country and Greater Kuwait City as they're seen from a plane
  high up, from the same **Sentinel-2 cloudless 2016** by EOX as below and under the same licence (CC BY 4.0); its colours
  changed (the burnt-out desert toned down, the open sea evened, the sea marked in the alpha). `tools/build-far-ground.py`.
  Fetched only when somebody first gets into a plane or flies the hover camera up. The roads' smears are filled in from
  beside them and put back as thin grey lines from the map's own roads (OpenStreetMap, as above).
- **`public/assets/far/far-towns.bin`**: every building of the map as a box, made from the game's own building tiles
  (`tools/build-far-buildings.mjs`; the same sources and licences as those). Fetched with the two above.
- **`near1.webp`, `near2.webp`, `near3.webp`:** the Gulf, Kuwait and Kuwait City from **Sentinel-2 cloudless 2016** by
  EOX IT Services GmbH (https://cloudless.eox.at), "Contains modified Copernicus Sentinel data 2016 & 2017", licence
  **CC BY 4.0** (the 2016 and 2017 mosaics are; the later ones are non-commercial: don't use those). Changed: its
  colours matched to the globe's.
- Built by `tools/build-earth.py` (numpy and Pillow). Both are credited on the game's credits page.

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


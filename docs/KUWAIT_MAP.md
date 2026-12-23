# Kuwait map

## In the game now

`npm run kuwait` (`tools/kuwait/build_kuwait.py`, needs Python with numpy, scipy and Pillow) builds
the map into `public/assets/maps/` (`kuwait-sat.jpg`, `kuwait.bin`, `kuwait.json`);
`src/world/kuwait/` draws and runs it.

- **Sources:**
  - **Satellite picture:** Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), zoom 11, downloaded once
    into `assets-src/maps/.cache/` (git-ignored). It's only used to trace the coast: the game
    doesn't show it.
  - **Borders:** Natural Earth 1:10m (public domain), cut down to Kuwait, Iraq, Saudi Arabia and
    Iran in `assets-src/maps/borders.json`.
  - **Coast:** the coastline is where the satellite picture shows water. That includes Khor
    Abdullah, Khor Subiya, the Shatt al-Arab and the Khiran lagoons. So the coast in the game, on
    the map screen and in the ground's colours all agree.
- **Scale:** Kuwait shrunk 40 times, so about 4.6 × 4.4 km in the game (500 m in the game is 20 km
  in Kuwait). The grid covers 7.3 × 7.3 km: all of Kuwait plus the nearby parts of Iraq, Saudi
  Arabia and Iran.
- **Kuwait City** is at its own scale: **4 times smaller** than real, not 40, so its real streets
  fit. That's far too big for the country map, so the city has **its own area**, 15 km east of the
  map and out of sight of it, and the country map is left exactly as it is. `tools/kuwait/build_city.py`
  takes the city from OpenStreetMap (the National Assembly to Dasman and the Kuwait Towers, the Gulf
  to just past the First Ring Road: 1.25 × 1.1 km in the game) and gives it its own ground
  (`city-ground.bin/.json`, 3.6 km square) with OSM's real coastline and an invisible wall round its
  edge. The map's Kuwait City mark takes you there; only the area you're in is drawn.
- **Ground:**
  - **Heights:** a 1,024 × 1,024 grid of heights, about 7 m apart: beaches along the coast, then
    desert rising slowly to the south-west, the Jal Az-Zor ridge north of Kuwait Bay, and dunes
    away from the towns. The physics uses the same grid (a Jolt height field).
  - **Colours:** desert sand everywhere: a real sand photo (ambientCG Ground093C, CC0) for its
    grain and relief, varied in soft patches, paler on the beaches and wet at the water's edge.
- **Only what the camera sees is drawn:**
  - **Ground chunks:** the ground is in 256 chunks (64 × 64 cells). The camera draws only the chunks
    it can see, and far chunks with fewer triangles (5 levels, every vertex out to 320 m, then
    every 2nd, 4th, 8th and 16th). Skirts under each chunk's edges hide the gaps where levels meet.
  - **People:** people out of view aren't drawn.
  - **Readout:** the fps line at the top shows how many chunks, triangles and people are drawn.
- **Sea:** coloured by depth, from turquoise shallows to deep blue. The waves
  catch the sky and sun, and surf breaks on the beaches. You can wade out to about 0.85 m deep;
  there's no swimming yet.
- **Borders:** past Kuwait's land borders is real desert, walled off for now.
- **Map screen:** Tab (or the controller's View button).
  - **What it shows:** the game's own map: the desert shaded by its rises, the sea by its depth,
    the land borders dashed, the country and sea names, the places and you. It opens on the 14 km
    round you. Every landmark is a small drawing (`mapIconArt.ts`): the best known show from far
    out, the rest as you come in, and beside you they stand clear of your arrow. The ground is kept
    as pictures and painted a few milliseconds a frame while the view moves (`mapGround.ts`); with
    the map open the game behind it isn't drawn.
  - **What goes where** (`mapMarks.ts`): the cities' names first, each where it hides the fewest
    landmarks, then the landmarks by how well known they are; one crowded by another stands up to
    22 pixels aside of its place. The sea's name is always whole and on the water (`mapSea.ts`):
    at its own spot when that's in view, else on the water there is, turned along the coast, on two
    lines or smaller if need be. You, a place picked and the crosshair are in the middle of what the
    list leaves clear. Zoomed right out, all of the country is in view on any screen.
  - **Using it:** it sets where you're going: the way there is drawn along the roads, with how far
    it is, on the map and on the mini map. A place picked gets a card (its icon and names, what it is, how
    far, the button). Going there at once is a held button, so it can't happen by accident.
    - **Controller:** the left stick moves the map under a crosshair, the right trigger zooms in and
      the left out (so does the right stick, up and down). A (Cross) makes what the crosshair's on
      where you're going (it leans onto a place's icon when near, and opens round it), and A again there clears it. X
      (Square) held for 0.6 s goes there at once, the D-pad steps through the list, LB and
      RB (L1, R1) through its groups (landmarks, towers, parks…: the list and the icons are then
      that group's only), a press of the left stick unfolds the legend, a press of the right stick
      comes back to where you are, B (Circle) or View closes, Y (Triangle) flies over.
      What's still held as the map closes isn't the game's until it's let go: zooming in doesn't
      become the accelerator.
    - **Keyboard and mouse:** WASD or the arrows move, + and − or the wheel zoom, drag moves. A click
      on an icon, a name or the list picks it; a click on open land, or Enter, makes it where you're
      going. G held goes there at once, Q and E go through the groups, L is the legend, C comes back to where you are, Tab or Escape closes.
    - **Touch:** drag, pinch, tap an icon or a spot to pick it; its card has the buttons.
    - The hints along the bottom show the buttons of what's in hand: Xbox letters, PlayStation
      shapes, or the keys.
- **Hover mode:** O, the map screen's "Fly over the map" button, or Y on the map screen.
  - **What it does:** a free camera to fly over the map at any height while your character waits.
  - **Keyboard:** WASD flies, Space or E rises, C or Q sinks, Shift is faster, the mouse looks, the
    wheel sets the speed, Enter lands you below the camera, and O or Escape ends it.
  - **Controller:** the left stick flies, the right stick looks, RT rises, LT sinks, the left
    stick pressed in is faster, A lands you, and B ends it.
- **Kuwait City** has its streets, buildings and landmarks (from OpenStreetMap), in its own area:
  the map's Kuwait City mark takes you there.
- **Not yet:** districts, roads and buildings in the rest of the country.

The outline model below was the first source. The satellite picture and Natural Earth's borders
replaced it because they're more accurate.

# Notes on the source model

`assets-src/maps/KuwaitMap.fbx` is the outline the map is built from.

![Outline from above](kuwait-map-outline.png)

## What's in the file

- Made in Blender 5.3, as a single mesh named `KW-JA`. (`KW-JA` is the code for Al Jahra governorate, but the shape is the whole country.)
- It's the country's outline, flat, extruded 0.25 units thick. It has 2,548 triangles (628 on top) and normals and UVs, but no texture, no material (only Blender's default), no height and no animation.
- It includes Bubiyan, Warbah and Failaka, and a small island off the south coast. Kuwait Bay and the Khor Abdullah channel are cut out. Auha and Miskan aren't there.
- North is −z, and the map isn't mirrored.
- The origin (0, 0) sits on the south shore of Kuwait Bay, about where Kuwait City is.
- It spans 271 × 257 units. Kuwait is about 182 km east–west and 175 km north–south, so **1 unit ≈ 0.68 km**. That's measured from the outline, not stated in the file.
- The coast is drawn about every 1 km, so close up it's straight lines.

## What it can be used for

It's a clean outline, so it's good for the coastline and as a mask of what's land and what's sea. It has none of what a playable map needs: height, roads, districts or buildings.

## What it would take to be the game's map

1. **Pick a scale.** The real country is about 17,800 km². GTA V's map is about 80 km².
   - At 1:20 Kuwait would be about 9 × 9 km, close to GTA V.
   - At 1:10 it would be about 18 × 17 km, roughly four times GTA V.
   - At 1:1 it's too big to fill with detail or load in a browser.
   This is the first decision, because everything else follows from it.
2. **Coastline at game detail.** Smooth the outline and add detail where the player can see it (Kuwait City, the Gulf Road, Failaka), and add beaches as a slope from land into the sea.
3. **Ground.** Kuwait is mostly flat, rising to about 290 m in the south-west, with the Jal Az-Zor ridge (about 145 m) north of Kuwait Bay. Build a heightmap inside the outline: a gentle rise to the south-west, the ridge, and dunes in the desert.
4. **Sea.** A water plane round the coast, with shallow water by the shore.
5. **Split it into tiles.**
   - The map would be cut into square tiles of about 250–500 m, loaded as the player gets near.
   - Each tile has its own ground mesh, Jolt heightfield collider and level-of-detail versions.
   - Jolt heightfields are cheap and suit flat desert well.
6. **Places and roads.**
   - Districts (Kuwait City, Salmiya, Hawalli, Jahra, Ahmadi, Fahaheel, Wafra, Abdali), shrunk to the chosen scale and laid out where they really are.
   - Roads: the ring roads (1st–7th) and the main highways (30, 40, 80, the Gulf Road). These can come from OpenStreetMap, which needs a credit to "© OpenStreetMap contributors" (ODbL licence).
7. **Landmarks** later: Kuwait Towers, Liberation Tower, the Grand Mosque, Sheikh Jaber Bridge, and so on.

## Before it ships

Where the model came from and its licence need to be written in ASSETS.md.

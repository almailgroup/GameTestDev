# Kuwait map

## In the game now

`npm run kuwait` (tools/build-kuwait.mjs) builds the map from the outline into
`public/assets/maps/kuwait.bin` and `kuwait.json`; `src/world/kuwait/` draws and runs it.

- **Scale:** Kuwait shrunk 40 times, so about 4.6 × 4.4 km in the game (500 m in the game is 20 km
  in Kuwait). Real places sit where they really are, at that scale.
- **The playground** (test course) is at the game's (0, 0), in the desert south-west of Kuwait City,
  on flat ground.
- **Ground:** a 1,024 × 1,024 grid of heights, about 5 m apart: beaches along the coast, then desert
  rising slowly to the south-west (about 9 m), the Jal Az-Zor ridge north of Kuwait Bay, and dunes
  away from the towns. The physics uses the same grid (a Jolt height field).
- **Sea:** only on the Gulf side. The land borders with Iraq and Saudi Arabia are desert, walled
  off for now. The water's look comes from the depth under it: clear turquoise over the sandy
  shallows, deep blue further out, waves that catch the sky and sun, and surf breaking on the
  beaches. You can wade out to about 0.85 m deep; there's no swimming yet.
- **Map screen:** Tab (or the controller's View button). Drag, scroll to zoom, click a place or
  anywhere on land to teleport there. On a controller, the D-pad picks a place and A goes there.
- **Not yet:** districts, roads, buildings, landmarks. They're the next steps (see below).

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

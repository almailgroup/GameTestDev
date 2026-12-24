# Kuwait International Airport

At its real place in real-size Kuwait: three runways, their taxiways and aprons, Terminals 1 to 5, the
state's pavilion, the control tower and the hangars. No aeroplanes yet; the field is laid out for them.

## Where it comes from

- **Runways, taxiways, aprons, stands, outlines of the buildings:** OpenStreetMap
  (`assets-src/maps/real/osm-airport.json.gz`), through `tools/kuwait/build_airport.py`.
- **Shapes over the outlines:** satellite pictures (looked at, never shipped), and for Terminal 2 what its
  architects publish. No picture of the fronts of Terminals 1, 3, 4 and 5, the pavilion or the tower was
  found: those fronts are guesses. Terminal 2 is still being built; it stands here finished.

`python tools/kuwait/build_airport.py` writes:

| File | What |
| --- | --- |
| `public/assets/real/airfield.bin` | pavement and paint, in cells |
| `src/world/real/airfield/field.json` | runways, taxiways, stands, holds, lights, masts, shades, fence |
| `src/world/real/airfield/near.json` | how far each spot is from the pavement |

## In the game

- `airfield/Airfield.ts` draws the pavement, paint, lights, fence, masts and car park shades.
- `airfield/near.ts` keeps the ground level under the pavement, and streets, buildings and plants off it.
- `sitesAirport.ts` and `siteAirport.ts` are the buildings, streamed like every other landmark.
- `realMap.ts` draws the field on the map and the mini map.
- `?dev=1&airfield=0` leaves the pavement out, to compare.

## For the aeroplanes

`AIRFIELD` (`airfield/data.ts`), world metres, x east, z south:

- `runways`: names, both ends, length, width.
- `taxiways`: centre lines, with their letters where OpenStreetMap has them.
- `holds`: where to stop before a runway.
- `stands`: where the nose wheel stops, the way the plane faces (0 south, 90 east), the longest and widest
  plane that fits, and whether a jet bridge serves it. The bridges stand drawn back; `tests/airport.test.ts`
  checks that nothing solid is in any stand, on a runway or on a taxiway.

The terminals can't be entered yet.

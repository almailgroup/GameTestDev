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

## The planes

- **Their ways** (`routes.json`, from `tools/kuwait/build_planes.py`): for 34 stands, a way in from runway 33L, a push
  back, and a way out to 33R, all along OpenStreetMap's taxiways with no bend tighter than an airliner can take.
- **Who goes when, and how** (`ops.ts`, no drawing in it): stands, push back, engines started, taxi, hold short, take-off,
  a climb with the gear going up and a gentle turn away; or a 3 degree glide path, flare, touchdown, braking, the
  turn-off and the taxi in. The nose wheel follows the line and the main wheels follow it. A plane isn't let go while
  anybody's way runs against its own; one behind another waits; all of them stop for you, or for a car being driven.
- **What's drawn** (`Planes.ts`, `planeModel.ts`): three levels of detail of one model (ASSETS.md), painted by one of six
  pictures; its lamps from miles off, its shadow, its tyres' smoke; solid to walk or drive into when you're beside it.
- `tests/planes.test.ts` works through hours of it: nobody touches anybody, nothing jumps or jerks, every landing's soft.
- `&planes=0` on the game's address leaves them out, to compare.

## Inside the fence: nobody on foot

`src/world/real/airfield/airside.ts` answers `airside(x, z)`: is a point inside the airfield's fence (runways, taxiways,
aprons, stands, the ground between)? Its ring, `airside.json`, is stitched by `tools/kuwait/build_airside.py` from the
fence pieces in `field.json` and the terminals' walls on the town's side. Who asks it:

- `RealLife`: each tile's streets end at the fence (`townOf`) for the traffic, the lights, the pavements, crossings and bus
  stops; no parked car and no place for people inside it.
- `CityLife` (`probes.shut`): nobody spawns, strolls or runs in; anyone who's got there all the same is gone.
- `Extras` (the services' couriers and riders): they don't come to you there.

`airfield/townRoads.ts` also gives the traffic the loop past Terminal 2's doors, so taxis get there; the services' road graph
(`public/assets/real/drive.bin`, `node tools/build-drive-graph.mjs`) follows both. `tests/airside.test.ts` looks over the
whole field and at every hour of the day.

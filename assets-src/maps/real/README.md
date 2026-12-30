# Real-size Kuwait: source data

All of this is from OpenStreetMap, © OpenStreetMap contributors, under the Open Database License
(ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/), except `housing.json`: a small table written by
hand, which suburbs of Kuwait have investment land (blocks of flats) and what the suburbs that aren't homes
are, each line with the page it was looked up on.

| File | What it is | Where it came from |
|---|---|---|
| `hotosm_kwt_roads_osm_gpkg.zip` | Every road in Kuwait (125,541 features: ways, plus traffic signals, motorway junctions, street lamps, crossings as points), GeoPackage, EPSG:4326 | HOT / oex export of OSM, snapshot 2026-11-03 (see README.txt inside) |
| `osm-coast.json.gz` | `natural=coastline` ways (mainland and islands), with geometry | Overpass API, bbox 28.45,46.5,30.15,48.7, 2026-12-20 |
| `osm-landuse.json.gz` | land use, parks, pitches, stadiums, mosques, schools, hospitals, fuel stations, parking, markets, malls, supermarkets (ways, with geometry) | Overpass API, same bbox and date |
| `osm-waytags.json.gz` | the tags the road export lacks (`tunnel`, `junction`, `ref`, `maxspeed`) for every highway way that has one, by way id (join on the export's `id`, `way/<id>`) | Overpass API, same bbox and date |
| `osm-buildings.json.gz` | all 184,112 building outlines (`building=*` ways, with their tags and geometry) | Overpass API, same bbox and date |
| `osm-places.json.gz` | city, town, suburb, village and island names (nodes) | Overpass API, same bbox and date |
| `osm-labels.json.gz` | every `place=*` node, way and relation (with their tags, the ways' centres and the bounds; the query is `QUERY` in `tools/kuwait/build_map.py`) | Overpass API (the maps.mail.ru mirror), same bbox, 2026-12-21 |
| `osm-blocks.json.gz` | the suburbs' and their numbered blocks' outlines (189 suburbs and districts, `admin_level=6`, and 865 blocks, most of them `admin_level=7`: relations with their names, land use and ways; the query is `QUERY` in `tools/kuwait/housing.py`, `--fetch` downloads it again) | Overpass API (the maps.mail.ru mirror), same bbox, 2026-12-21 |
| `osm-shore.json.gz` | what makes the shore: `man_made=breakwater/groyne/pier/quay/jetty/dyke/seawall`, seawalls tagged on walls, `natural=beach/sand/shoal/reef/bare_rock`, tidal flats, `landuse=port/harbour`, `industrial=port`, `leisure=marina/slipway/beach_resort`, `waterway=dock`, `harbour=*` (ways and relations, with geometry; the query is `QUERY` in `tools/kuwait/build_coast.py`) | Overpass API (the maps.mail.ru mirror), same bbox, 2026-12-21 |
| `osm-busstations.json.gz` | `amenity=bus_station` (nodes and ways, with geometry): the city's bus station in Mirqab is way 543577198 | Overpass API (the overpass.kumi.systems mirror), same bbox, 2026-12-21 |
| `osm-infra.json.gz` | the outskirts' infrastructure: power lines, cables and their towers, poles and portals, substations, power plants and generators, pipelines, petroleum wells, storage tanks, flares and chimneys, industrial and oil-field land use, the border posts' barriers (30,048 nodes, ways and relations, with geometry; the queries are `QUERIES` in `tools/kuwait/build_infra.py`) | Overpass API (the maps.mail.ru mirror), same bbox, 2026-12-21 |

The game's real-size world is built from these by `tools/kuwait/build_streets.py` (the streets,
service roads among them) and `tools/kuwait/build_cover.py` (the land cover); the shore's kinds
(beach, rock, seawall, quay), the breakwaters out at sea and the piers by `tools/kuwait/build_coast.py`
(`public/assets/real/shore.bin`; run it after build_streets.py, as it reads the street tiles' coastline
and roads; `--fetch` downloads `osm-shore.json.gz` again). The map screen's coastline and the place names (on the map and
floating over it in hover mode) are `public/assets/real/map.json`, by `tools/kuwait/build_map.py`
(`--fetch` downloads `osm-labels.json.gz` again).
The roadside's whole-country data (`public/assets/real/roadside/`: the overhead signs before the
motorways' exits with their destinations, the ways whose speed limit is known, the civic buildings'
flagpoles, the fuel stations' lots and the bus station's) is by `tools/kuwait/build_roadside.py`, from
the street tiles, `osm-waytags.json.gz` (`destination*`, `ref`), `osm-places.json.gz`,
`osm-landuse.json.gz`, `osm-buildings.json.gz` and `osm-busstations.json.gz` (run it after
build_streets.py).
The outskirts' power lines, substations, oil fields,
pipelines and farms are `public/assets/real/infra/` (a tile each, and `index.json`), by
`tools/kuwait/build_infra.py` (run it after build_streets.py and build_buildings.py: it keeps clear of
their roads and buildings; `--fetch` downloads `osm-infra.json.gz` again).

The land cover also uses **ESA WorldCover 2021 v200** (10 m), © ESA WorldCover project 2021 / Contains
modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0. It isn't
kept here: `build_cover.py` downloads its four tiles (N27E045, N27E048, N30E045, N30E048, about 260 MB)
from https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ into
`assets-src/maps/.cache/worldcover/` (git-ignored) and crops them to Kuwait there.

## Basra (`basra/`)

Basra Governorate's west (Safwan, Umm Qasr, Az Zubayr, Basra city and the Shatt al-Arab's banks), joined to
Kuwait at the Abdali and Safwan crossing. The files in `basra/` are cut down by `tools/kuwait/basra_sources.py`
from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0; Overpass API, the maps.mail.ru mirror, bbox
29.95,47.40,30.68,48.20, 2026-12-30): the Kuwait-Iraq and Iraq-Iran border lines, the coast and the rivers'
banks, streets, crossings and signals, land use, building outlines, and place names. Nothing tagged as
military is taken in. `heights.bin.gz` is SRTM 1 arc second (NASA, public domain) from the AWS open terrain
tiles ("skadi"), on the game's own 200 m grid.

Build, after Kuwait's own (they add to its files; none of Kuwait's tiles changes, but for the nodes and the
cover's overlap on the border itself):

1. `tools/kuwait/build_basra.py`: streets, ground, terrain, overview, borders, the walls at the edge of the
   world (`limits`, with the crossing left open), names and the map screen's shapes.
2. `tools/kuwait/basra_ground.py`: the land cover, from ESA WorldCover 2021 (as above; only the part it needs is read).
3. `tools/kuwait/basra_buildings.py`: OpenStreetMap's outlines, and plots along the streets where WorldCover has the ground built on.
4. `UPDATE_DESERT=1 npx vitest run tests/desert.test.ts`: the HIMARS' map of empty desert, which keeps to Kuwait.

## Al Khafji (`khafji/`)

The corner of Saudi Arabia over the Nuwaiseeb crossing: the border post and its customs, Al Khafji city, its
creek and harbour, down to its southern edge. The files in `khafji/` are cut down the same way (`basra_sources.py
RAW HGT khafji`) from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0; Overpass API, the maps.mail.ru
mirror, about 28.28,48.20,28.56,48.65, 2026-12-30), with the whole Kuwait-Saudi border line. Nothing tagged as
military is taken in, nor the lanes and buildings inside such ground. Heights: SRTM, as Basra's.

Build, after Basra's (these too only add to its files):

1. `tools/kuwait/build_khafji.py`: as `build_basra.py`; Kuwait's whole border with Saudi Arabia becomes OpenStreetMap's.
2. `tools/kuwait/basra_ground.py khafji`: the land cover.
3. `tools/kuwait/basra_buildings.py khafji`: the buildings.
4. `UPDATE_DESERT=1 npx vitest run tests/desert.test.ts`, once more.

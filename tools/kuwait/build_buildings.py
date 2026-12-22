"""Real-size Kuwait: every building, as the 1 km tiles the game streams (beside the street tiles).

    python3 -I tools/kuwait/build_buildings.py            (1 h 45 min with 2 processes on a machine busy
                                                          with other jobs, --jobs 4 on an idle one; about
                                                          1.5 GB; numpy and Pillow)
    python3 -I tools/kuwait/build_buildings.py --tiles 5_3,9_4   (just those tiles' 3 x 3 neighbourhoods: a quick look)

In: the street tiles (public/assets/real/tiles/, build_streets.py) and, from assets-src/maps/real/
(OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0): osm-buildings.json.gz (every building=* way),
osm-landuse.json.gz (land use and the mapped places: mosques, schools, fuel stations, car parks …),
osm-places.json.gz (the suburbs' names and centres) and the HOT export's service lanes (highway=service,
hotosm_kwt_roads_osm_gpkg.zip; from the street tiles instead once they carry them). And ESA WorldCover
2021 (10 m land cover, CC BY 4.0: "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel
data (2021) processed by ESA WorldCover consortium"), downloaded the first time into
assets-src/maps/.cache/worldcover/ (four 3 x 3 degree tiles, ~260 MB, from ESA's open bucket: WC_URL)
and cropped to Kuwait there (kuwait.npy, ~550 MB); and Impact Observatory's 2024 land cover ("Esri
10m Annual Land Use Land Cover", Impact Observatory, Microsoft and Esri, CC BY 4.0), for the suburbs
built since 2021: its two UTM zones' files (~300 MB, LC_URL) downloaded beside it the first time and
resampled onto WorldCover's grid (lulc2024.npy; read by the small TIFF reader here, Pillow decoding the
tiles). Nothing of either is shipped, only where generated lots went. Villas or flats, and the heights:
housing.py (its header has the evidence), from osm-blocks.json.gz (the suburbs' and their blocks' outlines),
housing.json (which suburbs have investment land, with the sources) and GHS-BUILT-H R2023A (JRC, CC BY 4.0,
8 MB); and GHS-BUILT-S R2023A (JRC, CC BY 4.0, 180 MB: ROOFS_URL), where there's a roof: both downloaded
the first time into assets-src/maps/.cache/ghsl/.

Out (public/assets/real/buildings/):
  {i}_{j}.bin    the buildings of tile (i, j) (every building is in the tile its outline's centroid is
                 in): the format is in src/world/real/blocks.ts (decodeBuildings)
  index.json     the tiles there are (i, j, bytes, buildings), the kinds' names, and the counts
The tool's stats also go to assets-src/maps/.cache/build_buildings_stats.json.

What's in a tile:
  - Real outlines: every OSM building whose outline is clear of the streets (a carriageway, its kerbs and
    its pavement, as the street builder lays them: STYLE below, from src/world/real/streets/style.ts, plus
    SAFE) and of the buildings already kept. An outline that isn't is shrunk about its centroid (to no less
    than SHRINK of its size) until it is, or dropped. Kind from the tags (KIND_OF), storeys from
    building:levels or height, else from the height of the buildings round it in GHS-BUILT-H and its own
    size (housing.storeys, office_levels, villa_levels). A home (building=house, apartments, yes …) is a
    villa or a block of flats by its street block, not by its tag (kind_at): OSM's were tagged a suburb
    at a time. A house gets a walled yard: its outline's
    bounding rectangle grown out to the pavement (at most YARD_FRONT) and to half way to the next
    house (at most YARD_SIDE), the gate on the side nearest a street.
  - Mapped places with no building in them (mosques, schools, hospitals, fuel stations, malls,
    supermarkets): a building of that kind, as big as fits (the place's rectangle, shrunk to clear).
  - Generated lots, where OSM has no buildings: along both sides of every street that can front lots
    (FRONTS; one-way main roads only on their right, the other side being the median), lots start behind
    the pavement, their gates on the street; the depth is what the block allows (half its depth back to
    back with the next street's lots, all of it for a through lot, never into a lot already there). A
    lot's frontage and depth: one of the mapped buildings' round it (the tile and its neighbours: the
    houses for villas, the flats and offices for apartment blocks, the warehouses for industry) with the
    setbacks round it (SETBACKS), else the zone's (LOTS). A lot that isn't clear of every street (also
    the neighbouring tiles', and the corners round every junction: JUNCTION), every service lane, and
    every building, yard, lot and reserved place (car parks, pitches, cemeteries, building sites, parks,
    military land …) is moved along or made shallower, or left out. And a lot is built only where the
    land is (land_block: WorldCover's, and the 2024 land cover's built area where WorldCover had bare
    ground in what was neither a town nor farmland in 2021): at least BUILT_MIN of its pixels built-up,
    at most BARE_MAX bare, and at most BARE_NEAR bare in BARE_GROW round it (the city's vacant plots and sand lots read built-up at 10 m
    where they're small, and border bare ground where they're not); a farm's, built-up or green. The
    zone: the mapped land use (commercial, industrial, farmland), else the street block's own (housing.py:
    villas or flats, or what its suburb is: the city's offices, industry, farms, livestock pens, nothing),
    else villas where there's a town (streets dense enough, a suburb near), else, where WorldCover has
    the ground round the street built on (BUILT_TOWN), what the mapped buildings round it mostly are,
    else nothing (the desert). A block of flats is generated only where GHS-BUILT-S has roofs (ROOFS_FLATS):
    OSM has nearly all of them, and most of the gaps between them are car parks and sand. The service lanes front lots only in the industrial areas and on the
    farms (LANE_ZONES), after every street; elsewhere they're car parks' aisles, schools' and malls'
    drives and back alleys. Flats stand open, a row of cars in front, shops below on the shop streets;
    villas in walled plots.
  - Each residential block group (an area ringed by collector roads, at most GROUP m across) gets a
    neighbourhood mosque (two lots), a pocket park and a corner baqala unless it has them; each suburb a
    co-op (Al-Jamiya: a few lots on one street) unless OSM maps a supermarket there. Villas: some a
    mazalla (carport), some corner lots a diwaniya.
  - Last, every outline and lot is checked against the streets' centre lines exactly (the rasters work in
    RES pixels, which may eat into SAFE): one nearer than its pavement's back (+ EXACT) is shrunk about
    its centroid, its annexes with it, or dropped. Generated lots and the houses' yards keep off the
    service lanes the same way; a mapped outline stands where OSM has it, lane or not.
  - Everything is processed tile by tile in a fixed order (by tile parity, then i, j), each tile seeing
    what its neighbours already kept, so two tiles never place things on top of each other and a run
    gives the same files.

ODbL: the tiles are a database derived from OpenStreetMap, © OpenStreetMap contributors, under the
Open Database License 1.0; the game must credit "© OpenStreetMap contributors".
"""
import gc, gzip, json, math, os, struct, sys, time, zlib, hashlib
from collections import Counter, defaultdict
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_streets as bs  # noqa: E402  (the street tiles' reader and the projection)
import housing  # noqa: E402  (villas or flats, street block by street block)

ROOT = bs.ROOT
SRC = bs.SRC
TILES = os.path.join(ROOT, "public", "assets", "real", "tiles")
OUT = os.path.join(ROOT, "public", "assets", "real", "buildings")
TILE = 1000

# ---------------------------------------------------------------- the rules

# the street builder's sizes (src/world/real/streets/style.ts): kerb width, and per class the pavement or
# verge beside the kerb (side) and the corner radius where it meets another road
KERB_W = 0.3
STYLE = {  # class: (side, radius)
    "motorway": (3, 2), "motorway_link": (2.5, 2), "trunk": (3, 6), "trunk_link": (2.5, 4),
    "primary": (3, 12), "primary_link": (2, 8), "secondary": (3, 10), "secondary_link": (2, 8),
    "tertiary": (2.5, 8), "tertiary_link": (2, 6), "unclassified": (2.5, 6), "residential": (2.5, 5),
    "living_street": (2, 4),
}
SAFE = 0.5          # m: kept clear beyond a pavement's back (and the rasters' slack)
RES = 0.5           # m: the rasters' pixel
MARGIN = 128.0      # m: how far round its tile a tile's window reaches
SHRINK = 0.7        # an outline in the way is shrunk to no less than this (each way), else dropped
YARD_FRONT = 6.0    # m: a house's yard reaches at most this far out to the street
YARD_SIDE = 3.0     # m: and to its other sides
GROUP = 700.0       # m: block groups bigger than this are split into cells this size
GROUP_MIN = 12      # houses in a block group before it gets its mosque, park and baqala
MOSQUE_TRIES = 40   # the houses' lots nearest a group's middle tried for its mosque

# the streets lots front: (zone allows) the classes
FRONTS = {"residential", "living_street", "unclassified", "tertiary", "secondary", "primary"}
# one-way roads of these classes are one side of a dual carriageway: lots only on their right
DUAL = {"tertiary", "secondary", "primary", "trunk", "motorway"}
# primary roads front lots only in these zones
PRIMARY_ZONES = {"apartment", "city", "industrial", "commercial"}
JOBS = 2            # processes at once (--jobs N: 4 on a machine with nothing else to do)

# zones: lot frontage (min, max), depth (min, max), m
LOTS = {
    "villa": ((20.0, 25.0), (22.0, 35.0)),
    "apartment": ((20.0, 30.0), (25.0, 34.0)),
    "commercial": ((18.0, 30.0), (20.0, 34.0)),
    "city": ((22.0, 40.0), (22.0, 40.0)),
    "industrial": ((28.0, 50.0), (30.0, 60.0)),
    "farm": ((70.0, 120.0), (70.0, 120.0)),
    "pens": ((24.0, 32.0), (26.0, 36.0)),
}

# the kinds (the files' numbers: the same list is in src/world/real/blocks.ts)
KINDS = ["villa", "apartment", "commercial", "tower", "mosque", "school", "hospital", "warehouse", "workshop",
         "fuel", "mall", "coop", "baqala", "park", "farm", "greenhouse", "canopy", "tank", "civic", "hangar",
         "shed", "stadium", "diwaniya", "yard"]
K = {k: n for n, k in enumerate(KINDS)}
# flags
REAL, CORNER, DIWANIYA, CARPORT, SHOPS, WALLED, TREE, BUILDING_SITE = 1, 2, 4, 8, 16, 32, 64, 128

KIND_OF = {
    "house": "villa", "residential": "villa", "detached": "villa", "villa": "villa", "semidetached_house": "villa",
    "terrace": "villa", "yes;house": "villa", "bungalow": "villa", "dormitory": "apartment",
    "apartments": "apartment", "flats": "apartment", "hotel": "tower",
    "mosque": "mosque", "religious": "mosque", "church": "civic", "temple": "civic",
    "commercial": "commercial", "retail": "commercial", "office": "commercial", "kiosk": "commercial", "shop": "commercial",
    "supermarket": "coop", "mall": "mall",
    "school": "school", "university": "school", "college": "school", "kindergarten": "school",
    "hospital": "hospital", "clinic": "hospital",
    "industrial": "warehouse", "warehouse": "warehouse", "factory": "warehouse", "manufacture": "warehouse",
    "garage": "workshop", "garages": "workshop", "service": "shed", "shed": "shed", "toilets": "shed", "hut": "shed",
    "hangar": "hangar", "storage_tank": "tank", "silo": "tank",
    "roof": "canopy", "carport": "canopy", "parking": "civic",
    "greenhouse": "greenhouse", "farm": "farm", "farm_auxiliary": "shed", "barn": "shed", "stable": "shed",
    "government": "civic", "public": "civic", "civic": "civic", "stadium": "stadium", "sports_hall": "civic",
    "fire_station": "civic", "police": "civic", "train_station": "civic", "transportation": "civic",
    "construction": "commercial",
}
AMENITY_KIND = {"place_of_worship": "mosque", "school": "school", "hospital": "hospital", "clinic": "hospital",
                "fuel": "fuel", "police": "civic", "bank": "commercial", "restaurant": "commercial",
                "fast_food": "commercial", "cafe": "commercial", "pharmacy": "commercial", "parking": "civic"}

# the land use areas: their zone (lots of that kind), "none" (no lots: reserved), or a facility built in it
AREA_ZONE = {"residential": "villa", "commercial": "commercial", "retail": "commercial", "industrial": "industrial",
             "farmland": "farm"}
FACILITY = {"mosque": "mosque", "school": "school", "hospital": "hospital", "fuel": "fuel", "mall": "mall",
            "supermarket": "coop", "market": "commercial"}
RESERVED = {"military", "construction", "brownfield", "landfill", "quarry", "water", "cemetery", "park", "garden",
            "grass", "forest", "pitch", "stadium", "school", "hospital", "mosque", "fuel", "mall", "supermarket",
            "parking", "market", "worship"}

TOWN_DENSITY = 4.5   # km of residential street a km² (3 x 3 tiles) that makes a town, where no suburb's near
SUBURB_NEAR = 3000.0  # m: a suburb's centre this close makes a place a suburb's (its homes villas)

# storeys by zone (min, max) for offices and shops where no raster has their height (offices_levels)
LEVELS = {"commercial": (2, 5), "city": (4, 10)}
OFFICE_STOREY = 3.8   # m: an office's or a shop's storey

# GHS-BUILT-S R2023A (JRC, CC BY 4.0): how much of each 10 m pixel is under a roof, 2018 (0..100 m2). A block of flats
# is generated only where it has roofs (ROOFS_FLATS at least, the mean over the lot; ROOFS_THIN where OSM has
# hardly mapped anything within THIN_R: fewer than THIN_N outlines), and only on a plot as big as the
# suburb's smallest for sale (housing.json, else PLOT_FLATS; less PLOT_SLACK): OSM has nearly all of Kuwait's
# 13,170, and the gaps between them are car parks and sand
ROOFS_URL = ("https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_BUILT_S_GLOBE_R2023A/"
             "GHS_BUILT_S_E2018_GLOBE_R2023A_54009_10/V1-0/tiles/"
             "GHS_BUILT_S_E2018_GLOBE_R2023A_54009_10_V1_0_R6_C23.zip")
# (and of those only as many as the civil register has blocks of flats over the mapped ones, those with the
# most roof first: flats_to_register())
ROOFS_FLATS, ROOFS_THIN, THIN_R, THIN_N = 42.0, 22.0, 110.0, 8
PLOT_FLATS, PLOT_SLACK = 500.0, 0.85
# Kuwait's farms: 2,880 on 141 km2 (https://www.trade.gov/market-intelligence/kuwait-agriculture), 4.9 ha
# each: a generated one's house, sheds and greenhouses stand at least this far from the next one's (their
# lot is only the yard of it; the rest is fields, the land cover's)
FARM_APART = 200.0  # m
# flats_to_register(): where fewer than this many outlines are mapped so far round, OSM's own count says
# nothing (Sabah Al-Salem's blocks 1 to 3, Jleeb's 2 and 3): the generated flats there all stay
BLANK_R, BLANK_N = 220.0, 12

# ESA WorldCover 2021 v200 (10 m land cover from Sentinel-1 and -2, CC BY 4.0): "© ESA WorldCover
# project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium"
WC_URL = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"
WC_TILES = ("N27E045", "N27E048", "N30E045", "N30E048")
WC_PX = 12000                                   # its pixels a degree
WC_N, WC_S, WC_W, WC_E = 30.15, 28.50, 46.50, 48.80   # the crop kept (Kuwait and its islands)
WC_CACHE = os.path.join(ROOT, "assets-src", "maps", ".cache", "worldcover")
WC_BUILT, WC_BARE = 50, 60                      # its classes: built-up, bare / sparse vegetation
WC_GREEN = (10, 20, 30, 40)                     # trees, shrubs, grass, cropland
# and Impact Observatory's 10 m land cover of 2024 ("Esri 10m Annual Land Use Land Cover", Impact
# Observatory, Microsoft and Esri, CC BY 4.0), the suburbs built since 2021 (Sabah Al-Ahmad, Jaber
# Al-Ahmad, Jahra's and Abdullah Al-Mubarak's new blocks …) being bare sand in WorldCover: where it has
# the land built on, it is (and not bare)
LC_URL = "https://lulctimeseries.blob.core.windows.net/lulctimeseriesv003/lc2024/{}"
LC_ZONES = {38: (42.0, 48.0), 39: (48.0, 54.0)}     # its UTM zones' files (zone: its longitudes)
LC_BUILT = 7
NEW_R = 150.0       # m: how far round a pixel says whether it was a town in 2021
NEW_MAX = 0.7       # under this much of it built-up then: not a town yet
NEW_AREA = 0.6      # and at least this much of it built on in 2024: a new suburb
NEW_GREEN = 0.03    # but not where this much of it was green in 2021: the farms (their houses, sheds and
                    # greenhouses read as one built-up blob in 2024's)
# a generated lot is built only where WorldCover says the land is built on: at least BUILT_MIN of its
# pixels built-up, at most BARE_MAX bare (farms: FARM_MIN of them built-up or green)
BUILT_MIN = 0.6
BARE_MAX = 0.2
# and, the city's vacant plots and sand lots being mixed pixels that read built-up, at most BARE_NEAR of
# the ground round it (BARE_GROW m) bare
BARE_GROW = 15.0
BARE_NEAR = 0.1
FARM_MIN = 0.3
# where neither the land use nor a suburb says, the land is a town's if this much of the ground round a
# street (BUILT_R m each way) is built-up
BUILT_TOWN = 0.55
BUILT_R = 40.0

# the service lanes (highway=service in the HOT export: ~5-6 m paved lanes, no pavement): lots and yards
# keep clear of them (their half width and LANE_SIDE), and where no street fronts a lot one may
LANE_W = 5.5
LANE_SIDE = 0.6
LANE_RANK = 99      # (after every street: the streets' lots come first)
# the zones where a lane fronts lots (the yards and sheds of the industrial areas' back lanes, the farms'
# tracks): in the towns a lane is a car park's aisle, a school's or a mall's drive, a back alley
LANE_ZONES = {"industrial", "farm", "pens"}
LANE_MIN = 40.0     # m: a lane shorter than this fronts nothing

# sizes from the neighbours: a generated house is sized like the mapped houses round it (the tile and its
# neighbours), when there are NEIGHBOURS_MIN of them
NEIGHBOURS_MIN = 12


def log(*a):
    print(*a, flush=True)


def h32(*vals):
    """a stable 32-bit hash of some numbers / strings"""
    m = hashlib.blake2b(digest_size=4)
    for v in vals:
        m.update(repr(v).encode())
        m.update(b"|")
    return int.from_bytes(m.digest(), "little")


class Rnd:
    """a small repeatable random source"""

    def __init__(self, seed):
        self.s = seed & 0xFFFFFFFF or 1

    def __call__(self):
        self.s = (self.s * 1103515245 + 12345) & 0x7FFFFFFF
        x = self.s
        x ^= x >> 13
        return (x % 1000003) / 1000003.0

    def uni(self, a, b):
        return a + (b - a) * self()


# ---------------------------------------------------------------- geometry

def area(p):
    x, z = p[:, 0], p[:, 1]
    return 0.5 * float(np.sum(x * np.roll(z, -1) - np.roll(x, -1) * z))


def centroid(p):
    a = area(p)
    if abs(a) < 1e-6:
        return p.mean(axis=0)
    x, z = p[:, 0], p[:, 1]
    x1, z1 = np.roll(x, -1), np.roll(z, -1)
    c = x * z1 - x1 * z
    return np.array([np.sum((x + x1) * c), np.sum((z + z1) * c)]) / (6 * a)


def hull(p):
    pts = sorted(set(map(tuple, np.round(p, 3).tolist())))
    if len(pts) < 3:
        return np.array(pts)

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for q in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], q) <= 0:
            lo.pop()
        lo.append(q)
    for q in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], q) <= 0:
            up.pop()
        up.append(q)
    return np.array(lo[:-1] + up[:-1])


def min_rect(p):
    """the smallest rectangle round a polygon: centre, unit axis u (the long side), half sizes (a along u, b)"""
    h = hull(p)
    if len(h) < 3:
        c = p.mean(axis=0)
        return c, np.array([1.0, 0.0]), 0.5, 0.5
    best = None
    for k in range(len(h)):
        e = h[(k + 1) % len(h)] - h[k]
        L = math.hypot(e[0], e[1])
        if L < 1e-6:
            continue
        u = e / L
        v = np.array([-u[1], u[0]])
        pu, pv = h @ u, h @ v
        ar = (pu.max() - pu.min()) * (pv.max() - pv.min())
        if best is None or ar < best[0] - 1e-9:
            best = (ar, u, v, pu.min(), pu.max(), pv.min(), pv.max())
    _, u, v, u0, u1, v0, v1 = best
    c = u * (u0 + u1) / 2 + v * (v0 + v1) / 2
    a, b = (u1 - u0) / 2, (v1 - v0) / 2
    if b > a:
        u, v, a, b = v, -u, b, a
    return c, u, a, b


def rect_pts(c, u, a, b):
    """a rectangle's corners, anticlockwise seen from above (x east, z south: negative shoelace)"""
    v = np.array([-u[1], u[0]])
    return np.array([c - u * a - v * b, c + u * a - v * b, c + u * a + v * b, c - u * a + v * b])


def dp(p, tol):
    """Douglas-Peucker on a closed ring (keeps at least 3 points)"""
    n = len(p)
    if n <= 4:
        return p
    far = int(np.argmax(((p - p[0]) ** 2).sum(axis=1)))
    keep = np.zeros(n, bool)
    keep[0] = keep[far] = True

    def rec(seq):
        stack = [(0, len(seq) - 1)]
        while stack:
            i, j = stack.pop()
            if j - i < 2:
                continue
            pa, pb = p[seq[i]], p[seq[j]]
            e = pb - pa
            L = math.hypot(*e)
            q = p[seq[i + 1:j]] - pa
            dist = np.abs(q[:, 0] * e[1] - q[:, 1] * e[0]) / L if L > 1e-9 else np.hypot(q[:, 0], q[:, 1])
            k = int(np.argmax(dist))
            if dist[k] > tol:
                keep[seq[i + 1 + k]] = True
                stack.append((i, i + 1 + k))
                stack.append((i + 1 + k, j))
    rec(np.arange(0, far + 1))
    rec(np.concatenate([np.arange(far, n), [0]]))
    out = p[keep]
    return out if len(out) >= 3 else p


def scale_about(p, c, s):
    return c + (p - c) * s


def pip(px, pz, ring):
    """points in a polygon (even-odd), vectorised over the points"""
    x, z = ring[:, 0], ring[:, 1]
    x1, z1 = np.roll(x, -1), np.roll(z, -1)
    inside = np.zeros(len(px), bool)
    for k in range(len(x)):
        cond = (z[k] > pz) != (z1[k] > pz)
        with np.errstate(divide="ignore", invalid="ignore"):
            xi = x[k] + (pz - z[k]) * (x1[k] - x[k]) / (z1[k] - z[k])
        inside ^= cond & (px < xi)
    return inside


# ---------------------------------------------------------------- the inputs

def load_tiles():
    idx = json.load(open(os.path.join(ROOT, "public", "assets", "real", "index.json")))
    tiles = {}
    for i, j, _, _ in idx["tiles"]:
        t = bs.decode_tile(open(os.path.join(TILES, f"{i}_{j}.bin"), "rb").read())
        roads = []
        for r in t["roads"]:
            roads.append({"way": r["way"], "cls": r["cls"], "w": r["width"], "one": r["oneWay"], "rb": r["roundabout"],
                          "br": r["bridge"], "tu": r["tunnel"], "a": r["a"], "b": r["b"], "name": r["name"],
                          "p": np.stack([np.array(r["x"], float) / bs.Q, np.array(r["z"], float) / bs.Q], axis=1)})
        nodes = {n["id"]: (n["x"] / bs.Q, n["z"] / bs.Q, n["degree"], n["kind"]) for n in t["nodes"]}
        coast = [np.stack([np.array(x, float) / bs.Q, np.array(z, float) / bs.Q], axis=1) for x, z in t["coast"]]
        tiles[(i, j)] = {"roads": roads, "nodes": nodes, "ground": t["ground"], "coast": coast}
    ground = {(i, j): g for i, j, g in idx["ground"]}
    return tiles, ground


def osm_kind(t, a):
    b = t.get("building", "yes")
    if t.get("amenity") == "place_of_worship" and t.get("religion", "muslim") == "muslim":
        return "mosque"
    if b in KIND_OF:
        return KIND_OF[b]
    if t.get("amenity") in AMENITY_KIND:
        return AMENITY_KIND[t["amenity"]]
    if t.get("shop") == "supermarket":
        return "coop"
    if t.get("shop") == "mall":
        return "mall"
    if t.get("shop"):
        return "commercial"
    return None  # "yes": by the zone


def num(s):
    return bs.num(s)


def tidy():
    """memory that's done with handed back to the system, before the workers are forked"""
    gc.collect()
    gc.freeze()     # (so the workers' collectors leave the pages they share with this process alone)
    try:
        import ctypes
        ctypes.CDLL("libc.so.6").malloc_trim(0)
    except (OSError, AttributeError):
        pass        # (not glibc: no matter)


def load_buildings():
    """the mapped outlines (read in a process of its own: the 180,000 elements' JSON would leave this one's
    memory in holes, five times what the outlines need)"""
    with Pool(1) as pool:
        recs, pts, off = pool.apply(_read_buildings)
    for k, b in enumerate(recs):
        b["p"] = pts[off[k]:off[k + 1]]
    return recs


def _read_buildings():
    out, pts, off = [], [], [0]
    for e in bs.load_json_gz("osm-buildings.json.gz"):
        g = e.get("geometry")
        if not g or len(g) < 4:
            continue
        x, z = bs.world([p["lon"] for p in g], [p["lat"] for p in g])
        p = np.stack([x, z], axis=1)
        if np.allclose(p[0], p[-1]):
            p = p[:-1]
        # (duplicate points out)
        keep = np.ones(len(p), bool)
        keep[1:] = np.hypot(*(p[1:] - p[:-1]).T) > 0.05
        p = p[keep]
        if len(p) < 3:
            continue
        a = area(p)
        if abs(a) < 4:
            continue
        if a > 0:   # anticlockwise seen from above (x east, z south): negative shoelace
            p = p[::-1]
        p = dp(p, 0.25)
        t = e.get("tags", {})
        lv = num(t.get("building:levels"))
        ht = num(t.get("height"))
        c = centroid(p)
        pts.append(p)
        off.append(off[-1] + len(p))
        out.append({"id": e["id"], "c": (float(c[0]), float(c[1])), "area": abs(a), "kind": osm_kind(t, a), "raw": t.get("building", "yes"),
                    "levels": int(lv) if lv and 0 < lv < 120 else None, "height": ht if ht and 1 < ht < 500 else None,
                    "name": t.get("name:en") or t.get("name"), "tile": (int(math.floor(c[0] / TILE)), int(math.floor(c[1] / TILE)))})
    return out, np.concatenate(pts), off


def load_places():
    out = []
    for e in bs.load_json_gz("osm-places.json.gz"):
        t = e["tags"]
        if t.get("place") not in ("suburb", "town", "city", "village"):
            continue
        x, z = bs.world([e["lon"]], [e["lat"]])
        name = t.get("name:en") or t.get("name") or ""
        out.append({"name": name, "x": float(x[0]), "z": float(z[0]), "place": t["place"]})
    return out


def load_area_polys():
    stats = {}
    out = []
    for kind, name, ring in bs.load_areas(stats):
        p = np.array(ring, float)
        if len(p) < 3:
            continue
        out.append({"kind": kind, "name": name, "p": p, "c": centroid(p), "lo": p.min(axis=0), "hi": p.max(axis=0),
                    "area": abs(area(p))})
    return out


# ---------------------------------------------------------------- ESA WorldCover: where the land is built on

def worldcover():
    """WorldCover 2021's classes over Kuwait (uint8, WC_PX pixels a degree, row 0 at WC_N, column 0 at
    WC_W), read from the cache; the first run downloads the four 3 x 3 degree tiles Kuwait is in
    (about 260 MB, from ESA's open bucket) and crops them, once"""
    os.makedirs(WC_CACHE, exist_ok=True)
    path = os.path.join(WC_CACHE, "kuwait.npy")
    if os.path.exists(path):
        return np.load(path, mmap_mode="r")
    import urllib.request
    H, W = round((WC_N - WC_S) * WC_PX), round((WC_E - WC_W) * WC_PX)
    out = np.lib.format.open_memmap(path + ".tmp.npy", mode="w+", dtype=np.uint8, shape=(H, W))
    for name in WC_TILES:
        lat, lon = int(name[1:3]), int(name[4:7])
        f = os.path.join(WC_CACHE, f"ESA_WorldCover_10m_2021_v200_{name}_Map.tif")
        if not os.path.exists(f):
            log(f"  downloading WorldCover {name} …")
            with urllib.request.urlopen(WC_URL.format(name), timeout=600) as r, open(f + ".tmp", "wb") as o:
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    o.write(b)
            os.replace(f + ".tmp", f)
        # (3 x 3 degrees, row 0 at lat + 3, column 0 at lon: only the picture's own tiles over the crop decoded)
        r0, c0 = round((lat + 3 - WC_N) * WC_PX), round((WC_W - lon) * WC_PX)
        with open(f, "rb") as fh:
            get = _tiff_tags(fh)
            iw, ih, tw, th, comp = (get(k)[0] for k in (256, 257, 322, 323, 259))
            try:
                pred = get(317)[0]
            except KeyError:
                pred = 1
            offs, cnts = get(324), get(325)
            ntx = (iw + tw - 1) // tw
            for tr in range(max(0, r0) // th, (min(ih, r0 + H) + th - 1) // th):
                for tc in range(max(0, c0) // tw, (min(iw, c0 + W) + tw - 1) // tw):
                    k = tr * ntx + tc
                    if not cnts[k]:
                        continue
                    t = _tiff_tile(fh, offs[k], cnts[k], tw, th, comp, pred)
                    y, x = tr * th - r0, tc * tw - c0
                    ya, yb, xa, xb = max(0, y), min(H, y + th, ih - r0), max(0, x), min(W, x + tw, iw - c0)
                    if ya < yb and xa < xb:
                        out[ya:yb, xa:xb] = t[ya - y:yb - y, xa - x:xb - x]
    out.flush()
    del out
    os.replace(path + ".tmp.npy", path)
    return np.load(path, mmap_mode="r")


def _tiff_tags(f):
    """the first IFD of a little-endian TIFF or BigTIFF: get(tag) -> its values"""
    f.seek(0)
    h = f.read(16)
    big = h[:4] == b"II+\x00"
    if not big and h[:4] != b"II*\x00":
        raise ValueError("not a little-endian TIFF")
    if big:
        f.seek(struct.unpack("<Q", h[8:16])[0])
        n, ent, vs = struct.unpack("<Q", f.read(8))[0], "<HHQQ", 8
    else:
        f.seek(struct.unpack("<I", h[4:8])[0])
        n, ent, vs = struct.unpack("<H", f.read(2))[0], "<HHII", 4
    tags = {}
    for _ in range(n):
        code, typ, cnt, val = struct.unpack(ent, f.read(struct.calcsize(ent)))
        tags[code] = (typ, cnt, val)

    def get(code):
        typ, cnt, val = tags[code]
        w, fmt = {1: (1, "B"), 3: (2, "H"), 4: (4, "I"), 12: (8, "d"), 16: (8, "Q")}[typ]
        if w * cnt <= vs:
            raw = struct.pack("<Q" if big else "<I", val)[:w * cnt]
        else:
            f.seek(val)
            raw = f.read(w * cnt)
        return struct.unpack(f"<{cnt}{fmt}", raw)
    return get


def _tiff_tile(f, off, cnt, tw, th, comp, pred):
    """one tile of a tiled 8-bit TIFF, decoded by Pillow (as a TIFF of its own)"""
    import io
    f.seek(off)
    data = f.read(cnt)
    ents = [(256, 3, 1, tw), (257, 3, 1, th), (258, 3, 1, 8), (259, 3, 1, comp), (262, 3, 1, 1), (277, 3, 1, 1),
            (317, 3, 1, pred), (322, 3, 1, tw), (323, 3, 1, th), (324, 4, 1, 8 + 2 + 12 * 11 + 4), (325, 4, 1, cnt)]
    b = bytearray(b"II*\x00" + struct.pack("<I", 8) + struct.pack("<H", len(ents)))
    for e in ents:
        b += struct.pack("<HHII", *e)
    b += b"\0\0\0\0" + data
    return np.asarray(Image.open(io.BytesIO(bytes(b))))


def utm(lat, lon, zone):
    """WGS 84 latitude, longitude (degrees) to UTM easting, northing (m), northern hemisphere"""
    a, f, k0 = 6378137.0, 1 / 298.257223563, 0.9996
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    p = np.radians(lat)
    lam = np.radians(lon) - math.radians(zone * 6 - 183)
    s, c = np.sin(p), np.cos(p)
    N = a / np.sqrt(1 - e2 * s * s)
    T = np.tan(p) ** 2
    C = ep2 * c * c
    A = c * lam
    e4, e6 = e2 * e2, e2 * e2 * e2
    M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * p - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * np.sin(2 * p)
             + (15 * e4 / 256 + 45 * e6 / 1024) * np.sin(4 * p) - (35 * e6 / 3072) * np.sin(6 * p))
    x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000.0
    y = k0 * (M + N * np.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24
                                   + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720))
    return x, y


def landcover_2024():
    """Impact Observatory's 2024 land cover (10 m, its classes LC_*) resampled onto WorldCover's grid over
    Kuwait (the nearest pixel), read from the cache; the first run downloads its two UTM zones' files
    (~300 MB) and resamples them, once"""
    path = os.path.join(WC_CACHE, "lulc2024.npy")
    if os.path.exists(path):
        return np.load(path, mmap_mode="r")
    import urllib.request
    H, W = round((WC_N - WC_S) * WC_PX), round((WC_E - WC_W) * WC_PX)
    out = np.zeros((H, W), np.uint8)
    lon_c = WC_W + (np.arange(W) + 0.5) / WC_PX
    for zone, (lo0, lo1) in LC_ZONES.items():
        name = f"{zone}R_20240101-20241231.tif"
        f = os.path.join(WC_CACHE, name)
        if not os.path.exists(f):
            log(f"  downloading the 2024 land cover, zone {zone} …")
            with urllib.request.urlopen(LC_URL.format(name), timeout=600) as r, open(f + ".tmp", "wb") as o:
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    o.write(b)
            os.replace(f + ".tmp", f)
        cols = np.nonzero((lon_c >= lo0) & (lon_c < lo1))[0]
        if not len(cols):
            continue
        with open(f, "rb") as fh:
            get = _tiff_tags(fh)
            iw, ih, tw, th = get(256)[0], get(257)[0], get(322)[0], get(323)[0]
            comp = get(259)[0]
            try:
                pred = get(317)[0]
            except KeyError:
                pred = 1
            e0, n0 = get(33922)[3], get(33922)[4]
            px = get(33550)[0]
            offs, cnts = get(324), get(325)
            ntx = (iw + tw - 1) // tw
            # the zone's pixels the crop needs (its corners and edges), and the tiles they're in
            lat_e = np.array([WC_N, WC_S, WC_N, WC_S, (WC_N + WC_S) / 2, (WC_N + WC_S) / 2])
            lon_e = np.array([lon_c[cols[0]], lon_c[cols[0]], lon_c[cols[-1]], lon_c[cols[-1]], lon_c[cols[0]], lon_c[cols[-1]]])
            ex, ny = utm(lat_e, lon_e, zone)
            c0 = max(0, int((ex.min() - e0) / px) - 2)
            c1 = min(iw, int((ex.max() - e0) / px) + 3)
            r0 = max(0, int((n0 - ny.max()) / px) - 2)
            r1 = min(ih, int((n0 - ny.min()) / px) + 3)
            t_c0, t_c1, t_r0, t_r1 = c0 // tw, (c1 - 1) // tw, r0 // th, (r1 - 1) // th
            A = np.zeros(((t_r1 - t_r0 + 1) * th, (t_c1 - t_c0 + 1) * tw), np.uint8)
            for tr in range(t_r0, t_r1 + 1):
                for tc in range(t_c0, t_c1 + 1):
                    k = tr * ntx + tc
                    if cnts[k]:
                        A[(tr - t_r0) * th:(tr - t_r0 + 1) * th, (tc - t_c0) * tw:(tc - t_c0 + 1) * tw] = \
                            _tiff_tile(fh, offs[k], cnts[k], tw, th, comp, pred)
        ax0, ay0 = e0 + t_c0 * tw * px, n0 - t_r0 * th * px
        for r in range(0, H, 400):
            lat = WC_N - (np.arange(r, min(H, r + 400)) + 0.5) / WC_PX
            LA, LO = np.meshgrid(lat, lon_c[cols], indexing="ij")
            x, y = utm(LA, LO, zone)
            ci = np.floor((x - ax0) / px).astype(np.int64)
            ri = np.floor((ay0 - y) / px).astype(np.int64)
            ok = (ci >= 0) & (ci < A.shape[1]) & (ri >= 0) & (ri < A.shape[0])
            v = np.zeros(ci.shape, np.uint8)
            v[ok] = A[ri[ok], ci[ok]]
            out[r:r + len(lat), cols[0]:cols[-1] + 1] = v
        del A
    np.save(path + ".tmp.npy", out)
    os.replace(path + ".tmp.npy", path)
    return np.load(path, mmap_mode="r")


def land_block(r0, r1, c0, c1):
    """the land's class (WorldCover's codes) over rows r0..r1, columns c0..c1 of the 10 m grid: WorldCover
    2021's, except where it has bare ground (or shrubs, grass) that the 2024 land cover has built on in
    a part of the country that was mostly not built on in 2021 (NEW_R round it under NEW_MAX built-up),
    is mostly built on now (NEW_AREA) and was no farmland (under NEW_GREEN green): a suburb built since,
    there it's built-up. (In the towns of 2021 the 2024 land cover's built area runs
    over the vacant plots and car parks between the buildings, so it's not taken there.)"""
    wc, lc = G["wc"], G["lc"]
    H, W = wc.shape
    pad = int(round(NEW_R / 9.0))
    a0, a1, b0, b1 = max(0, r0 - pad), min(H, r1 + pad), max(0, c0 - pad), min(W, c1 + pad)
    if a0 >= a1 or b0 >= b1:
        return np.zeros((r1 - r0, c1 - c0), np.uint8)
    w = np.asarray(wc[a0:a1, b0:b1])
    l = np.asarray(lc[a0:a1, b0:b1])
    ri = np.arange(w.shape[0])
    ci = np.arange(w.shape[1])
    y0, y1 = np.clip(ri - pad, 0, w.shape[0]), np.clip(ri + pad + 1, 0, w.shape[0])
    x0, x1 = np.clip(ci - pad, 0, w.shape[1]), np.clip(ci + pad + 1, 0, w.shape[1])
    n = (y1 - y0)[:, None] * (x1 - x0)[None, :]

    def share(m):   # (the share of the pixels within NEW_R that m is true of)
        S = np.zeros((m.shape[0] + 1, m.shape[1] + 1), np.int32)
        S[1:, 1:] = m.astype(np.int32).cumsum(0).cumsum(1)
        return (S[y1][:, x1] - S[y0][:, x1] - S[y1][:, x0] + S[y0][:, x0]) / n
    lb = l == LC_BUILT
    # (and a district of it, not the strip it has along every road through the desert)
    # (and not the farms, green in 2021, whose houses and sheds the 2024 land cover runs into one)
    new = lb & np.isin(w, (WC_BARE, 20, 30)) & (share(w == WC_BUILT) < NEW_MAX) & (share(lb) >= NEW_AREA)
    new &= share(np.isin(w, WC_GREEN)) < NEW_GREEN
    w = np.where(new, WC_BUILT, w).astype(np.uint8)
    out = np.zeros((r1 - r0, c1 - c0), np.uint8)
    i0, i1, j0, j1 = max(r0, 0), min(r1, H), max(c0, 0), min(c1, W)
    if i0 < i1 and j0 < j1:
        out[i0 - r0:i1 - r0, j0 - c0:j1 - c0] = w[i0 - a0:i1 - a0, j0 - b0:j1 - b0]
    return out


def wc_window(win):
    """the land's class (land_block) at every pixel of a window (the nearest 10 m pixel: rows go with z,
    columns with x, so it's two index lists); 0 outside the crop"""
    c = (np.arange(win.n) + 0.5) * RES
    lat = bs.LAT0 - (win.z0 + c) / bs.M_LAT
    lon = bs.LON0 + (win.x0 + c) / bs.M_LON
    rr = np.floor((WC_N - lat) * WC_PX).astype(np.int64)
    cc = np.floor((lon - WC_W) * WC_PX).astype(np.int64)
    r0, r1, c0, c1 = int(rr.min()), int(rr.max()) + 1, int(cc.min()), int(cc.max()) + 1
    blk = land_block(r0, r1, c0, c1)
    return blk[np.ix_(rr - r0, cc - c0)]


def cover(win, W, p):
    """the share of a polygon's pixels (those in the window) of each class that counts: (built-up, bare,
    green), 0..1"""
    mk = win.mask(p)
    if mk is None:
        return 0.0, 1.0, 0.0
    cl = win.clip(mk)
    if cl is None:
        return 0.0, 1.0, 0.0
    sl, m, _ = cl
    v = W[sl][m]
    if not len(v):
        return 0.0, 1.0, 0.0
    n = float(len(v))
    return (float(np.count_nonzero(v == WC_BUILT)) / n, float(np.count_nonzero(v == WC_BARE)) / n,
            float(np.count_nonzero(np.isin(v, WC_GREEN))) / n)


# ---------------------------------------------------------------- service lanes (HOT's highway=service)

def load_lanes(tiles):
    """the service lanes (driveways, back lanes, the lanes through compounds and car parks), by the tiles
    they cross: from the street tiles when they carry them (class "service": taken out of the tiles'
    roads, the lanes having their own rules here), else from the HOT export itself"""
    by_tile = defaultdict(list)
    lanes = []
    for k, t in tiles.items():
        keep = []
        for r in t["roads"]:
            (lanes if r["cls"] == "service" else keep).append(r)
        t["roads"] = keep
    if lanes:
        src = "the street tiles"
        seen = set()
        out = []
        for r in lanes:
            key = (r["way"], round(float(r["p"][0][0]), 1), round(float(r["p"][0][1]), 1))
            if key in seen:
                continue
            seen.add(key)
            out.append(dict(r, one=False, rb=False, tiled=True))
        lanes = out
    else:
        src = "the HOT export"
        db = bs.open_gpkg()
        for g, oid in db.execute("select geom, id from roads where highway = 'service'"):
            if g is None:
                continue
            t, geoms = bs.wkb_geoms(g)
            if t != 2:
                continue
            typ, _, num_ = oid.partition("/")
            wid = int(num_) if typ == "way" else 0
            for gg in geoms:
                if len(gg) < 2:
                    continue
                x, z = bs.world(gg[:, 0], gg[:, 1])
                p = np.stack([x, z], axis=1)
                keep = np.ones(len(p), bool)
                keep[1:] = np.hypot(*(p[1:] - p[:-1]).T) > 0.05
                p = p[keep]
                if len(p) < 2:
                    continue
                lanes.append({"way": wid, "cls": "service", "w": LANE_W, "one": False, "rb": False, "br": False,
                              "tu": False, "a": None, "b": None, "name": None, "p": p})
    for r in lanes:
        lo, hi = r["p"].min(axis=0), r["p"].max(axis=0)
        for a in range(int(math.floor(lo[0] / TILE)), int(math.floor(hi[0] / TILE)) + 1):
            for b in range(int(math.floor(lo[1] / TILE)), int(math.floor(hi[1] / TILE)) + 1):
                by_tile[(a, b)].append(r)
    return by_tile, src, len(lanes)


def lanes_near(i, j, d=1):
    seen = set()
    for k in tiles_near(i, j, d):
        for r in G["lanes"].get(k, []):
            if id(r) not in seen:
                seen.add(id(r))
                yield r


def lane_clearance(r):
    """a lane's half width and its verge (no kerb, no pavement: the street builder lays a lane plain)"""
    return r["w"] / 2 + LANE_SIDE


def lane_mask(win):
    """the service lanes round a window (and their verges, and SAFE)"""
    im = Image.new("L", (win.n, win.n), 0)
    d = ImageDraw.Draw(im)
    lo = np.array([win.x0, win.z0]) - 20
    hi = lo + TILE + 2 * MARGIN + 40
    for r in lanes_near(win.i, win.j):
        p = r["p"]
        if (p.max(axis=0) < lo).any() or (p.min(axis=0) > hi).any():
            continue
        c = lane_clearance(r) + SAFE
        pts = [(float(a), float(b)) for a, b in win.px(p)]
        d.line(pts, fill=255, width=max(1, int(math.ceil(2 * c / RES))), joint="curve")
        rp = c / RES
        for a, b in (pts[0], pts[-1]):
            d.ellipse([a - rp, b - rp, a + rp, b + rp], fill=255)
    return np.asarray(im, np.uint8) > 0


# ---------------------------------------------------------------- rasters

class Win:
    """a tile's window: the tile and MARGIN round it, in RES pixels"""

    def __init__(self, i, j):
        self.i, self.j = i, j
        self.x0, self.z0 = i * TILE - MARGIN, j * TILE - MARGIN
        self.n = int(round((TILE + 2 * MARGIN) / RES))

    def px(self, p):
        return (np.asarray(p, float) - [self.x0, self.z0]) / RES

    def mask(self, p, grow=0):
        """the pixels of a polygon (world points): (r0, c0, bool array), or None off the window"""
        q = self.px(p)
        lo = np.floor(q.min(axis=0)).astype(int) - 1 - grow
        hi = np.ceil(q.max(axis=0)).astype(int) + 2 + grow
        if hi[0] <= 0 or hi[1] <= 0 or lo[0] >= self.n or lo[1] >= self.n:
            return None
        w, h = int(hi[0] - lo[0]), int(hi[1] - lo[1])
        if w <= 0 or h <= 0 or w > 6000 or h > 6000:
            return None
        im = Image.new("1", (w, h), 0)
        d = ImageDraw.Draw(im)
        pts = [(float(a - lo[0]), float(b - lo[1])) for a, b in q]
        d.polygon(pts, fill=1, outline=1)
        if grow:
            d.line(pts + [pts[0]], fill=1, width=2 * grow + 1)
        m = np.asarray(im, bool)
        return int(lo[1]), int(lo[0]), m

    def clip(self, mk):
        """(window slice, mask slice) of a mask, cut to the window (None if nothing's in it)"""
        r0, c0, m = mk
        r1, c1 = r0 + m.shape[0], c0 + m.shape[1]
        a0, b0 = max(r0, 0), max(c0, 0)
        a1, b1 = min(r1, self.n), min(c1, self.n)
        if a0 >= a1 or b0 >= b1:
            return None
        return (slice(a0, a1), slice(b0, b1)), m[a0 - r0:a1 - r0, b0 - c0:b1 - c0], (a0 > r0 or b0 > c0 or a1 < r1 or b1 < c1)


def erode(m, k):
    for _ in range(k):
        e = m.copy()
        e[1:, :] &= m[:-1, :]
        e[:-1, :] &= m[1:, :]
        e[:, 1:] &= m[:, :-1]
        e[:, :-1] &= m[:, 1:]
        e[0, :] = e[-1, :] = False
        e[:, 0] = e[:, -1] = False
        m = e
    return m


def clearance(r):
    """a road's half width to the back of its pavement, m"""
    side, _ = STYLE.get(r["cls"], (2.5, 5))
    return r["w"] / 2 + KERB_W + (1.5 if r["rb"] else side)


def junction_r(roads):
    """how far round a junction the corners' pavements reach (the corner fillets, a little over)"""
    R = 0.0
    for r in roads:
        side, rad = STYLE.get(r["cls"], (2.5, 5))
        h, s = r["w"] / 2, KERB_W + side
        R = max(R, (h + rad) * math.sqrt(2) - (rad - s), h + s)
    return R + SAFE


def neighbourhood(tiles, i, j, d=1):
    for a in range(i - d, i + d + 1):
        for b in range(j - d, j + d + 1):
            t = tiles.get((a, b))
            if t is not None:
                yield (a, b), t


def road_mask(win, tiles):
    """the streets' carriageways, kerbs, pavements (and SAFE), and the corners round the junctions"""
    im = Image.new("L", (win.n, win.n), 0)
    d = ImageDraw.Draw(im)
    lo = np.array([win.x0, win.z0]) - 40
    hi = lo + TILE + 2 * MARGIN + 80
    at_node = defaultdict(list)
    for _, t in neighbourhood(tiles, win.i, win.j):
        for r in t["roads"]:
            p = r["p"]
            if (p.max(axis=0) < lo).any() or (p.min(axis=0) > hi).any():
                continue
            c = clearance(r) + SAFE
            q = win.px(p)
            wpx = max(1, int(math.ceil(2 * c / RES)))
            pts = [(float(a), float(b)) for a, b in q]
            if len(pts) >= 2:
                d.line(pts, fill=255, width=wpx, joint="curve")
            rp = c / RES
            for a, b in (pts[0], pts[-1]):
                d.ellipse([a - rp, b - rp, a + rp, b + rp], fill=255)
            at_node[r["a"]].append(r)
            at_node[r["b"]].append(r)
    for _, t in neighbourhood(tiles, win.i, win.j):
        for nid, (x, z, deg, kind) in t["nodes"].items():
            rs = at_node.get(nid)
            if not rs or deg < 3 or kind == "edge":
                continue
            R = junction_r(rs) / RES
            a, b = win.px([[x, z]])[0]
            d.ellipse([a - R, b - R, a + R, b + R], fill=255)
    return np.asarray(im, np.uint8) > 0


def label_runs(free):
    """connected components (4-neighbour) of a boolean picture: (labels per pixel as int32, component count)"""
    H, W = free.shape
    pad = np.zeros((H, W + 2), np.int8)
    pad[:, 1:-1] = free
    d = np.diff(pad, axis=1)
    sr, sc = np.nonzero(d == 1)
    er, ec = np.nonzero(d == -1)
    n = len(sr)
    lab = np.zeros((H, W), np.int32)
    if n == 0:
        return lab, 0
    # pairs of runs in consecutive rows that overlap (keys row x (W + 2) + column: one sorted list for all rows)
    S = W + 2
    ekey = sr.astype(np.int64) * S + ec
    skey = sr.astype(np.int64) * S + sc
    up = sr > 0
    bi = np.nonzero(up)[0]
    first = np.searchsorted(ekey, (sr[bi] - 1).astype(np.int64) * S + sc[bi], side="right")
    last = np.searchsorted(skey, (sr[bi] - 1).astype(np.int64) * S + ec[bi], side="left") - 1
    cnt = np.maximum(last - first + 1, 0)
    pa, pb = [], []
    if cnt.sum():
        rep_b = np.repeat(bi, cnt)
        off = np.arange(int(cnt.sum())) - np.repeat(np.cumsum(cnt) - cnt, cnt)
        pa.append(np.repeat(first, cnt) + off)
        pb.append(rep_b)
    L = np.arange(n)
    if pa:
        A = np.concatenate(pa)
        B = np.concatenate(pb)
        while True:
            m = np.minimum(L[A], L[B])
            old = L.copy()
            np.minimum.at(L, A, m)
            np.minimum.at(L, B, m)
            L = L[L]
            L = L[L]
            if np.array_equal(L, old):
                break
    uniq, comp = np.unique(L, return_inverse=True)
    comp = comp + 1
    # paint the runs: each label put in where its run starts and taken out where it ends, and summed along
    del lab
    start = sr.astype(np.int64) * W + sc
    p = np.zeros(H * W + 1, np.int32)
    p[start] += comp.astype(np.int32)
    p[start + (ec - sc)] -= comp.astype(np.int32)
    np.cumsum(p, out=p)
    return p[:-1].reshape(H, W), len(uniq)


def sea_mask(win, tiles, ground):
    """the sea in a window (only where a coast runs near): bool picture, or None (all land)"""
    any_coast = False
    for (a, b), t in neighbourhood(tiles, win.i, win.j):
        if t["coast"]:
            any_coast = True
    any_sea = any(ground.get((a, b), 1) != 1 for a in range(win.i - 1, win.i + 2) for b in range(win.j - 1, win.j + 2))
    if not any_coast:
        if ground.get((win.i, win.j), 1) == 0:
            return np.ones((win.n, win.n), bool)
        return None if not any_sea else None
    im = Image.new("1", (win.n, win.n), 0)
    d = ImageDraw.Draw(im)
    segs = []
    for _, t in neighbourhood(tiles, win.i, win.j):
        for c in t["coast"]:
            q = win.px(c)
            d.line([(float(a), float(b)) for a, b in q], fill=1, width=3)
            segs.append(q)
    line = np.asarray(im, bool)
    lab, n = label_runs(~line)
    if n == 0:
        return None
    vote = np.zeros(n + 1)
    for q in segs:
        if len(q) < 2:
            continue
        mid = (q[1:] + q[:-1]) / 2
        e = q[1:] - q[:-1]
        L = np.hypot(e[:, 0], e[:, 1]) + 1e-9
        # the land is on the way's left seen from above, north up: with x east and z south (the pixels'
        # rows run south) that's (e_z, -e_x)
        nrm = np.stack([e[:, 1], -e[:, 0]], axis=1) / L[:, None]
        for sgn, v in ((1, -1.0), (-1, 1.0)):
            pt = np.round(mid + sgn * nrm * 4).astype(int)
            ok = (pt[:, 0] >= 0) & (pt[:, 0] < win.n) & (pt[:, 1] >= 0) & (pt[:, 1] < win.n)
            ids = lab[pt[ok, 1], pt[ok, 0]]
            np.add.at(vote, ids, v)
    sea = vote[lab] > 0
    sea &= lab > 0
    # (components no coast touches: the tile's ground says)
    untouched = np.zeros(n + 1, bool)
    untouched[1:] = vote[1:] == 0
    if untouched.any():
        g = ground.get((win.i, win.j), 1)
        if g == 0:
            sea |= untouched[lab]
    return sea | line


# ---------------------------------------------------------------- the world model shared by the passes

G = {}   # filled in main(): tiles, ground, buildings by tile, areas, places, results


def tiles_near(i, j, d=1):
    return [(a, b) for a in range(i - d, i + d + 1) for b in range(j - d, j + d + 1)]


def phase_of(k):
    return (k[0] % 2) + 2 * (k[1] % 2)


def draw_into(win, arr, p, grow=0):
    mk = win.mask(p, grow)
    if mk is None:
        return
    cl = win.clip(mk)
    if cl is None:
        return
    sl, m, _ = cl
    arr[sl] |= m


def hits(win, arrs, p, shrink_px=1, grow=0):
    """how many of a polygon's pixels (eroded) fall on any of the pictures; off the window counts as a hit"""
    mk = win.mask(p, grow)
    if mk is None:
        return 10 ** 6
    r0, c0, m = mk
    if shrink_px:
        m = erode(m, shrink_px)
    cl = win.clip((r0, c0, m))
    if cl is None:
        return 10 ** 6
    sl, mm, cut = cl
    n = 0
    if cut:
        n += int(m.sum() - mm.sum())
    for a in arrs:
        n += int(np.count_nonzero(a[sl] & mm))
    return n


def zone_raster(win):
    """the zone at every 4 m of the window (by the mapped land use): a small int picture, codes in ZCODE"""
    s = 8   # pixels of RES per zone pixel
    n = win.n // s + 1
    im = Image.new("L", (n, n), 0)
    d = ImageDraw.Draw(im)
    lo = np.array([win.x0, win.z0])
    hi = lo + TILE + 2 * MARGIN
    order = []
    for k in tiles_near(win.i, win.j, 2):
        for a in G["areas_by_tile"].get(k, []):
            order.append(a)
    seen = set()
    order = [a for a in order if not (id(a) in seen or seen.add(id(a)))]
    # big first, so small areas (a park in a residential area) win
    order.sort(key=lambda a: -a["area"])
    for a in order:
        if (a["hi"] < lo).any() or (a["lo"] > hi).any():
            continue
        z = AREA_ZONE.get(a["kind"]) or ("none" if a["kind"] in RESERVED else None)
        if z is None:
            continue
        q = (a["p"] - lo) / (RES * s)
        d.polygon([(float(x), float(y)) for x, y in q], fill=ZCODE[z])
    return np.asarray(im, np.uint8), s


ZONES = ["", "villa", "apartment", "commercial", "city", "industrial", "farm", "none", "pens"]
ZCODE = {z: k for k, z in enumerate(ZONES)}


def place_dist(x, z):
    """how far the nearest suburb's or town's centre is, m"""
    P = G["places_xy"]
    return float(np.min(np.hypot(P[:, 0] - x, P[:, 1] - z)))


def zone_at(win, zr, x, z, fill=None, own=None):
    """the zone at a point: the mapped land use's, else the street block's own (housing.py: villas or flats,
    or what the suburb is), else a town's (streets dense enough), else (given fill: WorldCover's window and the neighbours' character) the neighbours'
    character where the ground round it is built on, else None (the desert). own: its street block's, where it's known"""
    zz = _zone_at(win, zr, x, z, own)
    if zz == "none!":   # (a suburb of no houses: the university's, the hospitals', the airport)
        return "none"
    if zz is None and fill is not None:
        W, char = fill
        c = win.px([[x, z]])[0]
        h = int(BUILT_R / RES)
        a0, b0 = int(c[0]) - h, int(c[1]) - h
        if 0 <= a0 and 0 <= b0 and a0 + 2 * h <= win.n and b0 + 2 * h <= win.n:
            v = W[b0:b0 + 2 * h:4, a0:a0 + 2 * h:4]
            if np.count_nonzero(v == WC_BUILT) >= BUILT_TOWN * v.size:
                return char
    return zz


def _zone_at(win, zr, x, z, own=None):
    r, s = zr
    a = int((x - win.x0) / (RES * s))
    b = int((z - win.z0) / (RES * s))
    code = 0
    if 0 <= a < r.shape[1] and 0 <= b < r.shape[0]:
        code = int(r[b, a])
    own = own or G["homes"].zone(x, z)     # (housing.py: the suburb's own, its street blocks villas or flats)
    if code and ZONES[code] != "villa":
        return ZONES[code]
    if own == "none":
        return "none!"
    if own:
        return own
    if code or place_dist(x, z) < SUBURB_NEAR:
        return "villa"
    ti, tj = int(math.floor(x / TILE)), int(math.floor(z / TILE))
    if G["density"].get((ti, tj), 0) >= TOWN_DENSITY or G["bcount"].get((ti, tj), 0) >= 40:
        return "villa"
    return None


# ---------------------------------------------------------------- pass 1: the real outlines

KIND_RANK = {"mosque": 0, "school": 1, "hospital": 1, "mall": 1, "coop": 1, "tower": 2, "apartment": 2, "commercial": 3,
             "civic": 3, "warehouse": 3, "hangar": 3, "stadium": 3, "villa": 4, None: 4, "farm": 4, "workshop": 5,
             "shed": 6, "greenhouse": 6, "tank": 6, "canopy": 9}


HOMES = {"house", "apartments", "flats", "residential", "detached", "villa", "semidetached_house", "terrace",
         "yes;house", "bungalow", "dormitory"}
TALL_LEVELS, TALL_H = 5, 17.0       # a home with this many storeys, or this high, by its own tags is flats
OLD_HOUSE = 150.0                   # m2: a home smaller than this among blocks of flats is an old house
VILLA_MAX = 650.0                   # m2: an untagged outline bigger than this among villas is no villa
# the mapped places an untagged outline in them belongs to
PLACE_KIND = {"school": "school", "hospital": "hospital", "mall": "mall", "stadium": "stadium", "military": "civic"}


def kind_at(b, z, place):
    """what an outline is: its own tags' kind, but whether a home is a villa or flats is its street block's
    say (z: housing.py's, through zone_at), unless its own tags say more"""
    kind, raw = b["kind"], b["raw"]
    tall = (b["levels"] or 0) >= TALL_LEVELS or (b["height"] or 0) >= TALL_H
    if raw in HOMES:
        if tall or b.get("tagged"):
            return "apartment"
        if z == "apartment":
            return "apartment" if b["area"] >= OLD_HOUSE else "villa"
        if z == "city":
            return "apartment" if raw != "house" or b.get("h", 0) >= housing.MID else "villa"
        if z == "pens":
            return "shed"
        return "villa"
    if kind is not None:
        return kind
    if place in PLACE_KIND and b["area"] > 60:
        return PLACE_KIND[place]
    if z in (None, "villa"):
        if tall:
            return "apartment" if b["area"] < 1500 else "commercial"
        return "villa" if b["area"] < VILLA_MAX else "commercial"
    if z == "apartment":
        return "apartment" if OLD_HOUSE <= b["area"] < 2500 else "villa" if 80 < b["area"] < OLD_HOUSE else "commercial"
    if z == "industrial":
        return "warehouse" if b["area"] > 120 else "shed"
    if z == "farm":
        return "shed" if b["area"] < 150 else "farm"
    if z == "pens" or b["area"] < 60:
        return "shed"
    return "commercial"


def place_at(k, x, z):
    """the kind of the smallest mapped place of PLACE_KIND a point is in, or None"""
    best = None
    for kk in tiles_near(*k, 2):
        for a in G["areas_by_tile"].get(kk, []):
            if a["kind"] in PLACE_KIND and a["lo"][0] <= x <= a["hi"][0] and a["lo"][1] <= z <= a["hi"][1] and \
                    (best is None or a["area"] < best["area"]) and pip(np.array([x]), np.array([z]), a["p"])[0]:
                best = a
    return best["kind"] if best else None


def pass_outlines(k):
    """the OSM outlines of tile k, cleared of the streets and of the outlines already kept"""
    i, j = k
    win = Win(i, j)
    R = road_mask(win, G["tiles"])
    sea = sea_mask(win, G["tiles"], G["ground"])
    if sea is not None:
        R = R | sea
    O = np.zeros_like(R)
    for kk in tiles_near(i, j):
        for b in G["kept1"].get(kk, []):
            draw_into(win, O, b["p"])
    mine = sorted(G["bld_by_tile"].get(k, []), key=lambda b: (KIND_RANK.get(b["kind"], 4), -b["area"], b["id"]))
    kept, st = [], Counter()
    zr = zone_raster(win)
    for b in mine:
        b = dict(b)
        z = b["zone"] = zone_at(win, zr, *b["c"], own=b["home"])
        b["kind"] = kind_at(b, z, place_at(k, *b["c"]) if b["kind"] is None else None)
        p = b["p"]
        c = b["c"]
        ok = None
        tries = [(s, 0, 0) for s in (1.0, 0.94, 0.88, 0.82, 0.76, SHRINK)]
        tries += [(s, d * math.cos(a), d * math.sin(a)) for s in (0.9, 0.8) for d in (1.0, 2.0) for a in np.arange(8) * math.pi / 4]
        for s, dx, dz in tries:
            q = p if s == 1.0 else scale_about(p, c, s)
            if dx or dz:
                q = q + [dx, dz]
            nr = hits(win, [R], q)
            no = hits(win, [O], q) if nr == 0 else 1
            if nr == 0 and no == 0:
                ok = (q, s)
                break
            if s == 1.0:
                st["in the way of a street" if nr else "overlapping another"] += 1
        if ok is None:
            st["dropped: street" if hits(win, [R], scale_about(p, c, SHRINK)) else "dropped: overlap"] += 1
            continue
        q, s = ok
        if s < 1.0:
            st["shrunk"] += 1
        bb = dict(b)
        bb["p"] = q
        _, _, ha, hb = min_rect(q)
        bb["wd"] = tuple(sorted((round(2 * ha, 1), round(2 * hb, 1))))
        kept.append(bb)
        draw_into(win, O, q)
        st["kept"] += 1
    return k, kept, st


# ---------------------------------------------------------------- pass 2: the houses' yards

def yard_of(win, R, F, Y, own, b):
    """a house's walled yard: its rectangle grown out to the street and half way to the neighbours"""
    c, u, a, bb = min_rect(b["p"])
    v = np.array([-u[1], u[0]])
    sides = [(u, a, bb), (v, bb, a), (-u, a, bb), (-v, bb, a)]   # outward axis, distance to the side, half length
    ext = []
    road_d = []
    steps = np.arange(0.5, max(YARD_FRONT, 2 * YARD_SIDE) + 2.01, 0.5)
    for ax, dist, half in sides:
        t = np.array([-ax[1], ax[0]])
        along = np.linspace(-half + 0.3, half - 0.3, max(3, int(2 * half / 1.0)))
        P = c[None, None, :] + ax[None, None, :] * (dist + steps[:, None, None]) + t[None, None, :] * along[None, :, None]
        q = win.px(P.reshape(-1, 2))
        ci = np.clip(np.round(q[:, 0]).astype(int), 0, win.n - 1)
        ri = np.clip(np.round(q[:, 1]).astype(int), 0, win.n - 1)
        off = (q[:, 0] < 0) | (q[:, 0] >= win.n) | (q[:, 1] < 0) | (q[:, 1] >= win.n)
        sh = (len(steps), len(along))
        hr = (R[ri, ci] | off).reshape(sh).any(axis=1)
        hf = (F[ri, ci] & ~own[ri, ci]).reshape(sh).any(axis=1)
        hy = Y[ri, ci].reshape(sh).any(axis=1)

        def first(h):
            k = np.argmax(h)
            return steps[k] if h[k] else math.inf
        dr, df, dy = first(hr), first(hf), first(hy)
        road_d.append(dr)
        e = min(dr - 0.6, df / 2 - 0.3, dy - 0.6)
        ext.append(e)
    # the street side: the nearest street
    g = int(np.argmin(road_d))
    lim = [YARD_FRONT if s == g else YARD_SIDE for s in range(4)]
    ext = [max(0.0, min(e, l)) for e, l in zip(ext, lim)]
    if max(ext) < 0.8:
        return None, None
    # (a gate where there's a street to open on and room in front for it)
    gate_ok = road_d[g] < 14 and ext[g] >= 0.8
    # the rectangle: u from -a-ext[2] to a+ext[0], v from -bb-ext[3] to bb+ext[1]
    u0, u1, v0, v1 = -a - ext[2], a + ext[0], -bb - ext[3], bb + ext[1]
    cc = c + u * (u0 + u1) / 2 + v * (v0 + v1) / 2
    for shrink in (0, 0.5, 1.0):
        rp = rect_pts(cc, u, (u1 - u0) / 2 - shrink, (v1 - v0) / 2 - shrink)
        if hits(win, [R, F & ~own, Y], rp) == 0:
            # the gate's edge: rect_pts edges are 0 (-v side), 1 (+u), 2 (+v), 3 (-u)
            edge = {0: 1, 1: 2, 2: 3, 3: 0}[g] if gate_ok else 255
            return rp, edge
    return None, None


def pass_yards(k):
    i, j = k
    win = Win(i, j)
    R = road_mask(win, G["tiles"]) | lane_mask(win)
    sea = sea_mask(win, G["tiles"], G["ground"])
    if sea is not None:
        R = R | sea
    F = np.zeros_like(R)
    Y = np.zeros_like(R)
    for kk in tiles_near(i, j, 1):
        for b in G["kept1"].get(kk, []):
            draw_into(win, F, b["p"])
        for y in G["yards"].get(kk, {}).values():
            draw_into(win, Y, y[0])
    out = {}
    st = Counter()
    for n, b in enumerate(G["kept1"].get(k, [])):
        if b["kind"] != "villa":
            continue
        own = np.zeros_like(R)
        mk = win.mask(b["p"])
        if mk is None:
            continue
        cl = win.clip(mk)
        if cl is None:
            continue
        own[cl[0]] = cl[1]
        rp, edge = yard_of(win, R, F, Y, own, b)
        if rp is None:
            st["no room for a yard"] += 1
            continue
        out[n] = (rp, edge)
        draw_into(win, Y, rp)
        st["yards"] += 1
    return k, out, st


# ---------------------------------------------------------------- pass 3: generated lots and facilities

def point_at(p, s_cum, s):
    k = int(np.clip(np.searchsorted(s_cum, s) - 1, 0, len(p) - 2))
    seg = s_cum[k + 1] - s_cum[k]
    t = 0.0 if seg < 1e-9 else (s - s_cum[k]) / seg
    e = p[k + 1] - p[k]
    L = math.hypot(*e) or 1.0
    return p[k] + e * t, e / L


def sample(win, arr, P):
    q = win.px(P)
    ci = np.round(q[:, 0]).astype(int)
    ri = np.round(q[:, 1]).astype(int)
    off = (ci < 0) | (ci >= win.n) | (ri < 0) | (ri >= win.n)
    ci = np.clip(ci, 0, win.n - 1)
    ri = np.clip(ri, 0, win.n - 1)
    return arr[ri, ci] | off


def office_levels(h, area_, zone, rnd):
    """the storeys of an office block or a shop: the raster's height round it (h, m; 0 unknown), more for a
    big one, less for a small one; among villas three at the most"""
    if h <= 0:
        lo, hi = LEVELS.get(zone, (1, 3))
        return int(round(rnd.uni(lo, hi)))
    n = h / OFFICE_STOREY * min(1.5, max(0.35, (area_ / 700.0) ** 0.4)) * rnd.uni(0.8, 1.2)
    return max(1, min(3 if zone in (None, "villa", "none", "farm", "pens", "industrial") else 24, int(round(n))))


def villa_levels(h, rnd):
    """a villa's storeys: 2, or 3 (the third a part of a floor on the roof), more of those where the houses
    are higher; one in the low government houses"""
    if 0 < h < 6.0:
        return 1 if rnd() < 0.7 else 2
    return 3 if rnd() < (0.62 if h <= 0 else min(0.85, max(0.12, (h - 7.0) / 8.0))) else 2


def lot_layout(kind, lot, r, corner, zone, h=0.0, sub=""):
    """a lot's building: (footprint, flags, levels, extra records) in the lot's frame (front edge lot[0] ->
    lot[1]); h, sub: the height of the buildings round it (m, 0 unknown) and its suburb, for the storeys"""
    p0, p1, p2, p3 = lot
    u = (p1 - p0) / (np.linalg.norm(p1 - p0) + 1e-9)
    v = np.array([u[1], -u[0]])
    if np.dot(v, (p3 - p0)) < 0:
        v = -v
    U = lambda q: float(np.dot(q - p0, u))
    V = lambda q: float(np.dot(q - p0, v))
    ua, ub = max(U(p0), U(p3)), min(U(p1), U(p2))
    vb = min(V(p2), V(p3))
    fr = lambda a, b, c, d: np.array([p0 + u * a + v * c, p0 + u * b + v * c, p0 + u * b + v * d, p0 + u * a + v * d])
    flags = WALLED
    extra = []
    if kind == "villa":
        carport = r() < 0.6
        front = r.uni(5.6, 7.0) if carport else r.uni(3.0, 5.0)
        side = r.uni(0.0, 1.8)
        back = r.uni(1.5, 3.5)
        a, b = ua + side, ub - side
        if carport:
            flags |= CARPORT
        if corner and r() < 0.45 and b - a > 18:
            # the diwaniya: a room of its own on the front corner (the side street's)
            dw, dd = r.uni(5.5, 7.0), r.uni(7.0, 9.0)
            if corner == 1:
                dv = fr(ua + 0.6, ua + 0.6 + dw, 0.6, 0.6 + dd)
                a = ua + 0.6 + dw + 1.2
            else:
                dv = fr(ub - 0.6 - dw, ub - 0.6, 0.6, 0.6 + dd)
                b = ub - 0.6 - dw - 1.2
            extra.append(("diwaniya", dv, 1))
            flags |= DIWANIYA
            # (the game puts the mazalla, or the car in the yard, at the gate edge's first end: the lot's
            # first corner, or its second where the lot is written the other way round (area > 0); so
            # with the diwaniya there, neither, and the yard shallower)
            if (corner != 1) == (area(lot) > 0):
                flags &= ~CARPORT
                front = min(front, 5.0)
        if r() < 0.5:
            flags |= TREE
        if b - a < 8 or vb - back - front < 9:
            return None
        return fr(a, b, front, vb - back), flags, villa_levels(h, r), extra
    if kind in ("apartment", "commercial", "city"):
        front, side, back = r.uni(1.5, 3.0), r.uni(0.3, 1.2), r.uni(1.5, 3.0)
        if kind == "apartment":
            # (flats: a row of cars in front, nose in, where the plot is deep enough; open sides)
            side = r.uni(1.0, 2.0) if ub - ua > 17 else side
            if vb > 22:
                front = r.uni(5.4, 6.4)
        if ub - ua - 2 * side > 10 and vb - front - back > 10:
            a_ = (ub - ua - 2 * side) * (vb - front - back)
            lv = housing.storeys(sub, h, a_, 400.0, r, G["homes"].storeys) if kind == "apartment" else office_levels(h, a_, zone, r)
            fl = SHOPS if (corner or r() < 0.55 or zone == "commercial") else 0
            return fr(ua + side, ub - side, front, vb - back), fl, lv, extra
        return None
    if kind in ("warehouse", "workshop"):
        front, side, back = r.uni(6.0, 12.0), r.uni(1.0, 3.0), r.uni(1.5, 4.0)
        if ub - ua - 2 * side > 10 and vb - front - back > 10:
            return fr(ua + side, ub - side, front, vb - back), flags, 1, extra
        return None
    if kind == "shed":
        # livestock pens: a roofed shed along the back, often another down one side, the rest an open yard
        d = r.uni(6.0, 9.0)
        if ub - ua < 14 or vb < d + 8:
            return None
        if r() < 0.7:
            w = r.uni(5.0, 7.5)
            left = r() < 0.5
            extra.append(("shed", fr(ua + 1.0 if left else ub - 1.0 - w, ua + 1.0 + w if left else ub - 1.0, 2.5, vb - d - 3.0), 1))
        return fr(ua + 1.0, ub - 1.0, vb - d - 1.0, vb - 1.0), flags, 1, extra
    if kind == "farm":
        # the farmhouse near the front; greenhouses in rows behind
        fw, fd = r.uni(12, 18), r.uni(12, 16)
        a = ua + r.uni(4, max(5, ub - ua - fw - 4))
        house = fr(a, a + fw, 5.0, 5.0 + fd)
        # (its store, close by its side, the wider one)
        sw = 3.8
        left = a - ua > ub - a - fw
        extra.append(("shed", fr(a - 0.8 - sw, a - 0.8, 5.5, 4.5 + fd) if left else fr(a + fw + 0.8, a + fw + 0.8 + sw, 5.5, 4.5 + fd), 1))
        if r() < 0.6:
            gv0 = 5.0 + fd + 8
            n = int(r.uni(2, 6))
            gw, gl = 9.0, min(40.0, vb - gv0 - 6)
            if gl > 15:
                for g in range(n):
                    ga = ua + 6 + g * (gw + 3)
                    if ga + gw > ub - 6:
                        break
                    extra.append(("greenhouse", fr(ga, ga + gw, gv0, gv0 + gl), 1))
        return house, flags | TREE, 1, extra
    if kind == "mosque":
        m = r.uni(2.5, 4.0)
        if ub - ua - 2 * m > 14 and vb - 2 * m > 14:
            return fr(ua + m, ub - m, m + 1.5, vb - m), flags, 1, extra
        return None
    if kind == "coop":
        if ub - ua > 30 and vb > 22:
            return fr(ua + 3, ub - 3, 9.0, vb - 3), SHOPS | WALLED, 2, extra
        return None
    if kind == "baqala":
        w = min(ub - ua - 2, r.uni(9, 13))
        a = ua + 1 if corner != 2 else ub - 1 - w
        return fr(a, a + w, 1.0, min(vb - 2, r.uni(10, 14))), SHOPS, 1, extra
    if kind == "park":
        return np.zeros((0, 2)), WALLED | TREE, 0, extra
    return None


# the zone a mapped building's kind says its street is
ZONE_OF_KIND = {"villa": "villa", "diwaniya": "villa", "apartment": "apartment", "tower": "apartment",
                "commercial": "commercial", "mall": "commercial", "coop": "commercial", "warehouse": "industrial",
                "workshop": "industrial", "hangar": "industrial", "shed": "industrial", "tank": "industrial",
                "farm": "farm", "greenhouse": "farm"}
# which mapped buildings say how big a zone's buildings are: (kinds, least and most area, m²)
SIZE_FROM = {"villa": ({"villa"}, 80.0, 700.0), "apartment": ({"apartment", "commercial", "tower"}, 150.0, 2500.0),
             "commercial": ({"commercial", "apartment"}, 150.0, 2500.0), "city": ({"commercial", "tower", "apartment"}, 200.0, 4000.0),
             "industrial": ({"warehouse", "workshop", "hangar"}, 120.0, 6000.0)}
# a neighbour's footprint (w x d, the short side the front) to a lot: + (front: min, max), + (depth: min,
# max), the lot's frontage (min, max) and depth (min, max), m (what lot_layout's setbacks take off again)
SETBACKS = {"villa": ((1.0, 3.0), (6.0, 10.0), (12.0, 36.0), (18.0, 48.0)),
            "apartment": ((2.0, 4.0), (7.5, 10.0), (20.0, 45.0), (24.0, 45.0)),
            "commercial": ((1.0, 2.4), (3.5, 6.0), (14.0, 45.0), (14.0, 45.0)),
            "city": ((1.0, 2.4), (3.5, 6.0), (16.0, 55.0), (16.0, 55.0)),
            "industrial": ((2.0, 6.0), (8.0, 16.0), (16.0, 70.0), (22.0, 80.0))}


def roofed(R, lot):
    """how much of a lot has a roof over it in GHS-BUILT-S (0..100, the mean over points 4 m apart)"""
    t = np.linspace(0.08, 0.92, 7)
    u, v = np.meshgrid(t, t)
    u, v = u.ravel()[:, None], v.ravel()[:, None]
    p = (lot[0] * (1 - u) + lot[1] * u) * (1 - v) + (lot[3] * (1 - u) + lot[2] * u) * v
    return float(R.a.ravel()[R.index(p[:, 0], p[:, 1])].mean())


def in_tile_of(p, k):
    c = centroid(np.asarray(p, float))
    return (int(math.floor(c[0] / TILE)), int(math.floor(c[1] / TILE))) == k


def character(k):
    """what the mapped buildings round a tile mostly are (a zone): the town where no land use or suburb says"""
    c = Counter()
    for kk in tiles_near(*k):
        for b in G["kept1"].get(kk, []):
            z = ZONE_OF_KIND.get(b["kind"])
            if z:
                c[z] += 1
    if not c:
        return "villa"
    return sorted(c.items(), key=lambda e: (-e[1], e[0]))[0][0]


def neighbour_sizes(k):
    """the footprints (short side, long side, m) of the mapped buildings round a tile, by the zone they
    size: {zone: [(w, d)]} (zones with too few left out)"""
    out = {}
    near = [b for kk in tiles_near(*k) for b in G["kept1"].get(kk, [])]
    for zone, (kinds, a0, a1) in SIZE_FROM.items():
        lst = []
        for b in near:
            if b["kind"] in kinds and a0 <= b["area"] <= a1:
                w, d = b["wd"]
                if d < 3.5 * w:
                    lst.append((w, d))
        if len(lst) >= NEIGHBOURS_MIN:
            out[zone] = sorted(lst)
    return out


def pass_lots(k):
    """tile k's generated lots and its mapped places' buildings"""
    i, j = k
    win = Win(i, j)
    T = G["tiles"]
    R = road_mask(win, T) | lane_mask(win)
    sea = sea_mask(win, T, G["ground"])
    if sea is not None:
        R = R | sea
    W = wc_window(win)
    B = np.zeros_like(R)   # everything that isn't a street: outlines, yards, lots, reserved places
    for kk in tiles_near(i, j, 1):
        for b in G["kept1"].get(kk, []):
            draw_into(win, B, b["p"], grow=1)
        for y in G["yards"].get(kk, {}).values():
            draw_into(win, B, y[0])
        for g in G["gen"].get(kk, []):
            draw_into(win, B, g["lot"] if g["lot"] is not None else g["p"])
    lo = np.array([win.x0, win.z0])
    hi = lo + TILE + 2 * MARGIN
    st = Counter()
    out = []
    roofs = None
    farms = [tuple(centroid(g["lot"])) for kk in tiles_near(i, j, 1) for g in G["gen"].get(kk, [])
             if g["kind"] == "farm" and g["lot"] is not None]
    # the mapped places: reserved, and a building where OSM has none
    areas = []
    for kk in tiles_near(i, j, 2):
        areas += G["areas_by_tile"].get(kk, [])
    seen = set()
    areas = [a for a in areas if not (id(a) in seen or seen.add(id(a)))]
    near_bld = []
    for kk in tiles_near(i, j, 2):
        near_bld += G["kept1"].get(kk, [])
    bc = np.array([b["c"] for b in near_bld]) if near_bld else np.zeros((0, 2))
    for a in sorted(areas, key=lambda a: (-a["area"], a["c"][0], a["c"][1])):
        if (a["hi"] < lo).any() or (a["lo"] > hi).any():
            continue
        if a["kind"] in RESERVED:
            # (reserved: drawn after the facility test below, so the facility isn't blocked by its own place)
            pass
        fk = FACILITY.get(a["kind"])
        mine = (int(math.floor(a["c"][0] / TILE)), int(math.floor(a["c"][1] / TILE))) == k
        if fk and mine and a["area"] > 120:
            inside = False
            if len(bc):
                sel = (bc[:, 0] >= a["lo"][0]) & (bc[:, 0] <= a["hi"][0]) & (bc[:, 1] >= a["lo"][1]) & (bc[:, 1] <= a["hi"][1])
                if sel.any():
                    inside = bool(pip(bc[sel, 0], bc[sel, 1], a["p"]).any())
            if not inside:
                c, u, ha, hb = min_rect(a["p"])
                placed = None
                for s in (0.85, 0.72, 0.6, 0.48, 0.36):
                    q = rect_pts(c, u, ha * s, hb * s)
                    if min(ha, hb) * s < 3:
                        break
                    own = np.zeros_like(R)
                    draw_into(win, own, a["p"])
                    if hits(win, [R, B], q) == 0 and hits(win, [~own], q, shrink_px=2) == 0:
                        placed = q
                        break
                if placed is not None:
                    r = Rnd(h32("area", round(a["c"][0], 1), round(a["c"][1], 1)))
                    lv = {"mosque": 1, "school": 2, "hospital": int(r.uni(3, 7)), "fuel": 1, "mall": 3, "coop": 2,
                          "commercial": 1}[fk]
                    out.append({"kind": fk, "p": placed, "lot": None, "gate": 255, "flags": SHOPS if fk in ("mall", "coop", "commercial") else 0,
                                "levels": lv, "seed": r.s, "name": a["name"], "zone": "facility"})
                    draw_into(win, B, placed)
                    st[f"facility: {fk}"] += 1
                else:
                    st[f"facility: no room ({fk})"] += 1
        if a["kind"] in RESERVED:
            draw_into(win, B, a["p"])
    zr = zone_raster(win)
    fill = (W, character(k))
    sizes = neighbour_sizes(k)
    # the lots, street by street: little streets first, then the bigger ones, then the service lanes;
    # each piece's lots in order
    pieces = []
    for kk, t in neighbourhood(T, i, j):
        for n, r in enumerate(t["roads"]):
            if r["cls"] not in FRONTS or r["rb"] or r["br"] or r["tu"]:
                continue
            p = r["p"]
            if (p.max(axis=0) < lo + MARGIN - 70).any() or (p.min(axis=0) > hi - MARGIN + 70).any():
                continue
            pieces.append((bs.RANK.get(r["cls"], 1), kk, n, r))
    for r in lanes_near(i, j):
        p = r["p"]
        if (p.max(axis=0) < lo + MARGIN - 70).any() or (p.min(axis=0) > hi - MARGIN + 70).any():
            continue
        pieces.append((LANE_RANK, (0, 0), (r["way"], round(float(p[0][0]), 2), round(float(p[0][1]), 2)), r))
    pieces.sort(key=lambda e: (e[0], e[1], e[2]))
    for _, kk, n, r in pieces:
        p = r["p"]
        seg = np.hypot(*(p[1:] - p[:-1]).T)
        s_cum = np.concatenate([[0], np.cumsum(seg)])
        L = float(s_cum[-1])
        lane = r["cls"] == "service"
        if L < (LANE_MIN if lane else 15):
            continue
        cf = (lane_clearance(r) if lane else clearance(r)) + SAFE + 0.3
        sides = (1,) if (r["one"] and r["cls"] in DUAL) else (1, -1)
        for side in sides:
            rnd = Rnd(h32("lots", r["way"], round(float(p[0][0]), 2), round(float(p[0][1]), 2), side))
            s = 0.0
            run = None
            prev_ok = False
            while s < L - 8:
                pm, tm = point_at(p, s_cum, min(L, s + 10))
                nm = np.array([-tm[1], tm[0]]) * side   # right of the way for side 1 (x east, z south)
                zx, zz = pm + nm * (cf + 12)
                zone = zone_at(win, zr, zx, zz, fill)
                if zone in (None, "none") or (r["cls"] == "primary" and zone not in PRIMARY_ZONES) or \
                        (lane and zone not in LANE_ZONES):
                    s += 6.0
                    prev_ok = False
                    continue
                if zone == "industrial" and G["homes"].suburb(zx, zz) in G["homes"].plant:
                    s += 12.0
                    prev_ok = False
                    continue
                (fmin, fmax), (dmin, dmax) = LOTS[zone]
                F = rnd.uni(fmin, fmax)
                want = rnd.uni(dmin, dmax)
                like = sizes.get(zone)
                if like is not None:
                    # (a lot the size of one of the neighbours' with its setbacks)
                    w_, d_ = like[int(rnd() * len(like)) % len(like)]
                    (af, bf), (ad, bd), (lof, hif), (lod, hid) = SETBACKS[zone]
                    F = min(hif, max(lof, w_ + rnd.uni(af, bf)))
                    want = min(hid, max(lod, d_ + rnd.uni(ad, bd)))
                    fmin = min(fmin, F)
                    dmin = max(lod, min(dmin, want * 0.9))
                    dmax = max(dmax, want)
                s1 = min(L, s + F)
                if s1 - s < fmin * 0.85:
                    break
                q0, t0 = point_at(p, s_cum, s)
                q1, t1 = point_at(p, s_cum, s1)
                guess = (q0 + q1) / 2 + nm * (cf + dmin / 2)
                if (int(math.floor(guess[0] / TILE)), int(math.floor(guess[1] / TILE))) != k:
                    # (another tile's: that tile places it)
                    s = s1
                    prev_ok = False
                    continue
                n0 = np.array([-t0[1], t0[0]]) * side
                n1 = np.array([-t1[1], t1[0]]) * side
                # (on a bend, the lot's sides follow the normals at its ends; across, the chord's)
                ch = q1 - q0
                chL = math.hypot(*ch) or 1.0
                nc = np.array([-ch[1], ch[0]]) / chL * side
                if np.dot(n0, nc) < 0.85 or np.dot(n1, nc) < 0.85:
                    n0 = n1 = nc
                f0, f1 = q0 + n0 * cf, q1 + n1 * cf
                # (the front's middle must be clear too: a bend inwards)
                pmid, _ = point_at(p, s_cum, (s + s1) / 2)
                if np.dot((f0 + f1) / 2 - pmid, nc) < cf - 0.6:
                    s += 3.0
                    prev_ok = False
                    continue
                # (no use measuring a lot on ground that's plainly not built on: the lot it would be, at
                # the least depth, first)
                if zone != "farm":
                    cb, cbare, _ = cover(win, W, np.array([f0, f1, f1 + n1 * dmin, f0 + n0 * dmin]))
                    if cb < BUILT_MIN - 0.25 or cbare > BARE_MAX + 0.25:
                        s += 6.0
                        prev_ok = False
                        continue
                if zone == "apartment":
                    if roofs is None:
                        roofs = housing.Raster(G["roofs"], win.x0, win.z0, win.x0 + TILE + 2 * MARGIN, win.z0 + TILE + 2 * MARGIN)
                    if roofed(roofs, np.array([f0, f1, f1 + n1 * dmin, f0 + n0 * dmin])) < ROOFS_THIN - 6:
                        st["flats: no roofs there at all (GHS-BUILT-S)"] += 1
                        s += 6.0
                        prev_ok = False
                        continue
                if zone == "farm" and farms and min(math.hypot(guess[0] - a, guess[1] - b) for a, b in farms) < FARM_APART:
                    s += 12.0
                    prev_ok = False
                    continue
                # how deep: rays back from the front
                steps = np.arange(0.5, 2 * dmax + 3, 0.5)
                rays = []
                for t in (0.15, 0.5, 0.85):
                    o = f0 + (f1 - f0) * t
                    nn = n0 + (n1 - n0) * t
                    nn = nn / (np.linalg.norm(nn) + 1e-9)
                    rays.append(o[None, :] + nn[None, :] * steps[:, None])
                P = np.concatenate(rays)
                hr = sample(win, R, P).reshape(3, -1)
                hb = sample(win, B, P).reshape(3, -1)

                def first(h):
                    out_ = []
                    for row in h:
                        kx = int(np.argmax(row))
                        out_.append(steps[kx] if row[kx] else math.inf)
                    return min(out_)
                dr, db = first(hr), first(hb)
                if db < dr:
                    D = min(want, db - 0.5)
                elif dr < math.inf:
                    if dr >= 2 * dmin + 1.0:
                        D = min(want, dr / 2 - 0.4)
                    else:
                        D = dr - 0.8
                else:
                    D = want
                if D < dmin * 0.8:
                    s += 3.0
                    prev_ok = False
                    continue
                placed = None
                for dd in (D, D * 0.8):
                    if dd < dmin * 0.8:
                        break
                    lot = np.array([f0, f1, f1 + n1 * dd, f0 + n0 * dd])
                    if hits(win, [R, B], lot) == 0:
                        placed = lot
                        break
                if placed is None:
                    s += 3.0
                    prev_ok = False
                    continue
                # is the land built on? (WorldCover)
                cb, cbare, cg = cover(win, W, placed)
                if zone == "farm":
                    bad = cb + cg < FARM_MIN
                else:
                    bad = cb < BUILT_MIN or cbare > BARE_MAX
                    if not bad:
                        c_, u_, a_, b_ = min_rect(placed)
                        bad = cover(win, W, rect_pts(c_, u_, a_ + BARE_GROW, b_ + BARE_GROW))[1] > BARE_NEAR
                if not bad and zone == "apartment":
                    m_ = centroid(placed)
                    thin = not len(bc) or np.count_nonzero(np.hypot(bc[:, 0] - m_[0], bc[:, 1] - m_[1]) < THIN_R) < THIN_N
                    if abs(area(placed)) < PLOT_SLACK * G["homes"].plot.get(G["homes"].suburb(*m_), PLOT_FLATS):
                        if in_tile_of(placed, k):
                            st["flats: no plot that big"] += 1
                        s += 6.0
                        prev_ok = False
                        continue
                    if roofed(roofs, placed) < (ROOFS_THIN if thin else ROOFS_FLATS):
                        if in_tile_of(placed, k):
                            st["flats: no roofs there (GHS-BUILT-S)"] += 1
                        s += 6.0
                        prev_ok = False
                        continue
                if bad:
                    if in_tile_of(placed, k):
                        st["lots: not built on (WorldCover)"] += 1
                    s += 6.0
                    prev_ok = False
                    continue
                # a corner lot: a street just past one of its ends
                corner = 0
                for which, (a_, b_) in ((1, (placed[0], placed[3])), (2, (placed[1], placed[2]))):
                    out_dir = (placed[0] - placed[1]) if which == 1 else (placed[1] - placed[0])
                    out_dir = out_dir / (np.linalg.norm(out_dir) + 1e-9)
                    pts = np.array([a_ + (b_ - a_) * t + out_dir * dist for t in (0.3, 0.6, 0.9) for dist in (2, 5, 8)])
                    if sample(win, R, pts).any():
                        corner = which
                cen = centroid(placed)
                in_tile = (int(math.floor(cen[0] / TILE)), int(math.floor(cen[1] / TILE))) == k
                kind = {"villa": "villa", "apartment": "apartment", "commercial": "commercial", "city": "commercial",
                        "industrial": "warehouse", "farm": "farm", "pens": "shed"}[zone]
                if kind == "warehouse" and (r["cls"] not in ("residential", "service") or rnd() < 0.3):
                    kind = "workshop"
                lay = lot_layout(kind, placed, Rnd(h32("lay", rnd.s)), corner, zone, G["homes"].height(*cen), G["homes"].suburb(*cen))
                if lay is None:
                    s = s1
                    prev_ok = False
                    continue
                if kind == "farm":
                    farms.append((float(cen[0]), float(cen[1])))
                if in_tile:
                    fp, flags, lv, extra = lay
                    if zone == "city" and lv >= 14:
                        kind = "tower"
                    if not prev_ok or run is None:
                        run = h32("run", r["way"], round(float(p[0][0]), 2), side, round(s, 1))
                    rec = {"kind": kind, "p": fp, "lot": placed, "gate": 0 if kind not in ("park",) else 255,
                           "flags": flags | (CORNER if corner else 0), "levels": lv, "seed": h32("seed", rnd.s),
                           "name": None, "zone": zone, "corner": corner, "run": run, "cls": r["cls"],
                           "street": r["name"]}
                    out.append(rec)
                    for ek, ep, elv in extra:
                        out.append({"kind": ek, "p": ep, "lot": None, "gate": 255, "flags": 0, "levels": elv,
                                    "seed": h32("x", rec["seed"], ek), "name": None, "zone": zone, "parent": len(out) - 1})
                    st[f"lots: {kind}"] += 1
                    if lane:
                        st["lots on a service lane"] += 1
                draw_into(win, B, placed)
                prev_ok = in_tile
                s = s1
    return k, out, st


def flats_to_register(stats):
    """the generated blocks of flats cut to as many as the civil register has over the mapped ones
    (housing.json's register), those with the most roof over them (GHS-BUILT-S) staying; the ones where OSM
    has hardly anything mapped stay all"""
    reg = housing.load_table()[1]["register"]["flats_buildings"]
    mapped = sum(b["kind"] == "apartment" for lst in G["kept1"].values() for b in lst)
    cand, thin = [], 0
    for k in sorted(G["gen"]):
        mine = [n for n, g in enumerate(G["gen"][k]) if g["kind"] == "apartment"]
        if not mine:
            continue
        x0, z0 = k[0] * TILE - MARGIN, k[1] * TILE - MARGIN
        R = housing.Raster(G["roofs"], x0, z0, x0 + TILE + 2 * MARGIN, z0 + TILE + 2 * MARGIN)
        bc = np.array([b["c"] for kk in tiles_near(*k) for b in G["kept1"].get(kk, [])]).reshape(-1, 2)
        for n in mine:
            lot = G["gen"][k][n]["lot"]
            m = centroid(lot)
            if np.count_nonzero(np.hypot(bc[:, 0] - m[0], bc[:, 1] - m[1]) < BLANK_R) < BLANK_N:
                thin += 1
            else:
                cand.append((-round(roofed(R, lot), 3), k, n))
    cand.sort()
    keep = max(0, reg - mapped - thin)
    for _, k, n in cand[keep:]:
        G["gen"][k][n]["kind"] = "gone"
    stats["flats"] = {"register": reg, "mapped": mapped, "made where little is mapped": thin,
                      "made elsewhere": min(keep, len(cand)), "left out": max(0, len(cand) - keep),
                      "the least roof kept": -cand[min(keep, len(cand)) - 1][0] if cand and keep else None}


# ---------------------------------------------------------------- pass 4: block groups, their mosques, parks, baqalas; co-ops

def groups_and_amenities(stats):
    """block groups (areas ringed by collector roads) over the whole country, and what each gets"""
    T = G["tiles"]
    CH, MG, RG = 12000.0, 3000.0, 4.0   # chunk side, margin, pixel (m)
    MAJOR = {"motorway", "trunk", "primary", "secondary", "tertiary", "motorway_link", "trunk_link", "primary_link",
             "secondary_link", "tertiary_link"}
    res = []
    for k, lst in G["gen"].items():
        for n, g in enumerate(lst):
            if g["kind"] == "villa":
                res.append((k, n, *centroid(g["lot"])))
    real_houses = []
    for k, lst in G["kept1"].items():
        for n, b in enumerate(lst):
            if n in G["yards"].get(k, {}):
                real_houses.append((k, n, *b["c"]))
    pts = np.array([[x, z] for *_, x, z in res] + [[x, z] for *_, x, z in real_houses]) if (res or real_houses) else np.zeros((0, 2))
    if not len(pts):
        return
    gx0, gz0 = np.floor(pts.min(axis=0) / CH) * CH
    gx1, gz1 = np.ceil(pts.max(axis=0) / CH) * CH
    group_of = {}   # (tile, n) of a generated lot -> group key
    group_real = {}
    by_chunk_g, by_chunk_r = defaultdict(list), defaultdict(list)
    for e in res:
        by_chunk_g[(int((e[2] - gx0) // CH), int((e[3] - gz0) // CH))].append(e)
    for e in real_houses:
        by_chunk_r[(int((e[2] - gx0) // CH), int((e[3] - gz0) // CH))].append(e)
    for ck in sorted(set(by_chunk_g) | set(by_chunk_r)):
        cx, cz = gx0 + ck[0] * CH, gz0 + ck[1] * CH
        selg, selr = by_chunk_g.get(ck, []), by_chunk_r.get(ck, [])
        if True:
            x0, z0 = cx - MG, cz - MG
            N = int((CH + 2 * MG) / RG)
            im = Image.new("1", (N, N), 0)
            d = ImageDraw.Draw(im)
            ti0, tj0 = int(math.floor(x0 / TILE)), int(math.floor(z0 / TILE))
            ti1, tj1 = int(math.floor((x0 + N * RG) / TILE)), int(math.floor((z0 + N * RG) / TILE))
            for a in range(ti0, ti1 + 1):
                for b in range(tj0, tj1 + 1):
                    t = T.get((a, b))
                    if not t:
                        continue
                    for r in t["roads"]:
                        if r["cls"] not in MAJOR:
                            continue
                        q = (r["p"] - [x0, z0]) / RG
                        wpx = max(2, int(math.ceil(r["w"] / RG)) + 1)
                        d.line([(float(u), float(v)) for u, v in q], fill=1, width=wpx)
            lab, nlab = label_runs(~np.asarray(im, bool))
            if nlab == 0:
                continue
            cnt = np.bincount(lab.ravel(), minlength=nlab + 1)
            # (each component's first pixel, in world terms: its name, the same from any chunk that sees all of it)
            # (written backwards, so the first is what stays)
            first = np.full(nlab + 1, -1, np.int64)
            for r_ in range(N - 1, -1, -1):
                c_ = np.nonzero(lab[r_])[0][::-1]
                first[lab[r_, c_]] = r_ * N + c_
            border = np.zeros(nlab + 1, bool)
            border[np.unique(lab[0, :])] = True
            border[np.unique(lab[-1, :])] = True
            border[np.unique(lab[:, 0])] = True
            border[np.unique(lab[:, -1])] = True

            def key_of(x, z):
                u, v = int((x - x0) / RG), int((z - z0) / RG)
                if not (0 <= u < N and 0 <= v < N):
                    return None
                comp = int(lab[v, u])
                if comp == 0:
                    # (on a road's line: the nearest free pixel round it)
                    for du, dv in ((2, 0), (-2, 0), (0, 2), (0, -2), (4, 0), (-4, 0), (0, 4), (0, -4)):
                        if 0 <= u + du < N and 0 <= v + dv < N and lab[v + dv, u + du]:
                            comp = int(lab[v + dv, u + du])
                            break
                if comp == 0 or border[comp]:
                    return ("cell", int(x // GROUP), int(z // GROUP))
                fr_, fc_ = divmod(int(first[comp]), N)
                base = (round(x0 + fc_ * RG), round(z0 + fr_ * RG))
                if cnt[comp] * RG * RG > GROUP * GROUP * 1.5:
                    return ("big", base, int(x // GROUP), int(z // GROUP))
                return ("comp", base)
            for (k, n, x, z) in selg:
                group_of[(k, n)] = key_of(x, z)
            for (k, n, x, z) in selr:
                group_real[(k, n)] = key_of(x, z)
    # what each group has
    members = defaultdict(list)
    for kn, gk in group_of.items():
        members[gk].append(kn)
    has = defaultdict(set)
    house_n = Counter()
    for kn, gk in group_real.items():
        house_n[gk] += 1
    for gk, lst in members.items():
        house_n[gk] += len(lst)
    # mapped mosques, parks (OSM outlines and areas) by group: look them up through their nearest house's group
    gpts = []
    gkeys = []
    for (k, n), gk in group_of.items():
        gpts.append(centroid(G["gen"][k][n]["lot"]))
        gkeys.append(gk)
    for (k, n), gk in group_real.items():
        gpts.append(G["kept1"][k][n]["c"])
        gkeys.append(gk)
    gpts = np.array(gpts)
    cell = defaultdict(list)
    for m, (x, z) in enumerate(gpts):
        cell[(int(x // 100), int(z // 100))].append(m)

    def group_near(x, z, reach=60.0):
        best, bd = None, reach
        cx, cz = int(x // 100), int(z // 100)
        for a in (cx - 1, cx, cx + 1):
            for b in (cz - 1, cz, cz + 1):
                for m in cell.get((a, b), []):
                    dd = math.hypot(gpts[m][0] - x, gpts[m][1] - z)
                    if dd < bd:
                        best, bd = gkeys[m], dd
        return best
    for k, lst in G["kept1"].items():
        for b in lst:
            if b["kind"] == "mosque":
                g = group_near(*b["c"], reach=150)
                if g is not None:
                    has[g].add("mosque")
    for a in G["areas"]:
        if a["kind"] in ("mosque", "park", "garden") and a["area"] > 100:
            g = group_near(*a["c"], reach=150)
            if g is not None:
                has[g].add("mosque" if a["kind"] == "mosque" else "park")
    for k, lst in G["gen"].items():
        for g_ in lst:
            if g_["kind"] in ("mosque", "park", "baqala"):
                g = group_near(*centroid(g_["p"] if len(g_["p"]) else g_["lot"]), reach=150)
                if g is not None:
                    has[g].add(g_["kind"])
    used = set()

    def pick(cands, cen, need_corner=False, pair=False):
        best = None
        for (k, n) in cands:
            if (k, n) in used:
                continue
            rec = G["gen"][k][n]
            if rec["kind"] != "villa":
                continue
            if need_corner and not rec.get("corner"):
                continue
            c = centroid(rec["lot"])
            dd = math.hypot(c[0] - cen[0], c[1] - cen[1])
            if pair:
                nb = next_in_run(k, n)
                if nb is None or nb in used:
                    continue
            if best is None or dd < best[0]:
                best = (dd, (k, n))
        return best[1] if best else None

    runs = defaultdict(list)
    for k, lst in G["gen"].items():
        for n, rec in enumerate(lst):
            if rec.get("run") is not None and rec["lot"] is not None:
                runs[rec["run"]].append((k, n))

    def next_in_run(k, n):
        rec = G["gen"][k][n]
        lst = runs.get(rec.get("run"), [])
        for kk, nn in lst:
            if (kk, nn) == (k, n):
                continue
            o = G["gen"][kk][nn]
            if o["kind"] == "villa" and np.linalg.norm(o["lot"][0] - rec["lot"][1]) < 0.6 and straight(rec["lot"], o["lot"]):
                return (kk, nn)
        return None

    def straight(a, b):
        u = a[1] - a[0]
        w = b[1] - b[0]
        return np.dot(u, w) / (np.linalg.norm(u) * np.linalg.norm(w) + 1e-9) > 0.995

    def convert(kn, kind, merge=None):
        """kn's lot (and the lots next to it along the street, merge: one or a list) made a kind; nothing
        changes if it has no room for one"""
        k, n = kn
        rec = G["gen"][k][n]
        lot = rec["lot"]
        merge = [] if merge is None else ([merge] if isinstance(merge, tuple) else list(merge))
        for m_ in merge:
            o = G["gen"][m_[0]][m_[1]]
            # (the merged lot's back: the shallower of the two)
            lot = np.array([lot[0], o["lot"][1], o["lot"][2], lot[3]])
        r = Rnd(h32("amenity", kind, rec["seed"]))
        lay = lot_layout(kind, lot, r, rec.get("corner", 0), rec["zone"])
        if lay is None:
            return False
        for m_ in merge:
            used.add(m_)
            G["gen"][m_[0]][m_[1]]["kind"] = "gone"
        fp, flags, lv, extra = lay
        rec.update({"kind": kind, "p": fp, "lot": lot, "flags": flags | (rec["flags"] & CORNER), "levels": lv,
                    "gate": 0 if kind != "park" else 255})
        used.add(kn)
        # (a villa's diwaniya goes with it, and the merged ones')
        for kk, nn in [kn] + merge:
            for x in G["gen"][kk]:
                if x.get("parent") == nn:
                    x["kind"] = "gone"
        return True

    def place_mosque(lst, cen):
        """the group's mosque on the houses' lots nearest its middle: two lots side by side along the
        street, else three (the plots the neighbours have being narrow), else one, at the first of
        MOSQUE_TRIES lots that has the room"""
        near = []
        for kn in lst:
            rec = G["gen"][kn[0]][kn[1]]
            if kn in used or rec["kind"] != "villa":
                continue
            c = centroid(rec["lot"])
            near.append((math.hypot(c[0] - cen[0], c[1] - cen[1]), kn))
        near.sort()
        for _, kn in near[:MOSQUE_TRIES]:
            if kn in used:
                continue
            run = [kn]
            while len(run) < 3:
                nb = next_in_run(*run[-1])
                if nb is None or nb in used or nb in run:
                    break
                run.append(nb)
            for m in (2, 3, 1):
                if len(run) >= m and convert(kn, "mosque", run[1:m]):
                    return True
        return False

    cnt = Counter()
    for gk, lst in sorted(members.items(), key=lambda e: str(e[0])):
        if house_n[gk] < GROUP_MIN:
            continue
        cnt["block groups"] += 1
        cen = np.mean([centroid(G["gen"][k][n]["lot"]) for k, n in lst], axis=0)
        lst = sorted(lst)
        if "mosque" not in has[gk]:
            ok = place_mosque(lst, cen)
            cnt["mosques added" if ok else "no room for a mosque"] += 1
        else:
            cnt["mosque already there"] += 1
        if "park" not in has[gk]:
            kn = pick(lst, cen)
            ok = kn is not None and convert(kn, "park")
            cnt["pocket parks added" if ok else "no room for a park"] += 1
        else:
            cnt["park already there"] += 1
        if "baqala" not in has[gk]:
            kn = pick(lst, cen, need_corner=True) or pick(lst, cen)
            ok = kn is not None and convert(kn, "baqala")
            cnt["baqalas added" if ok else "no room for a baqala"] += 1
    # co-ops: one a suburb
    coop_at = []
    for k, lst in G["kept1"].items():
        for b in lst:
            if b["kind"] in ("coop",):
                coop_at.append(b["c"])
    for k, lst in G["gen"].items():
        for g in lst:
            if g["kind"] == "coop":
                coop_at.append(centroid(g["p"]))
    for a in G["areas"]:
        if a["kind"] == "supermarket":
            coop_at.append(a["c"])
    coop_at = np.array(coop_at) if coop_at else np.zeros((0, 2))
    allg = [(k, n) for k, lst in G["gen"].items() for n, rec in enumerate(lst) if rec["kind"] == "villa"]
    gc = np.array([centroid(G["gen"][k][n]["lot"]) for k, n in allg]) if allg else np.zeros((0, 2))
    P = G["places_xy"]
    for pi, pl in enumerate(G["places"]):
        if pl["place"] not in ("suburb", "town") or G["homes"].zone(pl["x"], pl["z"]) not in (None, "villa", "apartment"):
            continue
        x, z = pl["x"], pl["z"]
        # (this suburb's: nearer its centre than any other's)
        if len(coop_at):
            d = np.hypot(coop_at[:, 0] - x, coop_at[:, 1] - z)
            dn = np.array([np.min(np.hypot(P[:, 0] - cx_, P[:, 1] - cz_)) for cx_, cz_ in coop_at[d < 2500]]) if (d < 2500).any() else []
            own = [dd for dd, cc in zip(d[d < 2500], coop_at[d < 2500]) if abs(np.min(np.hypot(P[:, 0] - cc[0], P[:, 1] - cc[1])) - math.hypot(cc[0] - x, cc[1] - z)) < 1]
            if own:
                cnt["co-op: mapped"] += 1
                continue
        if not len(gc):
            continue
        d = np.hypot(gc[:, 0] - x, gc[:, 1] - z)
        order = np.argsort(d)
        done = False
        for m in order[:400]:
            if d[m] > 1500:
                break
            kn = allg[m]
            if kn in used or G["gen"][kn[0]][kn[1]]["kind"] != "villa":
                continue
            chain = [kn]
            while len(chain) < 4:
                nb = next_in_run(*chain[-1])
                if nb is None or nb in used:
                    break
                chain.append(nb)
            if len(chain) < 3:
                continue
            k, n = chain[0]
            rec = G["gen"][k][n]
            lot = np.array([rec["lot"][0], G["gen"][chain[-1][0]][chain[-1][1]]["lot"][1],
                            G["gen"][chain[-1][0]][chain[-1][1]]["lot"][2], rec["lot"][3]])
            r = Rnd(h32("coop", pl["name"]))
            lay = lot_layout("coop", lot, r, 0, "villa")
            if lay is None:
                continue
            fp, flags, lv, extra = lay
            for o in chain[1:]:
                G["gen"][o[0]][o[1]]["kind"] = "gone"
                used.add(o)
            for m2, x2 in enumerate(G["gen"][k]):
                if x2.get("parent") in [c[1] for c in chain if c[0] == k]:
                    x2["kind"] = "gone"
            rec.update({"kind": "coop", "p": fp, "lot": lot, "flags": flags, "levels": lv, "gate": 0,
                        "name": f"{pl['name']} Co-op"})
            used.add(kn)
            cnt["co-op: added"] += 1
            done = True
            break
        if not done:
            cnt["co-op: no room"] += 1
    stats["block groups"] = dict(cnt)
    # the group of every generated record (for the tests): an index per group
    gid = {}
    for (k, n), gk in group_of.items():
        if house_n[gk] >= GROUP_MIN:
            G["gen"][k][n]["group"] = gid.setdefault(gk, len(gid) + 1)


# ---------------------------------------------------------------- the exact check

EXACT = 0.05   # m: what the exact check keeps clear beyond a pavement's back (the rasters keep SAFE)
# a mapped block of flats or offices this near (beyond the pavement) one of these streets has shops on its
# ground floor (Tunis Street, Salem Al-Mubarak Street, Fahaheel's): in the apartment suburbs and the city
# the side streets' too, about half of them
SHOP_STREETS = {"primary", "secondary", "tertiary"}
SHOP_NEAR = 10.0


def road_segments(k):
    """the centre lines' segments of the streets and service lanes round a tile: a (n, 2), b (n, 2), the
    clearance each needs (n,), whether it's a shop street's (n,), whether it's a service lane's (n,)"""
    A, B, C, M, L = [], [], [], [], []
    for _, t in neighbourhood(G["tiles"], *k):
        for r in t["roads"]:
            p = r["p"]
            if len(p) < 2:
                continue
            A.append(p[:-1])
            B.append(p[1:])
            C.append(np.full(len(p) - 1, clearance(r) + EXACT))
            M.append(np.full(len(p) - 1, r["cls"] in SHOP_STREETS))
            L.append(np.zeros(len(p) - 1, bool))
    for r in lanes_near(*k):
        p = r["p"]
        A.append(p[:-1])
        B.append(p[1:])
        C.append(np.full(len(p) - 1, lane_clearance(r) + EXACT))
        M.append(np.zeros(len(p) - 1, bool))
        L.append(np.ones(len(p) - 1, bool))
    if not A:
        return np.zeros((0, 2)), np.zeros((0, 2)), np.zeros(0), np.zeros(0, bool), np.zeros(0, bool)
    return np.concatenate(A), np.concatenate(B), np.concatenate(C), np.concatenate(M), np.concatenate(L)


def _pt_seg(P, A, B):
    """distances, points P (m, 2) to segments A-B (n, 2): (m, n)"""
    e = B - A
    L = np.maximum((e * e).sum(axis=1), 1e-12)
    d = P[:, None, :] - A[None, :, :]
    t = np.clip((d * e[None]).sum(axis=2) / L[None], 0, 1)
    q = d - t[..., None] * e[None]
    return np.hypot(q[..., 0], q[..., 1])


def poly_seg_dist(poly, A, B):
    """how far a polygon is from each segment (n,): 0 where a segment crosses it or is in it"""
    E0, E1 = poly, np.roll(poly, -1, axis=0)
    d = np.minimum(_pt_seg(poly, A, B).min(axis=0), np.minimum(_pt_seg(A, E0, E1).min(axis=1), _pt_seg(B, E0, E1).min(axis=1)))

    def orient(p, q, r):   # p, q: (n, 1, 2) or (1, m, 2)
        return np.sign((q[..., 0] - p[..., 0]) * (r[..., 1] - p[..., 1]) - (q[..., 1] - p[..., 1]) * (r[..., 0] - p[..., 0]))
    a, b = A[:, None, :], B[:, None, :]
    c, e = E0[None], E1[None]
    crosses = ((orient(a, b, c) * orient(a, b, e) < 0) & (orient(c, e, a) * orient(c, e, b) < 0)).any(axis=1)
    inside = pip(A[:, 0], A[:, 1], poly) | pip(B[:, 0], B[:, 1], poly)
    d[crosses | inside] = 0.0
    return d


def exact_clear(k, recs, st):
    """every record's outline and lot checked against the streets' centre lines exactly (the rasters'
    pixels may eat into SAFE): a record too near is shrunk about its lot's (else its outline's) centroid,
    its annexes with it, or dropped. Returns the records kept."""
    A, B, C, M, LN = road_segments(k)
    lo, hi = np.minimum(A, B), np.maximum(A, B)

    def near(shapes, extra=0.0):
        ps = np.concatenate(shapes)
        m = ((lo - C[:, None] - extra < ps.max(axis=0)).all(axis=1) & (hi + C[:, None] + extra > ps.min(axis=0)).all(axis=1))
        return m

    def ok(shapes, m):
        if not m.any():
            return True
        for q in shapes:
            if (poly_seg_dist(q, A[m], B[m]) < C[m]).any():
                return False
        return True

    children = defaultdict(list)
    for r in recs:
        if r.get("parent_rec") is not None:
            children[id(r["parent_rec"])].append(r)
    gone = set()
    for r in recs:
        if r.get("parent_rec") is not None or not len(r["p"]):
            continue
        real = bool(r["flags"] & REAL)
        if real and r.get("lot") is not None:
            # (a mapped house stands where OSM has it, a service lane or not; its yard keeps off the lanes)
            y = np.asarray(r["lot"], float)
            m = near([y]) & LN
            if not ok([y], m):
                r["lot"], r["gate"] = None, 255
                r["flags"] &= ~WALLED
                st["exact: a yard on a service lane, left out"] += 1
        fam = [r] + children[id(r)]
        shapes = [np.asarray(x["p"], float).reshape(-1, 2) for x in fam if len(x["p"]) >= 3]
        if r.get("lot") is not None:
            shapes.append(np.asarray(r["lot"], float))
        if not shapes:
            continue
        m = near(shapes)
        if real:
            m &= ~LN
        if ok(shapes, m):
            continue
        st["exact: too near a street"] += 1
        about = centroid(np.asarray(r["lot"] if r.get("lot") is not None else r["p"], float))
        for f in np.arange(0.98, 0.79, -0.02):
            sc = [about + (q - about) * f for q in shapes]
            if ok(sc, m):
                n = 0
                for x in fam:
                    if len(x["p"]) >= 3:
                        x["p"] = sc[n]
                        n += 1
                if r.get("lot") is not None:
                    r["lot"] = sc[n]
                st["exact: shrunk"] += 1
                break
        else:
            st["exact: dropped"] += 1
            gone.update(id(x) for x in fam)
    kept = [r for r in recs if id(r) not in gone]
    # the mapped flats' and offices' shop fronts
    for r in kept:
        if not (r["flags"] & REAL) or r["kind"] not in ("apartment", "commercial") or r["flags"] & SHOPS or len(r["p"]) < 3:
            continue
        q = np.asarray(r["p"], float)
        m = near([q], SHOP_NEAR)
        if not m.any():
            continue
        d = poly_seg_dist(q, A[m], B[m]) - C[m]
        main = (d < SHOP_NEAR) & M[m]
        side = (d < SHOP_NEAR) & ~M[m]
        if main.any() or (side.any() and r.get("zone") in ("apartment", "city") and Rnd(r["seed"] ^ 0x51ab)() < 0.5):
            r["flags"] |= SHOPS
            st["shop fronts on mapped flats and offices"] += 1
    return kept


# ---------------------------------------------------------------- the files

MAGIC = 0x31424B52   # "RKB1"
QB = 16              # the files' unit: 1/16 m from the tile's corner


def encode(k, recs):
    i, j = k
    S = bs.Strings()
    head = bytearray()
    pts = bytearray()
    npts = 0
    ox, oz = i * TILE, j * TILE
    for r in recs:
        fp = np.asarray(r["p"], float).reshape(-1, 2)
        lot = r.get("lot")
        lot = np.zeros((0, 2)) if lot is None else np.asarray(lot, float)
        hgt = r.get("height")
        hdm = int(round(hgt * 10)) if hgt else 0
        head += struct.pack("<BBHBBBBHHII", K[r["kind"]], min(255, max(0, int(r["levels"] or 0))), min(65535, hdm),
                            r["flags"] & 255, r["gate"] & 255, len(fp), len(lot), S(r.get("name")), 0,
                            r["seed"] & 0xFFFFFFFF, r.get("group", 0) & 0xFFFFFFFF)
        gate = r["gate"] & 255
        if len(fp) >= 3 and area(fp) > 0:
            fp = fp[::-1]
        if len(lot) >= 3 and area(lot) > 0:
            lot = lot[::-1]
            if gate != 255:
                # (edge g ran lot[g] -> lot[g + 1]; reversed, it runs from the new lot[n - 2 - g])
                gate = (len(lot) - 2 - gate) % len(lot)
        head[-20 + 5:-20 + 6] = bytes([gate])
        for q in (fp, lot):
            for x, z in q:
                pts += struct.pack("<hh", int(round((x - ox) * QB)), int(round((z - oz) * QB)))
                npts += 1
    sb = S.pack()
    hdr = struct.pack("<IHhhHII", MAGIC, 1, i, j, len(S.list), len(recs), npts)
    hdr += b"\0" * (32 - len(hdr))
    return hdr + sb + bytes(head) + bytes(pts)


def finish_record(r, real=False):
    """storeys and height for a record with none"""
    kind = r["kind"]
    rnd = Rnd(r["seed"] ^ 0x5bd1e995)
    if r.get("height") and not r.get("levels"):
        r["levels"] = max(1, int(round(r["height"] / 3.4)))
    if not r.get("levels"):
        z, h, a = r.get("zone"), r.get("h") or 0.0, abs(area(np.asarray(r["p"], float))) if len(r["p"]) >= 3 else 0.0
        if kind == "villa":
            r["levels"] = villa_levels(h, rnd)
        elif kind == "apartment":
            r["levels"] = housing.storeys(r.get("suburb"), h, a, r.get("med") or 400.0, rnd, G["homes"].storeys)
        elif kind in ("commercial", "civic"):
            r["levels"] = office_levels(h, a, z, rnd)
        elif kind == "tower":
            r["levels"] = int(round(min(30.0, max(8.0, h / 3.6 * rnd.uni(1.0, 1.6)))))
        elif kind in ("school",):
            r["levels"] = 2
        elif kind == "hospital":
            r["levels"] = int(round(rnd.uni(3, 7)))
        elif kind in ("mall", "coop"):
            r["levels"] = 2
        else:
            r["levels"] = 1
    if kind == "villa":
        r["levels"] = min(r["levels"], 4)
    if kind == "commercial" and r["levels"] >= 14:
        r["kind"] = "tower"


def build(only=None):
    t0 = time.time()
    stats = {}
    log("reading the street tiles …")
    tiles, ground = load_tiles()
    log(f"  {len(tiles)} tiles ({time.time() - t0:.0f} s)")
    lanes, src, nl = load_lanes(tiles)
    G["lanes"] = lanes
    log(f"  {nl} service lanes, from {src}")
    stats["service lanes"] = {"from": src, "lanes": nl}
    G["wc"] = worldcover()
    G["lc"] = landcover_2024()
    log(f"  WorldCover: {G['wc'].shape} ({time.time() - t0:.0f} s)")
    blds = load_buildings()
    log(f"  {len(blds)} outlines ({time.time() - t0:.0f} s)")
    places = load_places()
    areas = load_area_polys()
    log(f"  {len(places)} places, {len(areas)} mapped areas")
    G.update(tiles=tiles, ground=ground, places=places, areas=areas,
             places_xy=np.array([[p["x"], p["z"]] for p in places]))
    log("villas or flats, street block by street block (housing.py) …")

    def streets(x0, z0, x1, z1):
        for i in range(int(x0 // TILE) - 1, int(x1 // TILE) + 2):
            for j in range(int(z0 // TILE) - 1, int(z1 // TILE) + 2):
                for r in tiles[(i, j)]["roads"] if (i, j) in tiles else ():
                    yield r["p"], r["w"]
    G["homes"] = housing.decide(blds, housing.street_blocks(np.array([b["c"] for b in blds]), streets, lambda: Pool(JOBS)))
    del G["homes"].cells
    G["roofs"] = housing.download(ROOFS_URL, os.path.join(housing.CACHE, "ghsl", "GHS_BUILT_S_E2018_54009_10_R6_C23.tif"))
    by_tile = defaultdict(list)
    for b in blds:
        by_tile[b["tile"]].append(b)
    del blds
    G["bld_by_tile"] = by_tile
    G["bcount"] = {k: sum(len(by_tile.get((a, b), [])) for a, b in tiles_near(*k)) for k in tiles}
    abt = defaultdict(list)
    for a in areas:
        abt[(int(math.floor(a["c"][0] / TILE)), int(math.floor(a["c"][1] / TILE)))].append(a)
    G["areas_by_tile"] = abt
    # areas reaching far from their centroid's tile: listed in every tile they cover (within 2 tiles is looked at)
    for a in areas:
        i0, j0 = (int(math.floor(v / TILE)) for v in a["lo"])
        i1, j1 = (int(math.floor(v / TILE)) for v in a["hi"])
        ci, cj = int(math.floor(a["c"][0] / TILE)), int(math.floor(a["c"][1] / TILE))
        if i1 - i0 > 2 or j1 - j0 > 2:
            for ii in range(i0, i1 + 1, 3):
                for jj in range(j0, j1 + 1, 3):
                    if (ii, jj) != (ci, cj):
                        abt[(ii, jj)].append(a)
    resk = Counter()
    for k, t in tiles.items():
        for r in t["roads"]:
            if r["cls"] in ("residential", "living_street", "unclassified"):
                resk[k] += float(np.hypot(*(r["p"][1:] - r["p"][:-1]).T).sum()) / 1000
    G["density"] = {k: sum(resk.get(n, 0) for n in tiles_near(*k)) / 9 for k in tiles}

    work = sorted(k for k in tiles if tiles[k]["roads"] or by_tile.get(k))
    if only:
        want = set()
        for k in only:
            want.update(tiles_near(*k, 1))
        work = [k for k in work if k in want]
    phases = [[k for k in work if phase_of(k) == p] for p in range(4)]

    def run(fn, name, store, merge):
        tt = time.time()
        st = Counter()
        for p in range(4):
            tidy()
            # (a worker comes to own the pages it reads, their reference counts changing: a new one now and then)
            with Pool(JOBS, maxtasksperchild=40) as pool:
                for k, out, s in pool.imap(fn, phases[p], chunksize=4):
                    merge(store, k, out)
                    st.update(s)
        log(f"  {name}: {dict(st)} ({time.time() - tt:.0f} s)")
        stats[name] = dict(st)

    G["kept1"], G["yards"], G["gen"] = {}, {}, {}
    log("pass 1: the real outlines …")

    def keep(s, k, o):
        s[k] = o
        by_tile[k] = ()     # (done with: not kept twice)
    run(pass_outlines, "outlines", G["kept1"], keep)
    log("pass 2: the houses' yards …")
    run(pass_yards, "yards", G["yards"], lambda s, k, o: s.__setitem__(k, o))
    log("pass 3: generated lots and mapped places …")
    run(pass_lots, "lots", G["gen"], lambda s, k, o: s.__setitem__(k, o))
    flats_to_register(stats)
    log(f"  flats: {stats['flats']}")
    log("pass 4: block groups …")
    groups_and_amenities(stats)
    log(f"  {stats['block groups']}")

    # the records
    os.makedirs(OUT, exist_ok=True)
    if not only:
        for f in os.listdir(OUT):
            if f.endswith(".bin"):
                os.remove(os.path.join(OUT, f))
    index = []
    exact_st = Counter()
    kinds = Counter()
    total = 0
    for k in sorted(set(G["kept1"]) | set(G["gen"])):
        recs = []
        for n, b in enumerate(G["kept1"].get(k, [])):
            y = G["yards"].get(k, {}).get(n)
            kind = b["kind"]
            if kind is None:
                kind = "villa" if y is not None else "commercial"
            r = {"kind": kind, "p": b["p"], "lot": y[0] if y else None, "gate": y[1] if y else 255,
                 "flags": REAL | (WALLED if y else 0), "levels": b["levels"], "height": b["height"],
                 "seed": b["id"], "name": b["name"] if kind in ("mosque", "mall", "coop", "school", "hospital", "tower", "civic") else None,
                 "zone": b.get("zone"), "h": b.get("h"), "med": b.get("med"), "suburb": b.get("suburb")}
            if kind == "villa" and y is not None:
                rr = Rnd(b["id"])
                if rr() < 0.5:
                    r["flags"] |= TREE
            finish_record(r, True)
            recs.append(r)
        gl = G["gen"].get(k, [])
        for g in gl:
            if g["kind"] == "gone":
                continue
            if g.get("parent") is not None:
                g["parent_rec"] = gl[g["parent"]]
            finish_record(g)
            recs.append(g)
        recs = exact_clear(k, recs, exact_st)
        if not recs:
            continue
        for r in recs:
            kinds[("real " if r["flags"] & REAL else "generated ") + r["kind"]] += 1
        b = encode(k, recs)
        if only and k not in set(only):
            continue
        with open(os.path.join(OUT, f"{k[0]}_{k[1]}.bin"), "wb") as f:
            f.write(b)
        index.append([k[0], k[1], len(b), len(recs)])
        total += len(b)
    stats["exact"] = dict(exact_st)
    log(f"  exact check: {dict(exact_st)}")
    stats["kinds"] = dict(sorted(kinds.items()))
    stats["bytes"] = total
    stats["tiles"] = len(index)
    meta = {"version": 1, "tile": TILE, "kinds": KINDS, "tiles": index,
            "counts": {"buildings": sum(t[3] for t in index), "bytes": total}}
    if not only:
        with open(os.path.join(OUT, "index.json"), "w") as f:
            json.dump(meta, f, separators=(",", ":"))
    cache = os.path.join(ROOT, "assets-src", "maps", ".cache")
    os.makedirs(cache, exist_ok=True)
    with open(os.path.join(cache, "build_buildings_stats.json"), "w") as f:
        json.dump(stats, f, indent=1, default=str)
    log(f"done: {len(index)} tiles, {total / 1e6:.1f} MB, {time.time() - t0:.0f} s")
    for kk, v in sorted(kinds.items()):
        log(f"  {kk}: {v}")


def main():
    global JOBS
    only = None
    if "--jobs" in sys.argv:
        JOBS = max(1, int(sys.argv[sys.argv.index("--jobs") + 1]))
    if "--tiles" in sys.argv:
        only = [tuple(int(v) for v in s.split("_")) for s in sys.argv[sys.argv.index("--tiles") + 1].split(",")]
    build(only)


if __name__ == "__main__":
    main()

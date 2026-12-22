"""Real-size Kuwait: which homes are villas and which are blocks of flats, street block by street block.

Used by build_buildings.py (which reads the streets and the outlines: street_blocks(), decide()); on its own
    python3 -I tools/kuwait/housing.py --fetch     downloads osm-blocks.json.gz again (Overpass)

Why not OpenStreetMap's tags alone: the 184,112 outlines were traced and tagged a suburb at a time, all
of Jabriya building=house (its investment blocks 1 and 3 too), all of Firdous (government houses)
building=apartments. So a tag counts only where it says something of its own building: where it differs
from its block's, or comes with storeys, a height or a name.

The evidence, by what it decides:
  1. Where flats may stand at all. Kuwait Municipality zones land "private housing" (sakan khas: villas)
     or "investment housing" (sakan istithmari: flats), and few suburbs have any of the latter. Which:
     assets-src/maps/real/housing.json, a table with its sources (Kuwait Finance House's price tables of
     investment land by suburb; the Municipality's and the Municipal Council's own statements on blocks).
  2. Which street blocks of those suburbs. GHS-BUILT-H R2023A (the EU's Joint Research Centre, CC BY 4.0):
     the average height of the buildings in each 100 m pixel, 2018. Kuwait's villa blocks average 9 to
     16 m in it, its investment blocks 20 to 34. A pixel spans a street or two, so the pixels are first
     unmixed: each street block gets the height that, averaged over the outlines each pixel covers,
     gives the raster back (unmix()).
  3. How the outlines stand, where the height is in between: villas wall to wall on plots of 400 to 750 m2,
     250 to 350 m2 each; flats with open ground round them, 350 to 600 m2 each.
The unit is the street block (the ground ringed by streets, cut at the Municipality's block boundaries,
OSM's admin_level 7 relations): zoning runs along the streets, never through a row of houses.
Everything starts as villas: a street block is flats only in a suburb with investment land and only if its
score says so (decide()). Elsewhere, the new suburbs too, only a mapped building whose own tags say so is.

Storeys: a street block's height over STOREY m, spread building by building (storeys()) within the
suburb's own range in the table.

© OpenStreetMap contributors (ODbL 1.0) for the outlines, the suburbs and the blocks. GHSL: "Pesaresi M.,
Politis P. (2023): GHS-BUILT-H R2023A, European Commission, Joint Research Centre (JRC),
doi:10.2905/85005901-3A49-48DD-9D19-6261354F56FE", CC BY 4.0, (c) European Union.
"""
import gzip, io, json, math, os, re, struct, sys, time, zipfile
from collections import Counter, defaultdict
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_streets as bs  # noqa: E402

SRC = bs.SRC
CACHE = os.path.join(bs.ROOT, "assets-src", "maps", ".cache")
TABLE = os.path.join(SRC, "housing.json")
BLOCKS = os.path.join(SRC, "osm-blocks.json.gz")

OVERPASS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
QUERY = """[out:json][timeout:180][bbox:28.45,46.5,30.15,48.7];
(relation["place"~"^(neighbourhood|suburb|quarter|town|village)$"];relation["boundary"="administrative"]["admin_level"~"^(5|6|7|8)$"];);
out geom;
"""
KEEP_TAGS = ("name", "name:en", "name:ar", "place", "admin_level", "boundary", "landuse", "industrial", "ref")

GHS_URL = ("https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_BUILT_H_GLOBE_R2023A/"
           "GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_54009_100/V1-0/tiles/"
           "GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_54009_100_V1_0_R6_C23.zip")

CH, MG, RG = 6000.0, 600.0, 2.0   # the street blocks' chunks: side, margin, pixel (m)
STEP = 5                          # the kept grid: every STEP-th pixel (10 m)
OPEN = 1.5e8                      # m2: a district bigger than this with no blocks is open country, whatever it's tagged
BIG = 90000.0                     # m2: ground with no streets in it bigger than this is cut into cells
CELL = 150.0                      # m: ... this size

STOREY = 3.2


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------- the suburbs and their blocks

def fetch():
    import urllib.parse, urllib.request
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    for url in OVERPASS:
        log(f"fetching {url} ...")
        try:
            r = urllib.request.Request(url, data=body, headers={"User-Agent": "nation965-build/1.0"})
            d = json.loads(urllib.request.urlopen(r, timeout=300).read())
        except OSError as e:
            log(f"  {e}")
            continue
        out = []
        for e in d["elements"]:
            b = e["bounds"]
            if b["maxlat"] < 28.5 or b["minlat"] > 30.11 or b["maxlon"] < 46.5:
                continue
            m = [{"type": "way", "ref": w["ref"], "role": w["role"],
                  "geometry": [{"lat": round(p["lat"], 6), "lon": round(p["lon"], 6)} for p in w["geometry"] if p]}
                 for w in e["members"] if w["type"] == "way" and w.get("geometry")]
            if m:
                out.append({"type": "relation", "id": e["id"], "bounds": b,
                            "tags": {k: v for k, v in e["tags"].items() if k in KEEP_TAGS}, "members": m})
        d = {"version": d["version"], "generator": d["generator"], "osm3s": d["osm3s"], "elements": out}
        with open(BLOCKS, "wb") as o, gzip.GzipFile(filename="", mode="wb", fileobj=o, compresslevel=9, mtime=0) as z:
            z.write(json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode())
        log(f"  {len(out)} relations, {os.path.getsize(BLOCKS)} bytes")
        return
    raise SystemExit("no Overpass server answered")


def rings_of(members):
    """a relation's outer ways joined end to end: closed rings (world m)"""
    ways = [[(p["lat"], p["lon"]) for p in w["geometry"]] for w in members if w.get("role") != "inner" and len(w["geometry"]) > 1]
    out = []
    while ways:
        r = ways.pop(0)
        grown = True
        while grown and r[0] != r[-1]:
            grown = False
            for k, w in enumerate(ways):
                if w[0] == r[-1]:
                    r = r + w[1:]
                elif w[-1] == r[-1]:
                    r = r + w[::-1][1:]
                elif w[-1] == r[0]:
                    r = w + r[1:]
                elif w[0] == r[0]:
                    r = w[::-1] + r[1:]
                else:
                    continue
                ways.pop(k)
                grown = True
                break
        if len(r) >= 4:
            x, z = bs.world([p[1] for p in r], [p[0] for p in r])
            out.append(np.stack([x, z], axis=1))
    return out


def ring_area(p):
    x, z = p[:, 0], p[:, 1]
    return abs(0.5 * float(np.sum(x * np.roll(z, -1) - np.roll(x, -1) * z)))


def plain(s):
    """a name to compare by: no case, accents' marks or punctuation"""
    return re.sub(r"[^a-z0-9\u0600-\u06ff]+", " ", (s or "").lower().replace("’", "").replace("'", "")).strip()


def load_districts():
    """(suburbs, blocks): [{name, ar, rings, area, landuse, lo, hi}], the blocks' with their number too.
    OSM's admin_level 6 relations are the suburbs, 7 their blocks"""
    d = json.loads(gzip.open(BLOCKS).read())
    sub, blk = [], []
    for e in d["elements"]:
        t = e["tags"]
        lvl = t.get("admin_level")
        kind = "block" if lvl == "7" or t.get("place") in ("neighbourhood", "quarter") else "suburb" if lvl == "6" else None
        if kind is None or t.get("place") in ("district", "province", "subdistrict", "city", "county"):
            if t.get("name:en") not in ("Jahra", "Sabah Al-Ahmad"):
                continue
            kind = "suburb"
        r = rings_of(e["members"])
        if not r:
            continue
        a = sum(ring_area(q) for q in r)
        rec = {"id": e["id"], "name": t.get("name:en") or t.get("name") or "", "ar": t.get("name:ar") or t.get("name") or "",
               "rings": r, "area": a, "landuse": t.get("landuse"), "industrial": t.get("industrial"), "lo": np.min([q.min(axis=0) for q in r], axis=0),
               "hi": np.max([q.max(axis=0) for q in r], axis=0)}
        if kind == "block":
            m = re.search(r"(\d+)\s*([A-Da-d]?)\s*$", re.sub(r"[)\s]+$", "", rec["name"]))
            rec["no"] = int(m[1]) if m else 0
            blk.append(rec)
        else:
            sub.append(rec)
    return sub, blk


def load_table():
    """housing.json's suburbs by name: {name: {flats, storeys, flats_blocks, villa_blocks, use}}"""
    d = json.load(open(TABLE, encoding="utf-8"))
    out = {}
    for s in d["suburbs"]:
        for q in s["sources"]:
            if q not in d["sources"]:
                raise ValueError(f"housing.json: {s['name']}: no source {q}")
        out[plain(s["name"])] = s
    return out, d


# what OSM's landuse on a suburb's own relation makes of it (the table's "use" first)
USE_OF_LANDUSE = {"industrial": "industrial", "farmland": "farm", "farmyard": "farm", "military": "none",
                  "education": "none", "institutional": "none", "civic_admin": "none"}


def use_of(sub, table, blocks):
    """what a suburb is: homes, city, industrial, farm, pens, none, or None: open country (the table's word
    first, then OSM's landuse on it or on most of its blocks; blocks: its own, a town's covering most of it)"""
    r = table.get(plain(sub["name"]))
    if r and r.get("use"):
        return r["use"]
    town = sum(b["area"] for b in blocks) > 0.3 * sub["area"]
    lu = Counter(b["landuse"] for b in blocks if town).most_common(1)
    u = USE_OF_LANDUSE.get(sub["landuse"]) or (USE_OF_LANDUSE.get(lu[0][0]) if lu else None)
    if u:
        return u if town or sub["area"] < OPEN else None
    return "homes" if town or r or sub["area"] < 4e6 else None


# ---------------------------------------------------------------- the rasters (GHSL, World Mollweide)

def mollweide(lat, lon):
    """WGS 84 degrees to World Mollweide (ESRI:54009), m"""
    R = 6378137.0
    p, lm = np.radians(np.asarray(lat, float)), np.radians(np.asarray(lon, float))
    t = np.array(p, float)
    for _ in range(12):
        t = t - (2 * t + np.sin(2 * t) - np.pi * np.sin(p)) / (2 + 2 * np.cos(2 * t))
    return R * 2 * math.sqrt(2) / np.pi * lm * np.cos(t), R * math.sqrt(2) * np.sin(t)


def world_to_mollweide(x, z):
    return mollweide(bs.LAT0 - np.asarray(z, float) / bs.M_LAT, bs.LON0 + np.asarray(x, float) / bs.M_LON)


def tiff_window(path, x0, y0, x1, y1):
    """the pixels of a tiled, LZW GeoTIFF over a box in its own coordinates, only the tiles it needs being
    read: (array, x of its left edge, y of its top edge, pixel size)"""
    import build_buildings as bb
    with open(path, "rb") as f:
        get = bb._tiff_tags(f)
        W, H, tw, th = get(256)[0], get(257)[0], get(322)[0], get(323)[0]
        bits, comp = get(258)[0], get(259)[0]
        px = get(33550)[0]
        ox, oy = get(33922)[3], get(33922)[4]
        c0, c1 = max(0, int((x0 - ox) / px)), min(W, int((x1 - ox) / px) + 1)
        r0, r1 = max(0, int((oy - y1) / px)), min(H, int((oy - y0) / px) + 1)
        off, cnt = get(324), get(325)
        nx = (W + tw - 1) // tw
        dt = np.float32 if bits == 32 else np.uint8
        out = np.zeros((r1 - r0, c1 - c0), dt)
        for a in range(r0 // th, (r1 - 1) // th + 1):
            for b in range(c0 // tw, (c1 - 1) // tw + 1):
                k = a * nx + b
                if not cnt[k]:
                    continue
                t = _tile(f, off[k], cnt[k], tw, th, comp, bits)
                ra, rb, ca, cb = max(r0, a * th), min(r1, (a + 1) * th), max(c0, b * tw), min(c1, (b + 1) * tw)
                out[ra - r0:rb - r0, ca - c0:cb - c0] = t[ra - a * th:rb - a * th, ca - b * tw:cb - b * tw]
        return out, ox + c0 * px, oy - r0 * px, px


def _tile(f, off, cnt, tw, th, comp, bits):
    """one tile of a TIFF (8-bit, or 32-bit float), decoded by Pillow as a TIFF of its own"""
    f.seek(off)
    data = f.read(cnt)
    ents = [(256, 3, 1, tw), (257, 3, 1, th), (258, 3, 1, bits), (259, 3, 1, comp), (262, 3, 1, 1), (277, 3, 1, 1),
            (322, 3, 1, tw), (323, 3, 1, th), (324, 4, 1, 0), (325, 4, 1, cnt), (339, 3, 1, 3 if bits == 32 else 1)]
    ents[8] = (324, 4, 1, 8 + 2 + 12 * len(ents) + 4)
    b = bytearray(b"II*\x00" + struct.pack("<I", 8) + struct.pack("<H", len(ents)))
    for e in ents:
        b += struct.pack("<HHII", *e)
    b += b"\0\0\0\0" + data
    return np.asarray(Image.open(io.BytesIO(bytes(b))))


def download(url, path):
    """a zip's one .tif, kept in the cache (the first time)"""
    if os.path.exists(path):
        return path
    import shutil, urllib.request
    os.makedirs(os.path.dirname(path), exist_ok=True)
    log(f"  downloading {url.rsplit('/', 1)[1]} ...")
    with urllib.request.urlopen(url, timeout=900) as r, open(path + ".zip", "wb") as o:
        shutil.copyfileobj(r, o, 1 << 20)
    with zipfile.ZipFile(path + ".zip") as z:
        n = [i for i in z.infolist() if i.filename.endswith(".tif")][0]
        with z.open(n) as a, open(path + ".tmp", "wb") as o:
            shutil.copyfileobj(a, o, 1 << 20)
    os.replace(path + ".tmp", path)
    os.remove(path + ".zip")
    return path


class Raster:
    """a GHSL raster over the box of some points"""

    def __init__(self, path, x0, z0, x1, z1):
        mx, my = world_to_mollweide(*np.meshgrid(np.linspace(x0, x1, 9), np.linspace(z0, z1, 9)))
        self.a, self.x0, self.y0, self.px = tiff_window(path, mx.min() - 200, my.min() - 200, mx.max() + 200, my.max() + 200)

    def index(self, x, z):
        """the flat index of the pixel each point is in (clipped to the box)"""
        mx, my = world_to_mollweide(x, z)
        c = np.clip(((mx - self.x0) / self.px).astype(np.int64), 0, self.a.shape[1] - 1)
        r = np.clip(((self.y0 - my) / self.px).astype(np.int64), 0, self.a.shape[0] - 1)
        return r * self.a.shape[1] + c


# ---------------------------------------------------------------- the street blocks

G = {}   # what the workers read


def _chunk(ck):
    """one chunk of the country: its street blocks. Returns (chunk, keys, grid, points' index, points'
    cell): grid is each STEP-th pixel's cell (the chunk alone, no margin), an index into keys, -1 a wide road;
    a key is (kind, x, z, suburb, block, ...), the same whichever chunk sees it"""
    from build_buildings import label_runs
    x0, z0 = ck[0] * CH - MG, ck[1] * CH - MG
    N = int((CH + 2 * MG) / RG)
    im = Image.new("1", (N, N), 0)
    d = ImageDraw.Draw(im)
    for p, w in G["roads"](x0, z0, x0 + N * RG, z0 + N * RG):
        d.line([(float(u), float(v)) for u, v in (p - [x0, z0]) / RG], fill=1, width=max(2, int(math.ceil(w / RG))))
    lab, n = label_runs(~np.asarray(im, bool))
    f = lab.ravel()
    first = np.full(n + 1, N * N, np.int64)
    # (each component's first pixel: it's the smallest index, so writing them backwards leaves it)
    nz = np.nonzero(f)[0]
    first[f[nz[::-1]]] = nz[::-1]
    cnt = np.bincount(f, minlength=n + 1)
    border = np.zeros(n + 1, bool)
    for e in (lab[0], lab[-1], lab[:, 0], lab[:, -1]):
        border[np.unique(e)] = True
    border[0] = False
    loose = border | (cnt * RG * RG > BIG)

    def paint(lst):
        q = Image.new("I", (N, N), 0)
        dq = ImageDraw.Draw(q)
        for k in sorted(range(len(lst)), key=lambda k: -lst[k]["area"]):
            r = lst[k]
            if (r["hi"] < [x0, z0]).any() or (r["lo"] > [x0 + N * RG, z0 + N * RG]).any():
                continue
            for ring in r["rings"]:
                dq.polygon([(float(u), float(v)) for u, v in (ring - [x0, z0]) / RG], fill=k + 1)
        return np.asarray(q)
    S, B = paint(G["subs"]), paint(G["blks"])

    def keys_at(u, v):
        """the cells of pixels (u, v): (m, 6) ints; on a street, the nearest one's within 14 m"""
        L = lab[v, u]
        for du, dv in ((2, 0), (-2, 0), (0, 2), (0, -2), (4, 0), (-4, 0), (0, 4), (0, -4), (7, 7), (-7, 7), (7, -7), (-7, -7)):
            z = L == 0
            if not z.any():
                break
            L = np.where(z, lab[np.clip(v + dv, 0, N - 1), np.clip(u + du, 0, N - 1)], L)
        lo = loose[L] | (L == 0)
        fx, fz = first[L] % N, first[L] // N
        wx, wz = x0 + (u + 0.5) * RG, z0 + (v + 0.5) * RG
        k = np.zeros((len(u), 6), np.int64)
        k[:, 0] = lo
        k[:, 1] = np.where(lo, np.floor(wx / CELL), np.round(x0 + fx * RG))
        k[:, 2] = np.where(lo, np.floor(wz / CELL), np.round(z0 + fz * RG))
        k[:, 3], k[:, 4] = S[v, u], B[v, u]
        # (a loose cell keeps the two sides of a street that ends in the open apart no better than CELL does)
        return k, L == 0
    a, b = int(MG / RG), int((MG + CH) / RG)
    g = np.arange(a + STEP // 2, b, STEP)
    U, V = np.meshgrid(g, g)
    kg, street = keys_at(U.ravel(), V.ravel())
    pi = G["pts_by_chunk"].get(ck, np.zeros(0, np.int64))
    P = G["pts"][pi]
    kp = keys_at(((P[:, 0] - x0) / RG).astype(int), ((P[:, 1] - z0) / RG).astype(int))[0] if len(pi) else np.zeros((0, 6), np.int64)
    uniq, inv = np.unique(np.concatenate([kg, kp]), axis=0, return_inverse=True)
    inv = inv.ravel().astype(np.int32)
    grid = inv[:len(kg)].copy()
    grid[street] = -1
    m = len(g)
    return ck, uniq, grid.reshape(m, m), pi, inv[len(kg):]


# ---------------------------------------------------------------- villas or flats

HOME_TAGS = {"house", "apartments", "residential", "yes", "detached", "terrace", "villa", "flats"}
HOME_MIN, HOME_MAX = 90.0, 2500.0    # m2: the outlines a street block's size is taken from

# The score: over 0 is flats. These are a logistic regression's (each block counted alike), fitted to the street
# blocks whose answer the table's sources or OSM's tags give: Jabriya's, Khaitan's 3, 5 and 10, Sabah
# Al-Salem's, Mangaf's 2, and the nine blocks of investment suburbs with both houses and flats tagged (92 % right)
MID, PER_M = 14.0, 0.28         # m: the height that says neither, and the score a metre over it
GAP_MID = 1.12      # how far apart the outlines' middles are, over their size (the root of their area): villas
GAP_K, GAP_MAX = 10.0, 0.2      # stand wall to wall (0.9), flats with room round them (1.3); times the log of the ratio
AREA_MID, AREA_K = 350.0, 0.95  # m2: the outlines' size (times the log of the ratio)
TALL = 20.0         # m: a street block this high is flats or something as big
FEW_TALL, FEW_K, FEW_MAX = 0.14, 0.8, 2.0   # a block with fewer of its homes in those than this takes off: zoning goes
                                            # by the block, and one with nothing tall in it is villas (the log odds')
# and what the sources add
TAG_K, TAG_H = 3.0, 4.0     # OSM's tags' say in a block of an investment suburb that has both, where the heights bear
                            # them out: what's tagged flats at least so many metres higher than what's tagged houses
NO_VILLAS = 1.0     # a suburb with investment land priced and no private land
KNOWN = 6.0         # a block the table's sources name
FEW = 6             # flats tagged in a block of villas: so many are a mapper's word on each, more a mistake
OUTSIDE = 5.0       # what a block that isn't one of those the sources name takes off, in a suburb they name them all of
SMOOTH = 0.35       # how much of a street block's score is its neighbours' (its own block's, within NEAR m)
NEAR = 130.0
RIDGE = 0.15        # unmix(): how hard a street block's height is held to its raster's


def unmix(H, pix, cell, area, m0, nc):
    """a height for each street block such that each raster pixel's mean over the outlines in it (by area)
    is the raster's (least squares, held to m0 by RIDGE; gradient steps)"""
    up, pi = np.unique(pix, return_inverse=True)
    yp = H.ravel()[up].astype(float)
    key = pi.astype(np.int64) * nc + cell
    uk, ki = np.unique(key, return_inverse=True)
    w = np.bincount(ki, area)
    P, C = (uk // nc).astype(np.int64), (uk % nc).astype(np.int64)
    tot = np.bincount(P, w)
    w = w / tot[P]
    say = np.minimum(tot, 3000.0) / 3000.0 * (yp > 0)
    L = np.maximum(np.bincount(C, w * w * say[P], minlength=nc) + RIDGE, 0.05)
    h = m0.copy()
    for _ in range(200):
        e = (yp - np.bincount(P, w * h[C], minlength=len(up))) * say
        h += 0.4 * (np.bincount(C, w * e[P], minlength=nc) - RIDGE * (h - m0)) / L
    return h


def median_by(v, group, n):
    """the median of v in each of n groups (nan: none)"""
    out = np.full(n, np.nan)
    o = np.lexsort((v, group))
    g = group[o]
    s = np.searchsorted(g, np.arange(n + 1))
    k = s[1:] - s[:-1]
    has = k > 0
    a, b = s[:-1] + (k - 1) // 2, s[:-1] + k // 2
    vv = v[o]
    out[has] = (vv[a[has]] + vv[b[has]]) / 2
    return out


def spacing(p):
    """how far each point's nearest other is, m (60 at the most)"""
    out = np.full(len(p), 60.0)
    q = np.floor(p / 60.0).astype(np.int64)
    by = defaultdict(list)
    for n, k in enumerate(map(tuple, q.tolist())):
        by[k].append(n)
    for (a, b), v in by.items():
        near = [m for i in (a - 1, a, a + 1) for j in (b - 1, b, b + 1) for m in by.get((i, j), ())]
        d = np.hypot(p[v][:, None, 0] - p[near][None, :, 0], p[v][:, None, 1] - p[near][None, :, 1])
        d[d < 0.01] = 60.0
        out[v] = np.minimum(60.0, d.min(axis=1))
    return out


class Homes:
    """what decide() found: the zone and the raster's height anywhere, and each street block's"""

    def __init__(self):
        self.zone_of, self.h_of, self.sub_of, self.m = {}, {}, {}, int(CH / RG / STEP)

    def _at(self, x, z):
        ck = (int(math.floor(x / CH)), int(math.floor(z / CH)))
        s = RG * STEP
        return ck, min(self.m - 1, int((z - ck[1] * CH) / s)), min(self.m - 1, int((x - ck[0] * CH) / s))

    def zone(self, x, z):
        """villa, apartment, city, industrial, farm, pens, none; or None (open country, no suburb's)"""
        ck, r, c = self._at(x, z)
        g = self.zone_of.get(ck)
        return ZONES[g[r, c]] if g is not None else None

    def height(self, x, z):
        """the height (m) of the buildings round a point, 0 unknown"""
        ck, r, c = self._at(x, z)
        g = self.h_of.get(ck)
        return g[r, c] / 5.0 if g is not None else 0.0

    def suburb(self, x, z):
        """the suburb's name ("": none)"""
        ck, r, c = self._at(x, z)
        g = self.sub_of.get(ck)
        return self.names[g[r, c] - 1] if g is not None and g[r, c] else ""


ZONES = [None, "villa", "apartment", "city", "industrial", "farm", "pens", "none"]
ZC = {z: k for k, z in enumerate(ZONES)}


def street_blocks(pts, roads, pool):
    """the country's street blocks. pts: the outlines' middles; roads(x0, z0, x1, z1) -> [(points, width)],
    the streets over a box; pool() -> a multiprocessing pool. Returns {subs, blks, use (each suburb's),
    chunks, grids (each chunk's STEP-th pixels' street block, -1 a street), cell (each outline's), K (each
    street block's key: its suburb and block in K[:, 3:5], from 1)}"""
    from build_buildings import pip
    t0 = time.time()
    table, _ = load_table()
    subs, blks = load_districts()
    for name in table:
        if not any(plain(s["name"]) == name for s in subs):
            raise ValueError(f"housing.json: no suburb called {name} in osm-blocks.json.gz")
    ck = np.floor(pts / CH).astype(int)
    by = defaultdict(list)
    for n, k in enumerate(map(tuple, ck)):
        by[k].append(n)
    G.update(roads=roads, subs=subs, blks=blks, pts=pts, pts_by_chunk={k: np.array(v) for k, v in by.items()})
    # the chunks: the suburbs' (an outline out in the open is a street block of its own CELL)
    bc = np.array([(b["lo"] + b["hi"]) / 2 for b in blks])
    own = [[] for _ in subs]
    for k, s in enumerate(subs):
        m = np.nonzero(((bc >= s["lo"]) & (bc <= s["hi"])).all(axis=1))[0]
        if len(m):
            q = np.any([pip(bc[m, 0], bc[m, 1], r) for r in s["rings"]], axis=0)
            own[k] = [blks[i] for i in m[q]]
    use = [use_of(s, table, own[k]) for k, s in enumerate(subs)]
    chunks = set()
    for k, s in enumerate(subs):
        if use[k]:
            for i in range(int(s["lo"][0] // CH), int(s["hi"][0] // CH) + 1):
                for j in range(int(s["lo"][1] // CH), int(s["hi"][1] // CH) + 1):
                    if s["area"] < 2 * CH * CH or _touches(s["rings"], i * CH, j * CH, CH):
                        chunks.add((i, j))
    ids, grids = {}, {}
    cell = np.zeros(len(pts), np.int64)
    with pool() as p:
        for c, keys, grid, pi, pc in p.imap(_chunk, sorted(chunks)):
            loc = np.array([ids.setdefault(tuple(k), len(ids)) for k in keys.tolist()] + [-1], np.int32)
            grids[c] = loc[grid]
            cell[pi] = loc[pc]
    for c, v in by.items():
        if c not in chunks:
            for n in v:
                cell[n] = ids.setdefault((2, int(pts[n][0] // CELL), int(pts[n][1] // CELL), 0, 0, 0), len(ids))
    G.clear()
    log(f"  {len(ids)} street blocks in {len(chunks)} chunks ({time.time() - t0:.0f} s)")
    return {"subs": subs, "blks": blks, "use": use, "chunks": chunks, "grids": grids, "cell": cell,
            "K": np.array(list(ids), np.int64)}


def decide(outlines, SB):
    """outlines: [{c, area, raw}] (centroid, m2, OSM's building tag); SB: street_blocks(). Returns Homes, and
    writes into each outline its street block's zone ("home": villa or apartment where the suburb is homes,
    else its use), height "h" (m, 0 unknown), usual outline "med" (m2), score, suburb and block, and
    "tagged": flats by its own tag though its street block is villas"""
    t0 = time.time()
    table, _ = load_table()
    subs, blks, use, chunks, grids, cell, K = (SB[k] for k in ("subs", "blks", "use", "chunks", "grids", "cell", "K"))
    pts = np.array([o["c"] for o in outlines], float)
    area = np.array([o["area"] for o in outlines], float)
    raw = np.array([o["raw"] for o in outlines])
    nc = len(K)
    csub, cblk = K[:, 3] - 1, K[:, 4] - 1
    # the heights: the raster's over each street block's ground, and unmixed over its outlines
    path = download(GHS_URL, os.path.join(CACHE, "ghsl", "GHS_BUILT_H_ANBH_E2018_54009_100_R6_C23.tif"))
    lo, hi = np.min(list(chunks), axis=0) * CH, (np.max(list(chunks), axis=0) + 1) * CH
    R = Raster(path, lo[0], lo[1], hi[0], hi[1])
    H = R.a
    s = RG * STEP
    m = int(CH / RG / STEP)
    sw, sh, sx, sz, sn = (np.zeros(nc) for _ in range(5))
    for c, g in grids.items():
        cx = c[0] * CH + (np.arange(m) + 0.5) * s
        cz = c[1] * CH + (np.arange(m) + 0.5) * s
        X, Z = np.meshgrid(cx, cz)
        v = H.ravel()[R.index(X.ravel(), Z.ravel())]
        q = g.ravel()
        ok = q >= 0
        sn += np.bincount(q[ok], minlength=nc)
        sx += np.bincount(q[ok], X.ravel()[ok], minlength=nc)
        sz += np.bincount(q[ok], Z.ravel()[ok], minlength=nc)
        ok &= v > 0
        sw += np.bincount(q[ok], minlength=nc)
        sh += np.bincount(q[ok], v[ok], minlength=nc)
    hr = np.where(sw > 0, sh / np.maximum(sw, 1), 0.0)
    home = np.isin(raw, list(HOME_TAGS)) & (area > HOME_MIN) & (area < HOME_MAX)
    wa = np.where(home, np.minimum(area, 1500.0), 1e-3)
    pix = R.index(pts[:, 0], pts[:, 1])
    y = np.maximum(H.ravel()[pix], 0.0).astype(float)
    ca = np.bincount(cell, wa, minlength=nc)
    cy = np.where(ca > 0, np.bincount(cell, wa * y, minlength=nc) / np.maximum(ca, 1e-9), hr)
    bmed = median_by(y[home], cblk[cell[home]] + 1, len(blks) + 1)
    bm = np.where((cblk >= 0) & ~np.isnan(bmed[cblk + 1]), bmed[cblk + 1], cy)
    m0 = 0.5 * cy + 0.5 * bm
    h = np.where(ca > 0, unmix(H, pix, cell, wa, m0, nc), hr)
    h[(ca > 0) & (cy <= 0)] = 0.0
    n = np.bincount(cell[home], minlength=nc)
    med = median_by(area[home], cell[home], nc)
    bmeda = median_by(area[home], cblk[cell[home]] + 1, len(blks) + 1)
    med = np.where(np.isnan(med), np.where(cblk >= 0, bmeda[cblk + 1], np.nan), med)
    med = np.where(np.isnan(med), AREA_MID, med)
    # the score
    rec = [table.get(plain(x["name"]), {}) for x in subs]
    flats = np.array([r.get("flats") is True for r in rec] + [False])[csub]
    sc = PER_M * (np.clip(h, 5.0, 32.0) - MID) + AREA_K * np.log(np.clip(med, 120.0, 900.0) / AREA_MID)
    gap = median_by(spacing(pts[home]), cell[home], nc) / np.sqrt(np.clip(med, 120.0, 900.0))
    sc += np.where(np.isnan(gap), 0.0, GAP_K * np.clip(np.log(np.nan_to_num(gap, nan=1.0) / GAP_MID), -GAP_MAX, GAP_MAX))
    # how much of its block is tall (this street block aside), held to its suburb's share where homes are few
    tall = np.where(h >= TALL, n, 0)
    bn, bt = np.bincount(cblk + 1, n, minlength=len(blks) + 1), np.bincount(cblk + 1, tall, minlength=len(blks) + 1)
    sn_, st_ = np.bincount(csub + 1, n, minlength=len(subs) + 1), np.bincount(csub + 1, tall, minlength=len(subs) + 1)
    fs = ((st_ + 3) / (sn_ + 15))[csub + 1]
    fb = np.where(cblk >= 0, (bt[cblk + 1] - tall + 20 * fs) / (np.maximum(bn[cblk + 1] - n, 0) + 20), fs)
    sc += FEW_K * np.clip(np.log(fb / (1 - fb)) - math.log(FEW_TALL / (1 - FEW_TALL)), -FEW_MAX / FEW_K, 0.0)
    sc += np.array([NO_VILLAS if r.get("private_land") is False else 0.0 for r in rec] + [0.0])[csub]
    # OSM's tags where a block of an investment suburb has both, and they say something
    ap = np.bincount(cell[home & (raw == "apartments")], minlength=nc)
    ho = np.bincount(cell[home & (raw == "house")], minlength=nc)
    bap, bho = (np.bincount(cblk + 1, v, minlength=len(blks) + 1) for v in (ap, ho))
    share = bap / np.maximum(bap + bho, 1)
    both = flats & (cblk >= 0) & (share[cblk + 1] > 0.05) & (share[cblk + 1] < 0.95) & (ap + ho > 0)
    hap, hho = (np.bincount(cblk + 1, v * h, minlength=len(blks) + 1) / np.maximum(q, 1) for v, q in ((ap, bap), (ho, bho)))
    both &= (hap - hho)[cblk + 1] >= TAG_H
    sc += np.where(both, TAG_K * (2 * ap / np.maximum(ap + ho, 1) - 1), 0.0)
    sc = np.where(h <= 0, -2.0, sc)
    # its neighbours' (the same block's)
    cx = np.where(sn > 0, sx / np.maximum(sn, 1), np.bincount(cell, pts[:, 0], minlength=nc) / np.maximum(np.bincount(cell, minlength=nc), 1))
    cz = np.where(sn > 0, sz / np.maximum(sn, 1), np.bincount(cell, pts[:, 1], minlength=nc) / np.maximum(np.bincount(cell, minlength=nc), 1))
    near = _neighbours(cx, cz, cblk, n, sc)
    sc = np.where(np.isnan(near), sc, (1 - SMOOTH) * sc + SMOOTH * near)
    no = np.array([b["no"] for b in blks] + [-1])[cblk]
    for k, r in enumerate(rec):
        if r.get("flats_blocks"):
            sc[csub == k] += np.where(np.isin(no[csub == k], r["flats_blocks"]), KNOWN, -OUTSIDE)
        if r.get("villa_blocks"):
            sc[(csub == k) & np.isin(no, r["villa_blocks"])] -= KNOWN
    is_flats = (sc > 0) & flats
    zone = np.zeros(nc, np.uint8)
    u = np.array([ZC["villa"] if v == "homes" else ZC.get(v, 0) for v in use] + [0], np.uint8)[csub]
    zone[:] = u
    zone[(u == ZC["villa"]) & is_flats] = ZC["apartment"]
    # (elsewhere a tag says flats where it's one of a few in its block, or where the table says they're right)
    tagged = np.array([r.get("flats") == "tagged" for r in rec] + [False])[csub] | ((bap[cblk + 1] <= FEW) & (bho[cblk + 1] >= 20))
    out = Homes()
    for c, g in grids.items():
        out.sub_of[c] = np.concatenate([csub + 1, [0]]).astype(np.uint8)[g]
        # (on a street: the last cell's)
        out.zone_of[c] = np.concatenate([zone, [0]]).astype(np.uint8)[g]
        out.h_of[c] = np.concatenate([np.clip(np.round(h * 5), 0, 255), [0]]).astype(np.uint8)[g]
    names = [x["name"] for x in subs] + [""]
    nos = [b["no"] for b in blks] + [0]
    for k, o in enumerate(outlines):
        c = cell[k]
        o.update(home=ZONES[zone[c]], h=float(h[c]), med=float(med[c]), suburb=names[csub[c]], block=nos[cblk[c]], score=float(sc[c]),
                 tagged=bool(raw[k] == "apartments" and tagged[c] and not flats[c]))
    out.names = [x["name"] for x in subs]
    out.storeys = {x["name"]: tuple(r["storeys"]) for x, r in zip(subs, rec) if r.get("storeys")}
    out.plot = {x["name"]: r["plot"] for x, r in zip(subs, rec) if r.get("plot")}
    # (ports and refineries, the ones that aren't cut up into numbered blocks of plots: quays, tanks and plant,
    # which only the map knows: nothing is made up there)
    out.plant = {x["name"] for k, x in enumerate(subs) if not (csub == k).any() or (cblk[csub == k] >= 0).mean() < 0.3
                 and (x["industrial"] in ("port", "refinery") or "refinery" in x["name"].lower())}
    out.use = {x["name"]: v for x, v in zip(subs, use)}
    out.cells = {"n": n, "h": h, "med": med, "score": sc, "x": cx, "z": cz, "sub": csub, "blk": cblk, "zone": zone}
    out.subs, out.blks = subs, blks
    log(f"  flats: {int(is_flats[(u == ZC['villa'])].sum())} street blocks ({time.time() - t0:.0f} s)")
    return out


def _touches(rings, x0, z0, side):
    """whether an area reaches into a square: its outline does, or the square's middle is in it"""
    for r in rings:
        if ((r >= [x0, z0]) & (r <= [x0 + side, z0 + side])).all(axis=1).any():
            return True
        from build_buildings import pip
        if pip(np.array([x0 + side / 2]), np.array([z0 + side / 2]), r)[0]:
            return True
    return False


def _neighbours(cx, cz, blk, n, sc):
    """the mean score of the street blocks of the same block within NEAR m, by their homes (nan: none)"""
    out = np.full(len(cx), np.nan)
    by = defaultdict(list)
    for k in np.nonzero((n > 0) & (blk >= 0))[0]:
        by[blk[k]].append(k)
    for b, v in by.items():
        v = np.array(v)
        d = np.hypot(cx[v][:, None] - cx[v][None], cz[v][:, None] - cz[v][None])
        w = ((d < NEAR) & (d > 0)) * np.minimum(n[v], 20)[None, :]
        t = w.sum(axis=1)
        ok = t > 0
        out[v[ok]] = (w @ sc[v])[ok] / t[ok]
    return out


def storeys(sub, h, area_, med, rnd, table):
    """how many storeys a block of flats has: its suburb's range, higher the higher its street block is in
    the raster, the bigger the outline beside its neighbours, and by chance; where the range is a wide one
    (Mahboula's, the seafronts'), most of them near its foot and a few towers"""
    lo, hi = table.get(sub) or (5, 9)
    a = min(1.0, max(0.0, (h - 15.0) / 17.0)) if h > 0 else 0.4
    b = min(1.0, max(0.0, 0.5 + 0.6 * math.log(max(60.0, area_) / max(120.0, med))))
    q = 0.4 * a + 0.25 * b + 0.35 * rnd()
    return int(round(lo + (hi - lo) * q ** (1.25 + 0.1 * max(0, hi - lo - 9))))


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        fetch()

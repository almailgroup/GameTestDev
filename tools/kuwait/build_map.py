"""Real-size Kuwait: what the map screen and the place names need (public/assets/real/map.json).

    python3 tools/kuwait/build_map.py            (a few seconds; needs numpy)
    python3 tools/kuwait/build_map.py --fetch    (downloads osm-labels.json.gz again first)

In (assets-src/maps/real/, OpenStreetMap: © OpenStreetMap contributors, ODbL 1.0):
  osm-coast.json.gz    natural=coastline (land on the left)
  osm-labels.json.gz   every place=* node, way and relation in the bbox, with its tags, its centre
                       (ways) and its bounds (ways and relations); the query is QUERY below

Out: public/assets/real/map.json
  places  the named places worth a label: [kind, name, name:en, name:ar, population, x, z, size]
          (kind is OSM's place=*; x, z world metres, src/world/real/geo.ts; size: half the bounds'
          diagonal, m, 0 for a node). Which of them show, and with which names, is the game's
          choice (src/world/real/places.ts): this keeps OSM's own tags and leaves out only what is
          never a place's name (the numbered blocks, the units of a work camp, squares and plots).
  land    the land as rings of world metres, flat [x, z, x, z, …] rounded to the metre: the
          mainland's coast closed round the land side far inland, then the islands
  holes   the lakes and lagoons inside them (the same)
  The coast is the streets' own (build_streets.load_coast), simplified by Douglas-Peucker to TOL m.
"""
import gzip, json, os, re, sys, urllib.parse, urllib.request

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from build_streets import SRC, OUT, dp, load_coast, shoelace, world  # noqa: E402

TOL = 3.0
FAR = 400000.0
ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
QUERY = """[out:json][timeout:120][bbox:28.45,46.5,30.15,48.7];
(node["place"];way["place"];relation["place"];);
out tags center bb;
"""
KINDS = {"country", "state", "city", "town", "suburb", "village", "hamlet", "neighbourhood", "quarter", "locality", "island", "islet", "region", "field"}
# (never a place's own name: a numbered block, a work camp's unit, a road)
JUNK = re.compile(r"^(block|unit)\b|\bblock \d|قطعة|قطغة|بلوك|^طريق|^ق\d", re.I)


def log(*a):
    print(*a, flush=True)


def fetch():
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    for url in ENDPOINTS:
        try:
            log(f"fetching {url} …")
            req = urllib.request.Request(url, data=body, headers={"User-Agent": "nation965-build/1.0"})
            d = json.loads(urllib.request.urlopen(req, timeout=300).read())
            if not d.get("elements"):
                raise ValueError("no elements")
            with gzip.open(os.path.join(SRC, "osm-labels.json.gz"), "wt", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
            log(f"  {len(d['elements'])} elements")
            return
        except Exception as e:  # noqa: BLE001
            log("  failed:", e)
    raise SystemExit("couldn't fetch the places")


def places():
    els = json.load(gzip.open(os.path.join(SRC, "osm-labels.json.gz"), "rt", encoding="utf-8"))["elements"]
    out = []
    for e in els:
        t = e.get("tags", {})
        kind = t.get("place")
        if kind not in KINDS:
            continue
        name, en, ar = t.get("name"), t.get("name:en"), t.get("name:ar")
        if not (name or en or ar):
            continue
        if any(JUNK.search(s or "") for s in (name, en)):
            continue
        # (a relation's neighbourhoods here are all numbered blocks; the rest by their bounds' middle)
        b = e.get("bounds")
        if e["type"] == "node":
            lat, lon = e["lat"], e["lon"]
        elif "center" in e:
            lat, lon = e["center"]["lat"], e["center"]["lon"]
        elif b:
            lat, lon = (b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2
        else:
            continue
        size = 0
        if b and e["type"] != "node":
            x0, z0 = world(b["minlon"], b["maxlat"])
            x1, z1 = world(b["maxlon"], b["minlat"])
            size = int(round(float(np.hypot(x1 - x0, z1 - z0)) / 2))
        x, z = world(lon, lat)
        try:
            pop = int(re.sub(r"[^0-9]", "", t.get("population", "")) or 0)
        except ValueError:
            pop = 0
        out.append([kind, name or "", en or "", ar or "", pop, int(round(float(x))), int(round(float(z))), size])
    out.sort(key=lambda p: (p[6], p[5]))
    return out


def flat(c):
    keep = dp(c, TOL)
    q = np.round(c[keep]).astype(int)
    return q.reshape(-1).tolist()


def coast():
    closed, opened = load_coast({})
    land, holes = [], []
    for c in opened:
        # land on the left: the chain runs north from Saudi Arabia to Iraq; closed round the west
        ring = np.concatenate([c, [[c[-1][0], -FAR], [-FAR, -FAR], [-FAR, FAR], [c[0][0], FAR]]])
        land.append(flat(ring))
    for c in closed:
        if len(c) < 4:
            continue
        (land if shoelace(c[:, 0], c[:, 1]) < 0 else holes).append(flat(c))
    return land, holes, len(opened)


def main():
    if "--fetch" in sys.argv[1:]:
        fetch()
    p = places()
    land, holes, n_open = coast()
    data = {"note": "built by tools/kuwait/build_map.py from OpenStreetMap (\u00a9 OpenStreetMap contributors, ODbL 1.0)", "places": p, "land": land, "holes": holes}
    path = os.path.join(OUT, "map.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    log(json.dumps({"places": len(p), "land_rings": len(land), "open_chains": n_open, "holes": len(holes),
                    "points": sum(len(r) // 2 for r in land + holes), "bytes": os.path.getsize(path)}))


if __name__ == "__main__":
    main()

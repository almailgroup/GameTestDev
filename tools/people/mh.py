"""Reading MakeHuman's data (base mesh, targets, skin weights, clothes): numpy only.

Everything is in MakeHuman's own space: decimetres, y up, z forward (the face looks to +z), +x is the
person's left. The arms hang down and out (an "A" pose).
"""
import glob, gzip, json, os, re, struct, functools
import numpy as np


class Base:
    """The base mesh: 19158 points (13380 of them the body, the rest helpers the clothes are tied to)."""

    def __init__(self, data):
        self.data = data
        v, vt, faces, group = [], [], [], None
        self.groups = {}
        for line in open(os.path.join(data, "3dobjs", "base.obj")):
            p = line.split()
            if not p:
                continue
            if p[0] == "v":
                v.append([float(x) for x in p[1:4]])
            elif p[0] == "vt":
                vt.append([float(x) for x in p[1:3]])
            elif p[0] == "g":
                group = p[1]
            elif p[0] == "f":
                c = [tuple(int(x) - 1 for x in q.split("/")[:2]) for q in p[1:]]
                self.groups.setdefault(group, []).append(len(faces))
                faces.append(c)
        self.v = np.array(v)
        self.vt = np.array(vt)
        self.faces = faces

    def group_faces(self, name):
        return [self.faces[i] for i in self.groups[name]]

    def joint(self, verts, name):
        """the middle of a joint cube (the helpers that mark where joints are)"""
        ids = sorted({c[0] for f in self.group_faces(name) for c in f})
        return verts[ids].mean(axis=0)


@functools.lru_cache(maxsize=None)
def target(path):
    ids, d = [], []
    with gzip.open(path, "rt") as f:
        for line in f:
            if line[0] == "#":
                continue
            p = line.split()
            if len(p) == 4:
                ids.append(int(p[0]))
                d.append([float(p[1]), float(p[2]), float(p[3])])
    return np.array(ids, int), np.array(d, float).reshape(-1, 3)


def _parts(v, names):
    """a slider between named stops: which two it lies between, and how much of each"""
    x = min(max(v, 0), 1) * (len(names) - 1)
    i = min(int(x), len(names) - 2)
    f = x - i
    return [(names[i], 1 - f), (names[i + 1], f)]


def _age(a):
    if a < 0.1875:
        f = a / 0.1875
        return [("baby", 1 - f), ("child", f)]
    if a < 0.5:
        f = (a - 0.1875) / 0.3125
        return [("child", 1 - f), ("young", f)]
    f = (a - 0.5) / 0.5
    return [("young", 1 - f), ("old", f)]


def human(base, gender, age=0.5, muscle=0.5, weight=0.5, height=0.5, proportions=0.5,
          race=(1, 0, 0), cup=0.5, firm=0.5, extra=()):
    """The body for MakeHuman's sliders. race: how much caucasian, asian, african. extra: [(target, amount)]."""
    m = os.path.join(base.data, "targets", "macrodetails")
    v = base.v.copy()

    def add(path, w):
        if abs(w) > 1e-6:
            if not os.path.exists(path):
                return False
            i, d = target(path)
            v[i] += d * w
        return True

    G = [("female", 1 - gender), ("male", gender)]
    A = _age(age)
    M = _parts(muscle, ["minmuscle", "averagemuscle", "maxmuscle"])
    W = _parts(weight, ["minweight", "averageweight", "maxweight"])
    for g, wg in G:
        for a, wa in A:
            for r, wr in zip(["caucasian", "asian", "african"], race):
                add(f"{m}/{r}-{g}-{a}.target.gz", wg * wa * wr)
            for mu, wm in M:
                for we, ww in W:
                    w = wg * wa * wm * ww
                    add(f"{m}/universal-{g}-{a}-{mu}-{we}.target.gz", w)
                    if height != 0.5:
                        h = "maxheight" if height > 0.5 else "minheight"
                        add(f"{m}/height/{g}-{a}-{mu}-{we}-{h}.target.gz", w * abs(height - 0.5) * 2)
                    if proportions != 0.5:
                        p = "idealproportions" if proportions > 0.5 else "uncommonproportions"
                        add(f"{m}/proportions/{g}-{a}-{mu}-{we}-{p}.target.gz", w * abs(proportions - 0.5) * 2)
                    if g == "female":
                        for c, wc in _parts(cup, ["mincup", "averagecup", "maxcup"]):
                            for f, wf in _parts(firm, ["minfirmness", "averagefirmness", "maxfirmness"]):
                                add(f"{base.data}/targets/breast/{g}-{a}-{mu}-{we}-{c}-{f}.target.gz", w * wc * wf)
    for name, w in extra:
        if not add(os.path.join(base.data, "targets", name + ".target.gz"), w):
            raise FileNotFoundError(name)
    return v


def rig_weights(base, name="game_engine"):
    """bone name -> (point ids, weights), as MakeHuman skins its own body"""
    j = json.load(open(os.path.join(base.data, "rigs", "standard", f"weights.{name}.json")))
    out = {}
    for b, l in j["weights"].items():
        a = np.array(l, float).reshape(-1, 2)
        out[b] = (a[:, 0].astype(int), a[:, 1])
    return out


def _kind(text):
    """CC0 or CC BY, however it's spelled; None: anything else (share-alike, non-commercial, AGPL ...)"""
    t = re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()
    if re.search(r"\b(cc ?0|creative commons zero|public domain)\b", t):
        return "CC0"
    return "CC BY" if re.fullmatch(r"(cc|creative commons) (by|attribution)( \d( \d)?)?( international| unported)?", t) else None


def licence(path):
    """What a piece of a MakeHuman pack may be used under: (CC0 or CC BY, who made it, where it's from). It is said in
    the pack's list, and often again in the piece's own files, and they don't always agree: a piece is only used if every
    one of them allows it, and under the strictest"""
    name, pack = os.path.basename(os.path.dirname(path)), os.path.dirname(os.path.dirname(os.path.dirname(path)))
    entry = {}
    for f in glob.glob(os.path.join(pack, "packs", "*.json")):
        entry = json.load(open(f)).get(name) or entry
    said = {"the pack's list": entry.get("license", "nothing")}
    for f in glob.glob(os.path.join(os.path.dirname(path), "*")):
        if f.endswith((".mhclo", ".mhmat", ".obj", ".txt")):
            head = open(f, encoding="utf-8", errors="replace").read(6000)
            for i, m in enumerate(re.findall(r"(?im)^[#/\s]*licen[cs]e\s*[:=]?\s+(.+)$", head)):
                said[f"{os.path.basename(f)} {i}"] = m.strip()
    kinds = {k: _kind(v) for k, v in said.items()}
    if not all(kinds.values()):
        raise PermissionError(f"{name} can't be used: {', '.join(f'{k} says {said[k]!r}' for k in kinds if not kinds[k])}")
    return "CC BY" if "CC BY" in kinds.values() else "CC0", entry.get("author", "?"), entry.get("source", "")


def model_licence(glb):
    """the same of a Sketchfab model, from what's written in its file: CC0 or CC BY, or the build stops"""
    with open(glb, "rb") as f:
        n = struct.unpack("<4sIIII", f.read(20))[3]
        said = json.loads(f.read(n)).get("asset", {}).get("extras", {}).get("license", "nothing")
    kind = _kind(said.split("(")[0])
    if not kind:
        raise PermissionError(f"{glb} can't be used: it says {said!r}")
    return kind


class Clothes:
    """One piece of clothing (or hair, eyes ...): a mesh whose every point is tied to three points of the base."""

    def __init__(self, path):
        self.path = path
        self.dir = os.path.dirname(path)
        self.licence, self.author, self.source = licence(path)
        self.scale = {}
        self.delete = []
        self.meta = {}
        self.material = None
        rows, mode = [], None
        for line in open(path, encoding="utf-8", errors="replace"):
            s = line.strip()
            if s.startswith("#"):
                m = re.match(r"#\s*(author|license|homepage|description|name)\s*:?\s*(.*)", s, re.I)
                if m:
                    self.meta.setdefault(m[1].lower(), m[2])
                continue
            p = s.split()
            if not p:
                continue
            if p[0] in ("x_scale", "y_scale", "z_scale"):
                self.scale["xyz".index(p[0][0])] = (int(p[1]), int(p[2]), float(p[3]))
            elif p[0] == "obj_file":
                self.obj = os.path.join(self.dir, " ".join(p[1:]))
            elif p[0] == "material":
                self.material = os.path.join(self.dir, " ".join(p[1:]))
            elif p[0] == "name":
                self.meta["name"] = " ".join(p[1:])
            elif p[0] == "verts":
                mode = "verts"
            elif p[0] == "delete_verts":
                mode = "delete"
            elif p[0] == "weights" or p[0] == "vertexboneweights_file":
                mode = None
            elif mode == "verts" and re.match(r"^-?\d", p[0]):
                rows.append([float(x) for x in p])
            elif mode == "delete":
                k = 0
                while k < len(p):
                    a = int(p[k])
                    if k + 2 < len(p) and p[k + 1] == "-":
                        self.delete += range(a, int(p[k + 2]) + 1)
                        k += 3
                    else:
                        self.delete.append(a)
                        k += 1
        n = len(rows)
        self.ref = np.zeros((n, 3), int)
        self.w = np.zeros((n, 3))
        self.off = np.zeros((n, 3))
        for i, r in enumerate(rows):
            if len(r) == 1:
                self.ref[i] = int(r[0])
                self.w[i] = [1, 0, 0]
            else:
                self.ref[i] = [int(x) for x in r[:3]]
                self.w[i] = r[3:6]
                self.off[i] = r[6:9] if len(r) >= 9 else 0
        v, vt, f = [], [], []
        for line in open(self.obj, encoding="utf-8", errors="replace"):
            p = line.split()
            if not p:
                continue
            if p[0] == "v":
                v.append([float(x) for x in p[1:4]])
            elif p[0] == "vt":
                vt.append([float(x) for x in p[1:3]])
            elif p[0] == "f":
                f.append([(int(q.split("/")[0]) - 1, int(q.split("/")[1]) - 1 if "/" in q and q.split("/")[1] else 0) for q in p[1:]])
        self.vt = np.array(vt).reshape(-1, 2)
        self.faces = f
        assert len(v) == n, (path, len(v), n)

    def fit(self, body):
        """where its points are on this body"""
        s = np.ones(3)
        for k, (a, b, d) in self.scale.items():
            s[k] = abs(body[a, k] - body[b, k]) / d
        return (body[self.ref] * self.w[:, :, None]).sum(axis=1) + self.off * s

    def mat(self):
        out = {}
        if self.material and os.path.exists(self.material):
            for line in open(self.material, encoding="utf-8", errors="replace"):
                p = line.split()
                if len(p) >= 2 and re.match(r"^[a-zA-Z]+(Texture|Color)$", p[0]):
                    out[p[0]] = os.path.join(os.path.dirname(self.material), " ".join(p[1:])) if p[0].endswith("Texture") else [float(x) for x in p[1:4]]
        return out

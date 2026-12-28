"""Reads a finished people.bin back (what pack.py wrote, as kit.ts does): each piece's points as they rest, which way
they face, where they are in their picture, and the nearest level's triangles. For tools that work on the pictures alone."""
import json
import struct
import numpy as np
import meshoptimizer as mo


class Kit:
    def __init__(self, path):
        raw = open(path, "rb").read()
        assert raw[:4] == b"N9PP", "not a people file"
        size = struct.unpack("<I", raw[8:12])[0]
        self.header = json.loads(raw[12:12 + size])
        self.data = raw[12 + size:]
        self.parts = {p["name"]: p for p in self.header["parts"]}

    def piece(self, name):
        """dict(pos, nrm, uv, shade, tris, own, weave)"""
        h = self.parts[name]
        if h.get("like"):
            of = dict(self.piece(h["like"]))
            ku, kv, u, v = h["at"]
            of.update(uv=of["uv"] * [ku, kv] + [u, v], weave=h.get("weave", of["weave"]))
            return of
        n = h["n"]

        def points(span, stride, kind):
            one = np.dtype((np.void, stride))
            return np.frombuffer(mo.decode_vertex_buffer(n, stride, self.data[span[0]: span[0] + span[1]], one).tobytes(), kind).reshape(n, -1)
        pos = np.array(h["lo"]) + points(h["pos"], 8, np.uint16)[:, :3] * h["step"]
        uv = points(h["uv"], 4, np.uint16) / np.array(h["grid"], float)
        o = points(h["nrm"], 4, np.uint8).astype(float)
        x, y = (o[:, 0] - 128) / 127, (o[:, 1] - 128) / 127
        z = 1 - np.abs(x) - np.abs(y)
        under = z < 0
        x, y = np.where(under, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x), np.where(under, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
        nrm = np.stack([x, y, z], 1)
        nrm /= np.maximum(1e-9, np.linalg.norm(nrm, axis=1, keepdims=True))
        at, size, count = h["lods"][0]
        tris = np.asarray(mo.decode_index_buffer(count, 4, self.data[at: at + size]), np.uint32).reshape(-1, 3).astype(int)
        shade = points(h["shade"], 4, np.uint8) / 63 if h.get("shade") else np.ones((n, 4))
        return dict(pos=pos, nrm=nrm, uv=uv, slot=o[:, 2].astype(int), shade=shade, tris=tris, own=h.get("own", 0), weave=h.get("weave", 0) / 50)

"""The same car for 45 m and more away, and for 80 m and more: fewer corners, no small parts."""

from where import HERE

exec(open(HERE + "kit.py").read())
import pickle, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
import cutout as B, parts as PT
from shapely.geometry import LineString

C, S, L = F.C, F.S, F.LONG
KIND = dict(
    archF="archF",
    archB="archB",
    pane="window",
    shieldGlass="window",
    backGlass="window",
    dlo="gloss",
    shield="gloss",
    glass="gloss",
    roof="gloss",
    clad="clad",
    rail="trim",
    well="well",
)
for c in PT.CUTS.values():
    if c["far"]:
        KIND[c["name"] + ("Edge" if c["how"] == "tail" else "")] = c["far"]
GLASS = dict(pane="dlo", shieldGlass="shield", backGlass="glass")


def cutout(names, kind):
    d = np.load(D + "skin.npz")
    v0, f0 = d["v"], d["f"]
    f0, _ = B.simplify(v0, f0, np.full(len(f0), "x"), 30000, 0.01, 0.002, "p" + names[-1])
    s = K.Skin(v0, f0)
    for nm, view, p, only in PT.regions():
        if nm in names or nm == "paint":
            of = only if isinstance(only, tuple) else (only,)
            s.cut(nm, view, p, tuple({"paint", *of, *([GLASS[nm]] if nm in GLASS else [])}) if nm != "well" else ("rail", "paint"))
    s.weld()
    l = np.array([kind.get(x, x) for x in s.lab.astype(str)])
    l[(l == "paint") & (s.v[s.f][:, :, 1].max(1) < F.SILL + 0.12) & (s.n[s.f][:, :, 1].mean(1) < -0.8)] = "dark"
    return s.v, s.f, s.n, l


def corners(far):
    G = {}
    [G.setdefault(n_, (w_, p_)) for n_, w_, p_, _ in PT.regions()]
    out = []
    for nm, tol in (("dlo", 0.03 if far else 0.012), ("shield", 0.05 if far else 0.025), ("glass", 0.05 if far else 0.025)):
        vw, p = G[nm]
        for g in getattr(p, "geoms", [p]):
            q = np.array(g.simplify(tol).exterior.coords)[:-1]
            out.append(K.find(vw, q[q[:, 0] > -0.001] if vw != "side" else q))
    if far:
        for nm, c in PT.CUTS.items():
            if c["spare"] and c["how"] == "hole":
                q = np.array(G[nm][1].simplify(0.03).exterior.coords)[:-1]
                out.append(K.find("wrap", np.clip(q, [0, 0], [L, 9])))
    if F.TRUCK:
        x0, x1, z1 = S["well"]
        out.append(K.find("top", np.array([(0.0, x0), (z1, x0), (z1, x1), (0.0, x1)])))
    for c in (F.AX, -F.AX):
        t = np.linspace(0, pi, 6 if far else 9)
        out.append(
            K.find(
                "side",
                np.array(
                    [(c + F.ARCH, F.SILL + 0.07)] + [(c + F.ARCH * np.cos(x), F.R + F.ARCH * np.sin(x)) for x in t] + [(c - F.ARCH, F.SILL + 0.07)]
                ),
            )
        )
    return np.concatenate(out)


def strip(view, pts, m, wide, k, up=0.004):
    pts = [(min(max(a, 0.001), L - 0.001), b) if view == "wrap" else (max(a, 0.001), b) for a, b in pts]
    p, q = line(view, pts, k)
    s = unit(np.cross(unit(np.gradient(p, axis=0)), q))
    p = p + q * up
    sheet(m, np.stack([p - s * wide / 2, p + s * wide / 2], 1), np.repeat(q[:, None], 2, 1))


def ribbon(poly, m, k, up=0.008, view="wrap"):
    """A lamp's outline as a band of k pieces, laid on the skin, the long way of the lamp."""
    x0, y0, x1, y1 = poly.bounds
    tall = (y1 - y0) > (x1 - x0) * 1.1
    end = L if view == "wrap" else 9
    a, b = (y0, y1) if tall else (max(x0, 0.0), min(x1, end))
    rows = []
    for u in np.linspace(a + 0.02 * (b - a), b - 0.02 * (b - a), k + 1):
        l = LineString([(x0 - 1, u), (x1 + 1, u)] if tall else [(u, y0 - 1), (u, y1 + 1)]).intersection(poly)
        if l.is_empty:
            continue
        g = l.bounds
        rows.append([(g[0], u), (g[2], u)] if tall else [(u, g[1]), (u, g[3])])
    r = np.array(rows)
    r[..., 0] = np.clip(r[..., 0], 0, end)
    p, q = on(view, r.reshape(-1, 2))
    p[(r.reshape(-1, 2)[:, 0] < 1e-6) | (r.reshape(-1, 2)[:, 0] > end - 1e-6), 2] = 0
    sheet(m, (p + q * up).reshape(-1, 2, 3), q.reshape(-1, 2, 3))


def look(name, skin, err, k):
    global v, f, n, lab, OUT
    far = name == "spare"
    big = [
        c["name"] + ("Edge" if c["how"] == "tail" else "")
        for c in PT.CUTS.values()
        if c["far"] and (not far or (c["spare"] and c["how"] not in ("head", "tail")))
    ]
    more = [x for x in ("roof", "clad", "rail", "well") if x in {r[0] for r in PT.regions()}]
    names = ["archF", "archB", "dlo", "pane", "shield", "shieldGlass", "glass", "backGlass", *big, *more]
    if far:
        names = [x for x in names if x not in GLASS]
    v, f, n0, l = cutout(names, dict(KIND, dlo="window", shield="window", glass="window") if far else KIND)
    B.SOFT.clear()
    B.SOFT.update(gloss=0.3, window=0.2, dark=0.1, clad=0.1, matte=0.1, trim=0.1, well=0.02, archF=0.02, archB=0.02, tail=0.3, head=0.3)
    best = 9
    for more, hold in (
        [(m, h) for h in (0.02, 0.03, 0.012) for m in (0, -8, 8, -16, 16, -24)] if far else [(0, 0.05)]
    ):  # so few triangles can fold over: take the count at which least do
        g_, lab_ = B.simplify(v, f, l, S.get(name, skin) + more, hold, err, name, corners(far))
        c = np.cross(v[g_[:, 1]] - v[g_[:, 0]], v[g_[:, 2]] - v[g_[:, 0]])
        folded = np.linalg.norm(c[(c * n0[g_].sum(1)).sum(1) < 0], axis=1).sum() / 2
        if folded < best - 0.002:
            best, g, lab = folded, g_, lab_
    us = np.unique(g)
    r = np.full(len(v), -1)
    r[us] = np.arange(len(us))
    n = n0[us]
    v = v[us]
    f = r[g]
    OUT = {}
    known = dict(paint="paint", low="low", gloss="roof", window="window", dark="gloss", head="lamp", tail="redlens")
    for l_ in np.unique(lab):
        if l_ not in ("archF", "archB", "well"):
            region(known.get(l_, l_), l_)
    IN = S.get("inner", F.HALF - 0.36)
    for a in ("archF", "archB"):
        walls([a], "matte", 0, 0.004, 2, "matte", IN)
        c = F.AX * (1 if a[-1] == "F" else -1)
        t = np.linspace(0, pi, 6)
        q = np.array([(c + F.ARCH, F.SILL)] + [(c + F.ARCH * np.cos(x), F.R + F.ARCH * np.sin(x)) for x in t] + [(c - F.ARCH, F.SILL)])
        p = np.c_[q, np.full(len(q), IN)]
        put("matte", [[(c, F.SILL, IN), p[i], p[i + 1]] for i in range(len(p) - 1)], [[(0, 0, 1)] * 3] * (len(p) - 1))
    if F.TRUCK:  # the bed: a box
        x0, x1, z1 = S["well"]
        lo, hi = S.get("floor", 0.90), float(F.deck(np.array([(x0 + x1) / 2]))[0]) + 0.03
        for q, m in (
            ([(x0, lo, 0), (x1, lo, 0), (x1, lo, z1), (x0, lo, z1)], (0, 1, 0)),
            ([(x0, lo, z1), (x1, lo, z1), (x1, hi, z1), (x0, hi, z1)], (0, 0, -1)),
            ([(x0, lo, 0), (x0, lo, z1), (x0, hi, z1), (x0, hi, 0)], (1, 0, 0)),
            ([(x1, lo, 0), (x1, lo, z1), (x1, hi, z1), (x1, hi, 0)], (-1, 0, 0)),
        ):
            q = np.array(q, float).reshape(4, 3)
            sheet("bed", q[[0, 1, 3, 2]].reshape(2, 2, 3), np.tile(np.array(m, float), (2, 2, 1)))
    for c in PT.CUTS.values():
        if far and c["how"] in ("head", "tail"):
            ribbon(PT.shape_of(c), dict(head="lamp", tail="redlens")[c["how"]], c.get("bands", 4), up=0.024, view=c["view"])
        if not far and c["how"] == "clear" and c["mat"] != "gloss":
            ribbon(PT.shape_of(c), c["mat"], 2, 0.004, c["view"])
    for l_ in C.lights(F):
        if l_["far"] and (not far or (l_["view"] == "wrap" and l_["far"] != "near")):
            wide = l_["wide"] if np.isscalar(l_["wide"]) else float(np.mean(l_["wide"]))
            strip(l_["view"], l_["pts"], l_["mat"], wide * (1.8 if far else 1.35), 3 if far else 4, 0.032 if far else 0.010)
    if hasattr(C, "afar"):
        C.afar(SimpleNamespace(**globals()), far)
    if not far:
        c = np.array(S.get("mirror") or [F.foot - 0.40, F.BELT + 0.04, F.HALF + 0.035])
        blob("gloss" if S.get("blackmirror") else "paint", c, S.get("mirrorsize", (0.058, 0.066, 0.110)), (0.62, 0.62), 2, 6)
    HALF = OUT
    OUT = {}
    R = F.R
    Y = dict(dict(r=R - 0.086, w=0.115, spokes=5, twin=0.2, face="rim"), **C.WHEEL)
    r, w, face = Y["r"], Y["w"], Y["face"]
    turned("tyre", [(R, -w + 0.02), (R, w - 0.02), (r, w)] if not far else [(R, -w), (R, w)], k=k)
    turned("rimdark", [(r, w), (0, w - 0.03)] if not far else [(R, w), (0, w)], k=k)
    m = Y["spokes"]
    if "fork" in Y:
        Y["twin"] = Y["spread"] * 0.7
    for i in range(m * 2 if not far and Y["twin"] else m):
        b = 2 * pi * i / m + pi / 2 if far or not Y["twin"] else 2 * pi * (i // 2) / m + pi / 2 + (Y["twin"] + 0.04) * (-1 if i % 2 else 1)
        e = np.array([np.cos(b), np.sin(b)])
        s = np.array([-e[1], e[0]])
        h = 0.5 * (Y.get("wide", (0.028, 0.028))[1] + 0.008) if not far else 0.030
        z0, z1 = (w - 0.020, w + 0.002) if not far else (w + 0.004, w + 0.004)
        q = [np.r_[e * 0.04 - s * h, z0], np.r_[e * r - s * h, z1], np.r_[e * r + s * h, z1], np.r_[e * 0.04 + s * h, z0]]
        put(face, [[q[0], q[1], q[2]], [q[0], q[2], q[3]]], [[(0, 0, 1)] * 3] * 2)
    if not far:
        turned(face, [(r + 0.004, w + 0.002), (r - 0.012, w + 0.002)], k=k)
    WHEEL = OUT
    G = dict(globals())
    HALF["cover"] = [(np.zeros((1, 3, 3)), np.ones((1, 3, 3)))]
    G.update(R=F.R, HALF=HALF, WHEEL=WHEEL, SINGLE={}, STILL={})
    exec(open(HERE + "sky.py").read(), G)
    G["HALF"].pop("cover")
    G["HALF"] = {m: (a, b, c if m != "paint" else 0.55 + 0.45 * c) for m, (a, b, c) in G["HALF"].items()}
    return dict(half=G["HALF"], wheel=G["WHEEL"])


from types import SimpleNamespace

pickle.dump([("plain", look("plain", 740, 0.06, 12)), ("spare", look("spare", 320, 0.2, 8))], open(D + "far.pkl", "wb"))
print(round(time.time() - T0, 1), "s")

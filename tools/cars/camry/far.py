"""The same car for 45 m and more away, and for 80 m and more: fewer corners, no small parts."""

from where import HERE

exec(open(HERE + "kit.py").read())
import trimesh, pickle
from trimesh.ray.ray_pyembree import RayMeshIntersector
import cutout as B

L = F.LONG
W = lambda z, y, fr=True: (float(F.s_of_z(z, fr)), y)
X = lambda x, y: (float(K.s_of_x(x, y)), y)
bz = lambda z, y: W(z, y, False)
import parts as PT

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
    head="head",
    tailEdge="tail",
    upper="dark",
    frame="dark",
    intake="dark",
    chin="dark",
    outlet="dark",
)


def cutout(names, kind):
    d = np.load(D + "skin.npz")
    v0, f0 = d["v"], d["f"]
    f0, _ = B.simplify(v0, f0, np.full(len(f0), "x"), 30000, 0.01, 0.002, "p" + names[-1])
    s = K.Skin(v0, f0)
    for nm, view, p, only in PT.regions():
        if nm in names or nm == "paint":
            s.cut(
                nm,
                view,
                p,
                (
                    only
                    if nm == "paint"
                    else (
                        "paint"
                        if nm not in ("pane", "shieldGlass", "backGlass")
                        else ("paint", dict(pane="dlo", shieldGlass="shield", backGlass="glass")[nm])
                    )
                ),
            )
    s.weld()
    l = np.array([kind.get(x, x) for x in s.lab.astype(str)])
    l[(l == "paint") & (s.v[s.f][:, :, 1].max(1) < 0.30) & (s.n[s.f][:, :, 1].mean(1) < -0.8)] = "dark"
    return s.v, s.f, s.n, l


def corners(far):
    G = {}
    [G.setdefault(n_, (w_, p_)) for n_, w_, p_, _ in PT.regions()]
    out = []
    for nm, tol in (("dlo", 0.03 if far else 0.012), ("shield", 0.05 if far else 0.025), ("glass", 0.05 if far else 0.025)):
        vw, p = G[nm]
        q = np.array(p.simplify(tol).exterior.coords)[:-1]
        q = q[q[:, 0] > -0.001] if vw != "side" else q
        out.append(K.find(vw, q))
    if far:
        q = np.array(G["frame"][1].simplify(0.03).exterior.coords)[:-1]
        out.append(K.find("wrap", np.clip(q, [0, 0], [9, 9])))
    for c in (F.AX, -F.AX):
        t = np.linspace(0, pi, 6 if far else 9)
        out.append(
            K.find("side", np.array([(c + 0.374, 0.24)] + [(c + 0.374 * np.cos(x), F.R + 0.374 * np.sin(x)) for x in t] + [(c - 0.374, 0.24)]))
        )
    return np.concatenate(out)


def look(name, skin, err, k):
    global v, f, n, lab, OUT
    if name == "plain":
        v, f, n0, l = cutout(
            [
                "archF",
                "archB",
                "dlo",
                "pane",
                "shield",
                "shieldGlass",
                "glass",
                "backGlass",
                "head",
                "tailEdge",
                "upper",
                "frame",
                "intake",
                "chin",
                "outlet",
                "valance",
                "roof",
            ],
            dict(KIND, valance="low"),
        )
    else:
        v, f, n0, l = cutout(["archF", "archB", "dlo", "shield", "glass", "frame", "roof"], dict(KIND, dlo="window", shield="window", glass="window"))
    B.SOFT.clear()
    B.SOFT.update(gloss=0.3, window=0.2, dark=0.1, archF=0.02, archB=0.02, tail=0.3, head=0.3)
    g, lab = B.simplify(v, f, l, skin, 0.05 if name == "plain" else 0.02, err, name, corners(name == "spare"))
    us = np.unique(g)
    r = np.full(len(v), -1)
    r[us] = np.arange(len(us))
    n = n0[us]
    v = v[us]
    f = r[g]
    OUT = {}
    for m, ls in dict(paint="paint", low="low", roof="gloss", window="window", gloss_="dark", lamp="head", redlens="tail").items():
        region(m.strip("_"), ls)
    for a in ("archF", "archB"):
        walls([a], "matte", 0, 0.004, 2, "matte", 0.60)
        c = F.AX * (1 if a[-1] == "F" else -1)
        t = np.linspace(0, pi, 6)
        q = np.array([(c + 0.374, 0.17)] + [(c + 0.374 * np.cos(x), F.R + 0.374 * np.sin(x)) for x in t] + [(c - 0.374, 0.17)])
        p = np.c_[q, np.full(len(q), 0.60)]
        put("matte", [[(c, 0.17, 0.60), p[i], p[i + 1]] for i in range(len(p) - 1)], [[(0, 0, 1)] * 3] * (len(p) - 1))
    far = name == "spare"

    def strip(view, pts, m, wide, k, up=0.004):
        p, q = line(view, pts, k)
        s = unit(np.cross(unit(np.gradient(p, axis=0)), q))
        p = p + q * up
        sheet(m, np.stack([p - s * wide / 2, p + s * wide / 2], 1), np.repeat(q[:, None], 2, 1))

    if far:
        strip("wrap", [W(0.46, 0.632), W(0.66, 0.715), X(2.02, 0.762), X(1.80, 0.795)], "lamp", 0.085, 5, 0.008)
        strip("wrap", [W(0.50, 0.675), W(0.70, 0.735), X(2.02, 0.775)], "lampwhite", 0.035, 3, 0.014)
        strip("wrap", [(1.05, 0.748), (1.24, 0.785)], "turn", 0.026, 2, 0.012)
        strip("wrap", [bz(0.345, 0.866), bz(0.62, 0.866), bz(0.78, 0.866), X(-2.05, 0.888), X(-1.86, 0.905)], "redlens", 0.105, 6, 0.010)
        strip("wrap", [bz(0.45, 0.868), bz(0.72, 0.868), X(-2.08, 0.874)], "signal", 0.022, 4, 0.015)
    else:
        strip("wrap", [W(0.55, 0.750), W(0.66, 0.768), X(1.95, 0.797)], "lampwhite", 0.013, 4)
        strip("wrap", [W(0.47, 0.640), W(0.545, 0.665), W(0.61, 0.735)], "lampwhite", 0.018, 3)
        strip("wrap", [W(0.62, 0.712), W(0.74, 0.728)], "bulb", 0.050, 2, 0.008)
        strip("wrap", [(1.03, 0.742), (1.24, 0.785)], "turn", 0.026, 3, 0.006)
        strip("wrap", [bz(0.42, 0.862), bz(0.70, 0.862), X(-2.09, 0.866)], "smoke", 0.046, 5)
        strip("wrap", [bz(0.445, 0.872), bz(0.70, 0.874), X(-2.09, 0.874)], "signal", 0.018, 5, 0.008)
        strip("back", [(0.001, 1.285), (0.13, 1.285)], "redlight", 0.016, 2)
        strip("wrap", [(L - 0.001, 0.777), bz(0.172, 0.777)], "plate", 0.155, 2, 0.028)
        strip("wrap", X([(-2.235, 0.782), (-2.128, 0.586)]) if 0 else [X(-2.235, 0.782), X(-2.128, 0.586)], "gloss", 0.030, 3, 0.012)
        for y in (0.33, 0.42):
            strip("wrap", [(0.001, y), W(0.40, y)], "net", 0.010, 3)
        strip("wrap", [(0.001, 0.238), W(0.45, 0.238), W(0.80, 0.238)], "silver", 0.030, 5, 0.012)
        strip("wrap", [W(0.62, 0.547), W(0.80, 0.500), W(0.846, 0.32), W(0.862, 0.225)], "silver", 0.022, 5, 0.008)
        for z in (0.612, 0.702):
            p, q = on("wrap", [W(z, 0.262, False)])
            a = np.linspace(0, 2 * pi, 6, endpoint=False)[::-1]
            e = np.stack([0 * a + p[0, 0] - 0.008, 0.256 + 0.036 * np.sin(a), z + 0.036 * np.cos(a)], 1)
            put("tip", [[e[0], e[j + 1], e[j]] for j in range(1, 5)], [[(-1.0, 0, 0)] * 3] * 4)
        t = lambda x: float(F.roof(np.array([x]))[0])
        a = np.array([[-1.015, t(-1.015), 0], [-1.195, t(-1.195), 0.012], [-1.180, t(-1.195) + 0.056, 0], [-1.195, t(-1.195), 0]])
        g = [[a[0], a[1], a[2]], [a[1], a[3], a[2]]]
        g = np.array(g)
        w_ = np.array([[0, 0.3, 0.95], [-1.0, 0, 0]])
        bad = (np.cross(g[:, 1] - g[:, 0], g[:, 2] - g[:, 0]) * w_).sum(1) < 0
        g[bad] = g[bad][:, ::-1]
        put("matte", g, np.repeat(w_[:, None], 3, 1))
        c = np.array([0.675, 1.005, 0.955])
        blob("gloss", c, (0.058, 0.066, 0.110), (0.62, 0.62), 2, 6)
    HALF = OUT
    OUT = {}
    R = F.R
    r = 0.249
    w = 0.115
    turned("tyre", [(R, -w + 0.02), (R, w - 0.02), (r, w)] if not far else [(R, -w), (R, w)], k=k)
    turned("rimdark", [(r, w), (0, w - 0.03)] if not far else [(R, w), (0, w)], k=k)
    for i in range(10 if not far else 5):
        b = 2 * pi * i / (5 if far else 10) + pi / 2
        e = np.array([np.cos(b), np.sin(b)])
        s = np.array([-e[1], e[0]])
        h = 0.016 if not far else 0.030
        z0, z1 = (w - 0.020, w + 0.002) if not far else (w + 0.004, w + 0.004)
        q = [np.r_[e * 0.04 - s * h, z0], np.r_[e * r - s * h, z1], np.r_[e * r + s * h, z1], np.r_[e * 0.04 + s * h, z0]]
        put("rim", [[q[0], q[1], q[2]], [q[0], q[2], q[3]]], [[(0, 0, 1)] * 3] * 2)
    if not far:
        turned("rim", [(r + 0.004, w + 0.002), (r - 0.012, w + 0.002)], k=k)
    WHEEL = OUT
    SINGLE = {}
    STILL = {}
    G = dict(globals())
    G.update(R=F.R, HALF=HALF, WHEEL=WHEEL, SINGLE=SINGLE, STILL=STILL)
    HALF["cover"] = [(np.zeros((1, 3, 3)), np.ones((1, 3, 3)))]
    exec(open(HERE + "sky.py").read(), G)
    G["HALF"].pop("cover")
    G["HALF"] = {m: (a, b, c if m != "paint" else 0.55 + 0.45 * c) for m, (a, b, c) in G["HALF"].items()}
    return dict(half=G["HALF"], wheel=G["WHEEL"])


pickle.dump([("plain", look("plain", 760, 0.06, 12)), ("spare", look("spare", 350, 0.2, 8))], open(D + "far.pkl", "wb"))
print(round(time.time() - T0, 1), "s")

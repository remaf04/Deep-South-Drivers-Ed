"""The parts on and in the skin of a car, a wheel, and the dark in the corners, for up close."""

import sys
from types import SimpleNamespace
from where import HERE

exec(open(HERE + "kit.py").read())
import pickle, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

C, S, O, L = F.C, F.S, F.O, F.LONG


def flat(mat, name, down=0):
    region(mat, name, down)


flat("paint", ["paint", "cup"])
flat("matte", ["belly", "gap"])
flat("clad", ["clad"])
flat("roof", ["roof", "shield", "glass", "dlo"])
flat("window", ["pane", "shieldGlass", "backGlass"])
IN = S.get("inner", F.HALF - 0.36)  # to the inner side of a wheel house
for a in ("archF", "archB"):
    walls([a], "clad" if S.get("clad") else "paint", 0, 0.007, 2, "matte", IN)
    c = F.AX * (1 if a[-1] == "F" else -1)
    t = np.linspace(0, pi, 9)
    low = F.SILL
    q = np.array([(c + F.ARCH, low)] + [(c + F.ARCH * np.cos(x), F.R + F.ARCH * np.sin(x)) for x in t] + [(c - F.ARCH, low)])
    p = np.c_[q, np.full(len(q), IN)]
    put("matte", [[(c, low, IN), p[i], p[i + 1]] for i in range(len(p) - 1)], [[(0, 0, 1)] * 3] * (len(p) - 1))


def treat(c):
    """What comes of a place that was cut out of the skin, see words.py."""
    global v
    nm, keep = c["name"], v
    v = v - n * c["base"]
    if c["how"] == "hole":
        inner = [x["name"] for x in P.CUTS.values() if x["of"] == nm]
        walls([nm, *inner], c["edge"], c["deep"], c["roll"], 2, c["wall"], skip=("belly",))
        region(c["floor"], nm, c["deep"])
    elif c["how"] == "patch":
        if c["up"]:
            region(c["mat"], nm, -c["up"])
            edge_up(nm, c["mat"], c["up"])
        else:
            region(c["mat"], nm)
    elif c["how"] == "head":
        region("lamp", nm, c["deep"])
        walls([nm], c["edge"], c["deep"], 0.002, 2, "lampwall")
        region("cover", nm, 0.0015)
    elif c["how"] == "tail":
        region("gloss", nm + "Edge")
        region("redlens", nm)
    elif c["how"] == "clear":
        walls([nm], "redlens" if c["mat"] != "gloss" else "gloss", c["deep"], 0.0015, 2, "redwall")
        region(c["mat"], nm, c["deep"])
    v = keep


def edge_up(nm, mat, up):
    """The side of a piece that stands proud."""
    e = rims([nm])
    w = -inward(e)
    a, b = v[e[:, 0]], v[e[:, 1]]
    A, B = a + n[e[:, 0]] * up, b + n[e[:, 1]] * up
    p = np.concatenate([np.stack([a, b, B], 1), np.stack([a, B, A], 1)])
    q = np.concatenate([np.stack([w[e[:, 0]], w[e[:, 1]], w[e[:, 1]]], 1), np.stack([w[e[:, 0]], w[e[:, 1]], w[e[:, 0]]], 1)])
    bad = (np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]) * q.mean(1)).sum(1) < 0
    p[bad], q[bad] = p[bad][:, ::-1], q[bad][:, ::-1]
    put(mat, p, q)


for c in P.CUTS.values():
    treat(c)

SHAPES = {}
for nm, _, p, _ in P.regions():
    SHAPES.setdefault(nm, p)
shape = lambda p: SHAPES[p] if isinstance(p, str) else p


# ---------------------------------------------------------------- grilles
def comb(where, a, b, wide, deep, mat="net", lean=0.55, origin=(0, 0)):
    """A net of long six-sided cells, each bar a strip that leans up toward the light."""
    g = shape(where).buffer(0.003)
    x0, y0, x1, y1 = g.bounds
    pt = lambda i, j, k: (
        round(origin[0] + (i + (j % 2) * 0.5) * a + [0, 0.5, 0.5, 0][k] * a, 5),
        round(origin[1] + j * b * 0.75 + [-0.5, -0.25, 0.25, 0.5][k] * b, 5),
    )
    A, B = [], []
    for j in range(int((y0 - origin[1]) / b / 0.75) - 1, int((y1 - origin[1]) / b / 0.75) + 2):
        for i in range(int((x0 - origin[0]) / a) - 1, int((x1 - origin[0]) / a) + 2):
            p = [pt(i, j, k) for k in range(4)]
            for s in ((p[0], p[1]), (p[1], p[2]), (p[2], p[3])):
                l = shapely.LineString(s).intersection(g)
                for h in getattr(l, "geoms", [l]):
                    if h.geom_type == "LineString" and h.length > 0.004 and h.coords[0][0] > -1e-6 and h.coords[-1][0] > -1e-6:
                        A.append(h.coords[0])
                        B.append(h.coords[-1])
    slats(A, B, wide, deep, mat, lean)


def slats(A, B, wide, deep, mat, lean=0.55):
    P0, Q0 = on("wrap", np.array(A))
    P1, Q1 = on("wrap", np.array(B))
    t = unit(P1 - P0)
    q = unit(Q0 + Q1)
    s = unit(np.cross(t, q))
    s *= np.where((s[:, 1] > 0)[:, None], 1, -1)
    m = unit(q * (1 - lean) + np.array([0, lean, 0]) + s * 0.25)
    a0, b0 = P0 - Q0 * deep, P1 - Q1 * deep
    lo, hi = -s * wide / 2 + q * 0.004, s * wide / 2 - q * 0.004
    quad = np.stack([a0 + lo, b0 + lo, b0 + hi, a0 + hi], 1)
    T = np.concatenate([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
    M = np.repeat(np.concatenate([m, m])[:, None], 3, 1)
    bad = (np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]) * np.concatenate([q, q])).sum(1) < 0
    T[bad] = T[bad][:, ::-1]
    put(mat, T, M)


def path(pts, mat, wide, high, deep=0, k=10, taper=0, seg=2, view="wrap"):
    """A bar along a line; one that begins in the middle of the car goes on straight on the other side."""
    pts = [(max(a, 0.0), b) if view == "wrap" and a < L - 1e-3 else (min(a, L), b) if view == "wrap" else (a, b) for a, b in pts]
    p, q = line(view, P.curve(pts), k)
    first = view == "wrap" and (pts[0][0] < 1e-6 or pts[0][0] > L - 1e-6)
    wide = np.broadcast_to(wide, k).copy()
    if first:
        p[0, 2] = 0
        q[0] = unit(np.array([q[0, 0], q[0, 1], 0.0]))
        if taper:
            wide = wide * (0.3 + 0.7 * np.clip((1 - np.linspace(0, 1, k)) / 0.12, 0, 1) ** 0.5)
            taper = 0
    bar(mat, p - q * deep, q, wide, high, seg, taper)


def across(where, heights, mat, wide, high=0.008, deep=0.02, k=8, seg=2, ends=0.004, bow=0.0):
    """Bars from side to side of an opening at certain heights. bow: how much lower they are in the middle."""
    g = shape(where).buffer(-ends)
    x0, _, x1, _ = g.bounds
    for y in heights:
        xs = np.linspace(x0, x1, 41)
        cut_ = shapely.LineString([(x, y - bow * (1 - (max(x, 0) / x1) ** 2)) for x in xs]).intersection(g)
        for h in getattr(cut_, "geoms", [cut_]):
            if h.geom_type == "LineString" and h.length > 0.03:
                path(
                    list(h.coords)[:: max(1, len(h.coords) // 5)] + [h.coords[-1]],
                    mat,
                    wide,
                    high,
                    deep,
                    max(3, int(k * min(1, h.length / 0.5))),
                    0,
                    seg,
                )


def upright(where, places, mat, wide, high=0.006, deep=0.02, slant=0.0):
    """Bars from the bottom to the top of an opening."""
    g = shape(where).buffer(-0.003)
    _, y0, _, y1 = g.bounds
    for x in places:
        cut_ = shapely.LineString([(x, y0), (x + slant * (y1 - y0), y1)]).intersection(g)
        for h in getattr(cut_, "geoms", [cut_]):
            if h.geom_type == "LineString" and h.length > 0.015:
                path([h.coords[0], h.coords[-1]], mat, wide, high, deep, 3, 0, 2)


def frame_of(where, mat, wide, high, deep=0.0, inset=0.0, k=40, seg=2, only=None):
    """A rim round an opening, but not along the middle of the car."""
    g = shape(where).buffer(-inset)
    c = np.array(g.exterior.coords)
    lo = c[:, 0] < 1e-3
    hi = c[:, 0] > L - 1e-3
    mid = lo | hi
    if mid.any():
        i = np.flatnonzero(mid)[np.argmax(np.diff(np.r_[np.flatnonzero(mid), np.flatnonzero(mid)[0] + len(c)]))]
        c = np.roll(c[:-1], -(i % (len(c) - 1)), 0)
        inside = np.flatnonzero((c[:, 0] >= 1e-3) & (c[:, 0] <= L - 1e-3))
        a, b = inside[0], inside[-1]
        e = 0.0 if lo.any() else L
        c = np.r_[[[e, c[a, 1]]], c[a : b + 1], [[e, c[b, 1]]]]
    if only:
        c = np.array([q for q in c if only(*q)])
    p, q = line("wrap", c, k)
    if mid.any():
        for j in (0, -1):
            p[j, 2] = 0
            q[j] = unit(q[j] * [1, 1, 0])
        bar(mat, p - q * deep, q, wide, high, seg)
    else:
        A, N = ring(p - q * deep, q, wide, high, seg)
        sheet(mat, A, N)


def ring(p, q, wide, high, seg):
    p, q = p[:-1], q[:-1]
    t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0))
    s = unit(np.cross(t, q))
    a = np.linspace(0, pi, seg + 1)
    c, z = np.cos(a), np.sin(a) ** 0.7
    A = p[:, None] + s[:, None] * (c[None, :, None] * wide / 2) + q[:, None] * (z[None, :, None] * high)
    N = unit(s[:, None] * c[None, :, None] / wide * 2 + q[:, None] * np.sin(a)[None, :, None] / high)
    return np.r_[A, A[:1]], np.r_[N, N[:1]]


# ---------------------------------------------------------------- lamps
def turned_at(at, ax, prof, k):
    global OUT
    keep, OUT = OUT, {}
    for m, pr in prof:
        turned(m, pr, k=k)
    E1 = unit(np.cross([0, 1, 0], ax))
    M = np.stack([E1, np.cross(ax, E1), ax], 1)
    new, OUT = OUT, keep
    for m, l in new.items():
        for a, b in l:
            put(m, a @ M.T + at, b @ M.T)


def bowl(at, r, deep=0.030, k=14, ahead=0.9, lens="bulb", rim="chrome"):
    """A projector: a chrome ring and a lens in it."""
    p, q = on("wrap", [at])
    way = 1 if p[0, 0] > 0 else -1
    ax = unit(q[0] + np.array([ahead * way, 0, 0]))
    turned_at(
        p[0] - q[0] * deep,
        ax,
        [(rim, [(r * 1.35, -0.01), (r * 1.30, 0.008), (r * 1.02, 0.002)]), (lens, [(r * 1.02, 0.002), (r * 0.7, 0.013), (0, 0.018)])],
        k,
    )


def cube(at, wide, tall, mat="lampwhite", deep=0.024, lean=0.0, frame="chrome"):
    """A square lens with a bright rim."""
    x, y = at
    path([(x - wide / 2, y - lean * wide / 2), (x + wide / 2, y + lean * wide / 2)], mat, tall, 0.007, deep, 3, 0, 2)
    if frame:
        for s in (-1, 1):
            path(
                [(x - wide / 2, y - lean * wide / 2 + s * tall * 0.62), (x + wide / 2, y + lean * wide / 2 + s * tall * 0.62)],
                frame,
                0.004,
                0.009,
                deep,
                2,
                0,
                2,
            )


LIGHTS = C.lights(F)
for l in LIGHTS:
    path(l["pts"], l["mat"], l["wide"], l["high"], l["deep"], l["k"], l["taper"], 2, l["view"])


# ---------------------------------------------------------------- on the body
def handles(mat="paint", trim=None):
    for x, y in S.get("handles") or O["side"]["handles"]:
        p, q = line("side", [(x - 0.098, y + 0.012), (x + 0.098, y + 0.016)], 8)
        u = np.linspace(-1, 1, 8)
        p = p + q * (0.027 * (1 - np.abs(u) ** 4))[:, None] - q * 0.012
        bar(mat, p, q, 0.031 * (1 - 0.35 * np.abs(u) ** 3), 0.013, 4, 0.02)
        if trim:
            bar(trim, p + q * 0.011, q, 0.012 * (1 - 0.5 * np.abs(u) ** 3), 0.005, 2, 0.02)


def pipe(y, z, r=0.036, long=0.11, mat="tip", tall=None, square=1.0, out=0.0, k=18, under=None):
    """The end of an exhaust, round or, with square below 1, nearly a box, seen from behind. under: the height of the bumper that it lies flush with."""
    px = float(K.find("wrap", [F.back(z, under or max(y, F.SILL + 0.03))])[0, 0]) - out
    a = np.linspace(0, 2 * pi, k, endpoint=False)
    g = lambda x: np.sign(x) * np.abs(x) ** square
    w, h = r, tall or r
    prof = [(mat, 1.0, 0.0, 1.0, long, 1), (mat, 0.84, 0.0, 1.0, 0.0, 0), (mat, 0.84, 0.05, 0.84, 0.0, -1), ("matte", 0.0, 0.05, 0.84, 0.05, 0)]
    for m, r0, x0, r1, x1, way in prof:
        ring_ = lambda f, x: np.stack([np.full(k, px + x), y + h * f * g(np.sin(a)), z + w * f * g(np.cos(a))], 1)
        nn = unit(np.stack([0 * a, np.sin(a) / h, np.cos(a) / w], 1)) * way if way else np.tile([-1.0, 0, 0], (k, 1))
        sheet(m, np.array([ring_(r0, x0), ring_(r1, x1)]), np.array([nn, nn]), close=True)


def lip(half=0.60, mat="gloss", tall=1.0, back=-0.012, grow=0.0):
    """A low spoiler along the rear edge of the trunk lid."""
    zz = np.linspace(0, half, 12)
    rows = []
    for z in zz:
        x = np.linspace(F.END + 0.40, F.END + 0.02, 75)
        y = F.deck_at(x, np.full(75, z))
        d_ = F.around(np.c_[x, y, np.full(75, z)])[0]
        i = np.argmax(d_ > -0.030)
        rows.append((x[i], y[i]))
    rows = np.array(rows)
    e = np.clip((half - zz) / 0.10, 0, 1) ** 0.6
    prof = [(0.105, 0.000), (0.060, 0.012), (0.012, 0.030), (back, 0.034), (back + 0.002, 0.024), (0.010, 0.004)]
    A = np.stack(
        [np.stack([rows[:, 0] + a * (0.55 + 0.45 * e), rows[:, 1] + b * tall * e - 0.002 + (1 - e) * -0.004 + a * 0.02, zz], 1) for a, b in prof], 1
    )
    for j in range(len(prof) - 1):
        e_ = A[:, j + 1] - A[:, j]
        m = unit(np.stack([e_[:, 1], -e_[:, 0], 0 * zz], 1))
        m *= np.where(m[:, 1] * (1 if j < 3 else -1) + (-m[:, 0] * 0.5) < 0, -1, 1)[:, None]
        m[e < 0.7] = m[e >= 0.7][-1]  # where it runs out, it is too thin to tell
        sheet(mat, A[:, [j, j + 1]], np.repeat(m[:, None], 2, 1))


def fin(mat="paint", x0=None, tall=0.055, long=0.195, wide=0.021, rows=6, k=8):
    """A shark fin: round in front, leaning back, cut off steep behind."""
    x0 = x0 if x0 is not None else F.heel + 0.95
    x1 = x0 - long
    top = lambda x: F.roof(np.asarray(x, float))
    A = []
    for i in range(rows):
        h = i / (rows - 1)
        lead = x0 + (x1 + 0.045 - x0) * (0.55 * h + 0.45 * h * h)
        trail = x1 + 0.016 * np.sin(pi * h)
        u = np.linspace(0, 1, k)
        x = lead + (trail - lead) * u
        w = wide * (1 - 0.62 * h**1.3 + 0.75 * (1 - h) ** 5) * np.sqrt(np.clip(u, 0, 1)) * (1 - 0.25 * u)
        y = (top(x) - 0.004) * (1 - h) + (float(top(x1)) + tall * (1 - 0.12 * (1 - u) ** 2)) * h
        A.append(np.stack([x, y, w], 1))
    A = np.array(A)
    N = unit(np.cross(np.gradient(A, axis=1), np.gradient(A, axis=0)))
    N *= np.where(N[..., 2:] < 0, -1, 1)
    N = unit(N + [0, 0.42, 0])
    N[:, 0] = unit(N[:, 0] * [0, 0, 0.4] + [0.45, 0.7, 0])
    N[-1] = unit(N[-1] + [0, 1.2, 0])
    sheet(mat, A, N)
    e = A[:, -1]
    sheet(mat, np.stack([e * [1, 1, 0], e], 1), np.tile([-1.0, 0.1, 0], (rows, 2, 1)))
    c = A[-1]
    sheet(mat, np.stack([c * [1, 1, 0], c], 1), np.tile([0, 1.0, 0], (k, 2, 1)))


def rails(x0, x1, z0, z1, mat="silver", up=0.035, wide=0.030, k=14):
    """A bar along the roof on two feet."""
    u = np.linspace(0, 1, k)
    p, q = on("top", np.c_[z0 + (z1 - z0) * u, x0 + (x1 - x0) * u])
    h = up * np.clip(np.minimum(u, 1 - u) / 0.09, 0, 1) ** 0.7
    q = np.tile([0, 1.0, 0], (k, 1))
    bar(mat, p + np.c_[0 * h, h - 0.004, 0 * h], q, wide, 0.016, 3, 0.05)
    bar("matte", p + np.c_[0 * h, h - 0.004, 0 * h], -q, wide * 0.9, 0.006, 2)
    for i in (1, k // 2, k - 2):
        box_("matte", p[i] + [-0.05, -0.02, -wide * 0.35], p[i] + [0.05, max(h[i], 0.012), wide * 0.35])


def box_(mat, lo, hi, faces="xXyYzZ", bevel=0.0):
    """A box with flat sides; faces: which of them (small letters: the lower one)."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    for a in range(3):
        for s, name in ((0, "xyz"[a]), (1, "XYZ"[a])):
            if name not in faces:
                continue
            b, c = (a + 1) % 3, (a + 2) % 3
            q = np.zeros((2, 2, 3))
            for i in (0, 1):
                for j in (0, 1):
                    q[i, j, a] = (lo, hi)[s][a]
                    q[i, j, b] = (lo, hi)[i][b]
                    q[i, j, c] = (lo, hi)[j][c]
            m = np.zeros(3)
            m[a] = 1 if s else -1
            sheet(mat, q, np.tile(m, (2, 2, 1)))


def board(x0, x1, y, z, wide=0.15, tall=0.05, mat="matte", edge="silver"):
    """A step under the doors."""
    p = np.array([[x, y, z] for x in np.linspace(x0, x1, 3)])
    q = np.tile([0, 1.0, 0], (3, 1))
    bar(mat, p, q, wide, tall * 0.5, 4)
    bar(mat, p, -q, wide, tall * 0.5, 2)
    if edge:
        o = p + [0, 0.004, wide / 2 - 0.006]
        bar(edge, o, np.tile([0, 0.2, 1.0], (3, 1)), 0.022, 0.010, 2)
    for x, way in ((x0, "x"), (x1, "X")):  # the ends, closed
        box_(mat, [x - 0.012, y - tall * 0.45, z - wide * 0.48], [x + 0.012, y + tall * 0.45, z + wide * 0.48], "xXyYZz")
    for x in np.linspace(x0 + 0.20, x1 - 0.20, 3):  # and what it hangs from
        box_("matte", [x - 0.03, y - 0.015, z - 0.20], [x + 0.03, y + 0.01, z], "xXyYz")
        box_("matte", [x - 0.03, y - 0.015, z - 0.23], [x + 0.03, F.SILL + 0.06, z - 0.19], "xXyZz")


# ---------------------------------------------------------------- the bed of a pickup
if F.TRUCK:
    x0, x1, z1 = S["well"]
    floor = S.get("floor", 0.90)
    region("trim", "rail", -0.004)
    edge_up("rail", "trim", 0.004)
    e = rims(["well"])
    w = inward(e)
    pick = lambda i: (v[e[:, i]], np.c_[v[e[:, i], 0], np.full(len(e), floor), v[e[:, i], 2]])
    (a, a1), (b, b1) = pick(0), pick(1)
    p = np.concatenate([np.stack([a, b, b1], 1), np.stack([a, b1, a1], 1)])
    q = unit(np.repeat((w[e[:, 0]] + w[e[:, 1]])[:, None] * [1, 0, 1], 3, 1))
    q = np.concatenate([q, q])
    bad = (np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]) * q[:, 0]).sum(1) < 0
    p[bad], q[bad] = p[bad][:, ::-1], q[bad][:, ::-1]
    put("bed", p, q)
    m = np.isin(lab, ["well"])
    t = v[f[m]].copy()
    t[..., 1] = floor
    put("bed", t, np.tile([0, 1.0, 0], (m.sum(), 3, 1)))
    for z in np.arange(0.08, z1 - 0.05, 0.13):  # ribs along the floor
        box_("bed", [x0 + 0.03, floor, z - 0.03], [x1 - 0.03, floor + 0.016, z + 0.03], "YzZ")
    box_("bed", [-F.AX - 0.42, floor, z1 - 0.20], [-F.AX + 0.42, floor + 0.24, z1 + 0.01], "xXYz")  # over the wheel


# ---------------------------------------------------------------- the car's own parts, mirrors, wipers
def mirror(at, size=(0.058, 0.060, 0.110), mat="paint", foot="matte", stem=0.075, power=0.62, truck=False):
    def swept(q):
        q = q.copy()
        z = q[..., 2] / size[2]
        q[..., 0] = q[..., 0] * (1 - 0.16 * z) - 0.27 * size[2] * z * z - 0.10 * size[2] * z
        q[..., 1] = q[..., 1] * (1 - 0.14 * z) + 0.07 * size[2] * z
        return q

    if truck:
        swept = lambda q: q - np.stack([0.10 * q[..., 2] ** 2 / size[2], 0 * q[..., 0], 0 * q[..., 0]], -1)
    c = np.array(at)
    sx, sy, sz = size
    blob(mat, c, size, (power, power), 8, 14, swept)
    blob(foot, c - [0, sy * 0.70, 0], (sx * 0.965, sy * 0.47, sz * 0.92), (0.6, 0.62), 4, 12, swept)
    a = np.linspace(0, 2 * pi, 14, endpoint=False)
    g = lambda x, p: np.sign(x) * np.abs(x) ** p
    q = swept(np.stack([np.full(14, -sx * 1.055), sy * 0.79 * g(np.sin(a), 0.6), sz * 0.85 * g(np.cos(a), 0.6)], 1))
    m = q.mean(0)
    t = np.array([[m + c, q[i] + c, q[(i + 1) % 14] + c] for i in range(14)])
    turn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])[:, 0] > 0
    t[turn] = t[turn][:, ::-1]
    put("chrome", t, np.tile([-1.0, 0, 0], (14, 3, 1)))
    end = c + [0.005, -sy * 0.67, -sz * 0.62]
    inner, _ = on("side", [(at[0] + 0.03, at[1] - sy * (0.85 if not truck else 0.7))])
    u = np.linspace(0, 1, 3)[:, None]
    p = (inner[0] - [0, 0, 0.03]) * (1 - u) + end * u
    up = np.tile([0, 1.0, 0], (3, 1))
    bar(foot, p, up, stem, 0.022, 4)
    bar(foot, p + [0, 0.002, 0], -up, stem, 0.012, 2)


C.dress(SimpleNamespace(**globals()))
SPLIT, OUT = dict(OUT), {}
z1, y0 = max(z for z, _ in O["front"]["shield"]), min(y for _, y in S.get("shield") or O["front"]["shield"])
k_ = z1 / 0.685
for a, b in (((0.04, y0 + 0.026), (0.60 * k_, y0 + 0.086)), ((-0.56 * k_, y0 + 0.026), (-0.02, y0 + 0.076))):
    p, q = line("front", [a, b], 6)
    bar("matte", p + q * 0.006, q, 0.012, 0.010, 2, 0.02)
SINGLE, OUT = OUT, SPLIT
HALF = OUT
# ---------------------------------------------------------------- a wheel, its outer side toward +z
OUT = {}
R = F.R
Y = dict(
    dict(
        r=R - 0.086,
        w=0.115,
        spokes=5,
        twin=0.20,
        spread=0.262,
        wide=(0.024, 0.018),
        face="rim",
        side="rimdark",
        nuts=5,
        cap="gloss",
        sink=0.028,
        turn=0.0,
        hub=0.0,
        ring=0.047,
    ),
    **C.WHEEL
)
r, w = Y["r"], Y["w"]
turned(
    "tyre",
    [
        (r, -w + 0.01),
        (R - 0.012, -w + 0.006),
        (R, -w + 0.035),
        (R, w - 0.035),
        (R - 0.012, w - 0.006),
        (R - (R - r) * 0.48, w),
        (r + 0.004, w - 0.010),
    ],
    k=36,
    sharp=60,
)
turned(Y["face"], [(r + 0.004, w - 0.010), (r - 0.002, w - 0.003), (r - 0.012, w - 0.012)], k=36, sharp=20)
turned("rimdark", [(r - 0.012, w - 0.012), (r - 0.022, -0.004)], k=36)
turned("disc", [(r * 0.69, 0.004), (r * 0.69, 0.016), (0.070, 0.016)], k=20)
turned("matte", [(r - 0.022, -0.005), (0, -0.005)], k=16)
keep, OUT = OUT, {}
a = np.linspace(-0.35, 0.35, 4) + 2.2
sheet(
    "caliper",
    np.stack(
        [
            np.stack([rr * np.cos(a), rr * np.sin(a), np.full(4, z)], 1)
            for rr, z in ((r * 0.72, 0.012), (r * 0.72, 0.040), (r * 0.42, 0.040), (r * 0.42, 0.012))
        ]
    ),
    np.tile([0.0, 0, 1], (4, 4, 1)),
)
STILL, OUT = OUT, keep


def spoke(a0, a1, wi, wo, hub=0.048, end=None, high=0.0, face=None):
    k = 3
    u = np.linspace(0, 1, k)
    e0, e1 = np.array([np.cos(a0), np.sin(a0)]) * hub, np.array([np.cos(a1), np.sin(a1)]) * (end or r - 0.010)
    xy = e0 + (e1 - e0) * u[:, None]
    p = np.c_[xy, w - Y["sink"] + Y["sink"] * 0.5 * (np.hypot(*xy.T) - 0.048) / (r - 0.058) + high]
    t = unit(np.gradient(p, axis=0))
    s = unit(np.cross([0, 0, 1], t))
    q = np.cross(t, s)
    ww = (wi + (wo - wi) * u) / 2
    A = np.stack([p + s * (x * ww)[:, None] + q * y for x, y in ((-1.25, -0.034), (-1, 0), (1, 0), (1.25, -0.034))], 1)
    for i, m in ((0, Y["side"]), (1, face or Y["face"]), (2, Y["side"])):
        nn = unit(np.cross(t, A[:, i + 1] - A[:, i]))
        nn *= np.sign((nn * ((0, 0, 1) if i == 1 else s * (i - 1))).sum(1))[:, None]
        sheet(m, A[:, [i, i + 1]], np.repeat(nn[:, None], 2, 1))


for i in range(Y["spokes"]):
    b = 2 * pi * i / Y["spokes"] + pi / 2
    if "fork" in Y:  # one that parts in two on its way out: how far out, and how wide it is up to there
        spoke(b, b, *Y["fork"][1:], end=Y["fork"][0] + 0.012)
        for s in (-1, 1):
            spoke(b, b + s * Y["spread"] + Y["turn"], *Y["wide"], hub=Y["fork"][0] - 0.012)
        continue
    for s in (-1, 1) if Y["twin"] else (0,):
        spoke(b + s * Y["twin"], b + s * Y["spread"] + Y["turn"], *Y["wide"])
    if "between" in Y:  # thinner, darker ones in the gaps
        b += pi / Y["spokes"]
        spoke(b, b + Y["turn"], *Y["between"], high=-0.012, face="rimdark")
if Y["hub"]:  # a broad face in the middle that the spokes grow out of
    turned(Y["face"], [(Y["hub"] + 0.006, w - 0.05), (Y["hub"], w - Y["sink"] + 0.002), (0.030, w - Y["sink"] + 0.003)], k=20, sharp=30)
turned("rimdark", [(0.062, w - 0.07), (0.060, w - Y["sink"] - 0.008), (0.034, w - Y["sink"])], k=15)
turned(Y["cap"], [(0.034, w - Y["sink"]), (0.030, w - Y["sink"] + 0.008), (0, w - Y["sink"] + 0.010)], k=12)
for i in range(Y["nuts"]):
    x = 2 * pi * i / Y["nuts"] + pi / 2 + pi / Y["nuts"]
    turned(
        "rimdark" if Y["hub"] else "chrome",
        [(0.008, w - Y["sink"] - 0.010), (0.007, w - Y["sink"] + 0.002 + 0.003 * (Y["hub"] > 0)), (0, w - Y["sink"] + 0.003 + 0.003 * (Y["hub"] > 0))],
        at=(Y["ring"] * np.cos(x), Y["ring"] * np.sin(x), 0),
        k=5,
    )
WHEEL = OUT
exec(open(HERE + "sky.py").read())
pickle.dump([("fine", dict(half=HALF, single=SINGLE, wheel=WHEEL, still=STILL))], open(D + "fine.pkl", "wb"))
print(round(time.time() - T0, 1), "s")

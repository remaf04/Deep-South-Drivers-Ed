"""The parts on and in the skin, a wheel, the dark in the corners, and the file for the game."""

import sys

exec(open(__file__.rsplit("/", 1)[0] + "/kit.py").read())
import base64, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

c_ = v[f].mean(1)
L = F.LONG
W = lambda z, y, fr=True: (float(F.s_of_z(z, fr)), y)
X = lambda x, y: (float(K.s_of_x(x, y)), y)


def flat(mat, name, down=0):
    region(mat, name, down)


flat("paint", ["paint", "cup"])
flat("matte", ["belly", "gap"])
flat("roof", ["roof", "dlo", "shield", "glass"])
flat("gloss", "tailEdge")
flat("window", ["pane", "shieldGlass", "backGlass"])
for a in ("archF", "archB"):
    walls([a], "paint", 0, 0.007, 2, "matte", 0.56)
    c = F.AX * (1 if a[-1] == "F" else -1)
    t = np.linspace(0, pi, 9)
    q = np.array([(c + 0.374, 0.17)] + [(c + 0.374 * np.cos(x), F.R + 0.374 * np.sin(x)) for x in t] + [(c - 0.374, 0.17)])
    p = np.c_[q, np.full(len(q), 0.56)]
    put("matte", [[(c, 0.17, 0.56), p[i], p[i + 1]] for i in range(len(p) - 1)], [[(0, 0, 1)] * 3] * (len(p) - 1))


def sunk(names, mat, floor, deep, roll=0.004, wall="matte", steps=2):
    walls(names, mat, deep, roll, steps, wall)
    region(floor, names[0], deep)


sunk(["upper"], "paint", "matte", 0.035, 0.004)
sunk(["intake"], "paint", "matte", 0.045, 0.005)
sunk(["outlet"], "paint", "matte", 0.05, 0.004)
sunk(["slash"], "paint", "gloss", 0.010, 0.002)
walls(["frame", "wing", "mouth"], "paint", 0.016, 0.005, 2, "gloss", skip=("belly",))
region("gloss", "frame", 0.016)
keep = v
v = v - n * 0.016
sunk(["wing"], "gloss", "matte", 0.032, 0.003)
sunk(["mouth"], "gloss", "matte", 0.040, 0.004)
v = keep
region("gloss", "chin")
walls(["valance"], "paint", 0.016, 0.003, 2, "low")
region("low", "valance", 0.016)
run("wrap", [W(0.016, 0.236, False), W(0.20, 0.236, False), W(0.434, 0.236, False)], "gloss", 0.030, 0.008, 0.012, 6, 0, 2)
region("lamp", "head", 0.042)
walls(["head"], "paint", 0.042, 0.002, 2, "lampwall")
region("cover", "head", 0.0015)
region("redlens", "tail")
walls(["tailClear"], "redlens", 0.014, 0.0015, 2, "redwall")
region("smoke", "tailClear", 0.014)
region("redplain", "red")
region("plate", "plate", -0.002)


# honeycomb: the bars of a net of long six-sided cells, each a strip that leans up toward the light
def comb(poly, a, b, wide, deep, mat="net", lean=0.55, origin=(0, 0)):
    g = poly.buffer(0.003)
    x0, y0, x1, y1 = g.bounds
    E = set()
    pt = lambda i, j, k: (
        round(origin[0] + (i + (j % 2) * 0.5) * a + [0, 0.5, 0.5, 0][k] * a * (1 if k < 3 else 1), 5),
        round(origin[1] + j * b * 0.75 + [-0.5, -0.25, 0.25, 0.5][k] * b, 5),
    )
    segs = []
    for j in range(int((y0 - origin[1]) / b / 0.75) - 1, int((y1 - origin[1]) / b / 0.75) + 2):
        for i in range(int((x0 - origin[0]) / a) - 1, int((x1 - origin[0]) / a) + 2):
            p = [pt(i, j, k) for k in range(4)]
            segs += [(p[0], p[1]), (p[1], p[2]), (p[2], p[3])]
    A = []
    B = []
    for s in segs:
        l = shapely.LineString(s).intersection(g)
        for h in getattr(l, "geoms", [l]):
            if h.geom_type == "LineString" and h.length > 0.004 and h.coords[0][0] > -1e-6 and h.coords[-1][0] > -1e-6:
                A.append(h.coords[0])
                B.append(h.coords[-1])
    # on the flank side the cells run on past the middle line only up to it
    P0, Q0 = on("wrap", np.array(A))
    P1, Q1 = on("wrap", np.array(B))
    t = unit(P1 - P0)
    q = unit(Q0 + Q1)
    s = unit(np.cross(t, q))
    s *= np.where((s[:, 1] > 0)[:, None], 1, -1)
    m = unit(q * (1 - lean) + np.array([0, lean, 0]) + s * 0.25)
    a0 = P0 - Q0 * deep
    b0 = P1 - Q1 * deep
    lo = -s * wide / 2 + q * 0.004
    hi = s * wide / 2 - q * 0.004
    quad = np.stack([a0 + lo, b0 + lo, b0 + hi, a0 + hi], 1)
    T = np.concatenate([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
    M = np.repeat(np.concatenate([m, m])[:, None], 3, 1)
    g_ = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    bad = (g_ * np.concatenate([q, q])).sum(1) < 0
    T[bad] = T[bad][:, ::-1]
    put(mat, T, M)


G = {}
for nm, _, p, _ in P.regions():
    G.setdefault(nm, p)
comb(G["mouth"], 0.066, 0.044, 0.0085, 0.032, origin=(0, 0.30))
comb(G["wing"], 0.050, 0.034, 0.007, 0.028, origin=(0.02, 0.50))
comb(G["intake"], 0.066, 0.042, 0.008, 0.024, origin=(0.01, 0.30))


# slats in the upper grille, which run through the middle: no badge there
def through(pts, mat, wide, high, deep, k):
    p, q = line("wrap", P.curve(pts), k)
    u = np.clip((1 - np.linspace(0, 1, k)) / 0.12, 0, 1) ** 0.5
    p[0, 2] = 0
    q[0] = unit(np.array([q[0, 0], q[0, 1], 0.0]))
    bar(mat, p - q * deep, q, wide * (0.3 + 0.7 * u), high, 2)


through([(0, 0.678), W(0.085, 0.680), W(0.20, 0.700), W(0.36, 0.722), W(0.50, 0.741)], "chrome", 0.007, 0.007, 0.014, 10)
through([(0, 0.642), W(0.075, 0.645), W(0.19, 0.680), W(0.34, 0.705), W(0.47, 0.727)], "chrome", 0.006, 0.007, 0.018, 10)
through([(0, 0.608), W(0.060, 0.611), W(0.105, 0.632), W(0.20, 0.668), W(0.30, 0.689)], "chrome", 0.005, 0.006, 0.020, 9)
# the lip under the front and the blades up the outer sides of the intakes
p, q = line("wrap", P.curve([(0, 0.238), W(0.45, 0.238), W(0.66, 0.240), W(0.80, 0.238), W(0.865, 0.232)]), 18)
u = np.clip((1 - np.linspace(0, 1, 18)) / 0.12, 0, 1) ** 0.5
p[0, 2] = 0
q[0] = [1, 0, 0]
bar("silver", p - q * 0.004, q, 0.034 * (0.4 + 0.6 * u), 0.014, 4)
pts = P.curve([W(0.47, 0.553), W(0.62, 0.547), W(0.74, 0.530), W(0.805, 0.492), W(0.832, 0.415), W(0.846, 0.32), W(0.862, 0.225)])
p, q = line("wrap", pts, 18)
u = np.linspace(0, 1, 18)
bar("silver", p - q * 0.003, q, 0.007 + 0.024 * np.clip((u - 0.2) / 0.5, 0, 1), 0.010, 4, 0.04)
# fog light: a bar of light behind the lower edge of the intake
run("wrap", [W(0.625, 0.366), W(0.71, 0.350), W(0.785, 0.348)], "lampwhite", 0.024, 0.008, 0.030, 5, 0.01, 2)
# the belt's line, handles
run("side", [(0.985, 0.948), (0.55, 0.922), (-0.26, 0.966), (-0.97, 0.997), (-1.25, 1.045)], "chrome", 0.009, 0.004, 0.0005, 18, 0.03, 2)
for x, y in F.O["side"]["handles"]:
    p, q = line("side", [(x - 0.098, y + 0.012), (x + 0.098, y + 0.016)], 8)
    u = np.linspace(-1, 1, 8)
    p = p + q * (0.027 * (1 - np.abs(u) ** 4))[:, None] - q * 0.012
    bar("paint", p, q, 0.031 * (1 - 0.35 * np.abs(u) ** 3), 0.013, 4, 0.02)


# headlamps: a dark housing, a projector, three angular strips of light, the turn signal outside
def turned_at(at, ax, prof, k):
    global OUT
    keep = OUT
    OUT = {}
    for m, pr in prof:
        turned(m, pr, k=k)
    E1 = unit(np.cross([0, 1, 0], ax))
    M = np.stack([E1, np.cross(ax, E1), ax], 1)
    new = OUT
    OUT = keep
    for m, l in new.items():
        for a, b in l:
            put(m, a @ M.T + at, b @ M.T)


for s, y, r in ((0.775, 0.712, 0.030), (0.930, 0.735, 0.026)):
    p, q = on("wrap", [(s, y)])
    ax = unit(q[0] + np.array([0.9, 0, 0]))
    turned_at(
        p[0] - q[0] * 0.030,
        ax,
        [("chrome", [(r * 1.35, -0.01), (r * 1.30, 0.008), (r * 1.02, 0.002)]), ("bulb", [(r * 1.02, 0.002), (r * 0.7, 0.013), (0, 0.018)])],
        14,
    )
for d in (0, 0.036, 0.072):
    run(
        "wrap",
        [
            (0.490 + d * 1.1, 0.622 + d * 0.32),
            (0.555 + d * 0.95, 0.628 + d * 0.52),
            (0.592 + d * 0.8, 0.680 + d * 0.42),
            (0.665 + d * 0.45, 0.744 - d * 0.05),
        ],
        "lampwhite",
        0.0095,
        0.006,
        0.022,
        8,
        0,
        2,
    )
run("wrap", [(0.60, 0.752), (0.75, 0.771), (0.95, 0.787), (1.28, 0.803)], "lampwhite", 0.007, 0.006, 0.016, 10, 0.01, 2)
run("wrap", [(1.03, 0.735), (1.13, 0.758), (1.24, 0.784)], "turn", 0.026, 0.008, 0.022, 5, 0.01, 2)
run("wrap", [(1.02, 0.765), (1.12, 0.780), (1.20, 0.792)], "chrome", 0.008, 0.006, 0.022, 4, 0.01, 2)
# tail lamps: brighter bands in the red, a clear band with the turn signal, the seam of the trunk lid
bz = lambda z, y: W(z, y, False)
run("wrap", [bz(0.350, 0.892), bz(0.412, 0.915), bz(0.62, 0.921), X(-2.05, 0.919), X(-1.88, 0.915)], "redlight", 0.011, 0.004, 0.0005, 16, 0.02, 2)
run(
    "wrap",
    [bz(0.350, 0.880), bz(0.415, 0.822), bz(0.60, 0.818), bz(0.73, 0.806), X(-2.10, 0.816), X(-1.95, 0.862)],
    "redlight",
    0.010,
    0.004,
    0.0005,
    18,
    0.02,
    2,
)
run("wrap", [bz(0.445, 0.872), bz(0.60, 0.875), bz(0.74, 0.872), X(-2.09, 0.874)], "signal", 0.018, 0.006, 0.010, 10, 0.01, 2)
run("wrap", [bz(0.632, 0.934), bz(0.622, 0.87), bz(0.590, 0.800)], "matte", 0.006, 0.004, 0.001, 5, 0, 2)
# brake light behind the glass, tail pipes, the edge of the trunk lid, the fin on the roof
p, q = line("back", [(0, 1.285), (0.13, 1.285)], 3)
bar("redlight", p - q * 0.001, q, 0.014, 0.004, 2)
for z in (0.612, 0.702):  # their ends lie just inside the opening
    px = float(K.find("wrap", [W(z, 0.262, False)])[0, 0])
    q0 = len(OUT["tip"]) if "tip" in OUT else 0
    q1 = len(OUT["matte"])
    turned(
        "tip",
        [(0.036, 0.10), (0.0385, 0.002), (0.0365, -0.002), (0.0345, -0.002), (0.0290, 0.004), (0.0285, 0.030)],
        axis=0,
        at=(px + 0.006, 0.256, z),
        k=18,
        sharp=50,
    )
    turned("matte", [(0.0285, 0.030), (0, 0.030)], axis=0, at=(px + 0.006, 0.256, z), k=18)
    for m, q_ in (("tip", q0), ("matte", q1)):
        for n_ in range(q_, len(OUT[m])):
            a, b = OUT[m][n_]
            if a[:, :, 0].min() > px + 0.03 and m == "matte":
                b = np.tile([-1.0, 0, 0], (len(b), 3, 1))
            c0 = np.array([0, 0.256, z])
            r0 = a.mean(1) - c0
            r0[:, 0] = 0
            inside = (np.linalg.norm(a - c0 - np.stack([a[:, :, 0], 0 * a[:, :, 0], 0 * a[:, :, 0]], 2), axis=2).max(1) < 0.0326) & (m == "tip")
            g = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])
            want = np.where(inside[:, None], -r0, r0)
            flat_ = np.abs(g[:, 0]) > 0.7 * np.linalg.norm(g, axis=1)
            want = np.where(flat_[:, None], [-1.0, 0, 0], want)
            s1 = np.sign((b.mean(1) * want).sum(1))
            s1[s1 == 0] = 1
            b = b * s1[:, None, None]
            bad = (g * b.mean(1)).sum(1) < 0
            a[bad] = a[bad][:, ::-1]
            b[bad] = b[bad][:, ::-1]
            OUT[m][n_] = (a, b)
zz = np.linspace(0, 0.60, 12)
xs = -2.250 - 0 * zz
top = []
for z in zz:  # the rear edge of the deck at each z
    lo = np.linspace(-2.05, -2.42, 75)
    y = F.deck_at(lo, np.full(75, z))
    d = F.around(np.c_[lo, y, np.full(75, z)])[0]
    i = np.argmax(d > -0.030)
    top.append((lo[i], y[i]))
top = np.array(top)
e = np.clip((0.60 - zz) / 0.10, 0, 1) ** 0.6
prof = [(0.105, 0.000), (0.060, 0.012), (0.012, 0.030), (-0.012, 0.034), (-0.010, 0.024), (0.010, 0.004)]
A = np.stack([np.stack([top[:, 0] + a * (0.55 + 0.45 * e), top[:, 1] + b * e - 0.002 + (1 - e) * -0.004 + a * 0.02, zz], 1) for a, b in prof], 1)
nn = np.gradient(A[:, :, :2], axis=1)
N = []
for j in range(len(prof) - 1):
    e_ = A[:, j + 1] - A[:, j]
    m = unit(np.stack([e_[:, 1], -e_[:, 0], 0 * zz], 1))
    m *= np.where(m[:, 1] * (1 if j < 3 else -1) + (-m[:, 0] * 0.5) < 0, -1, 1)[:, None]
    sheet("gloss", A[:, [j, j + 1]], np.repeat(m[:, None], 2, 1))


def fin(mat, x0=-1.005, x1=-1.200, tall=0.060, wide=0.021, rows=6, k=8):
    """A shark fin: round in front, leaning back, cut off steep behind."""
    top = lambda x: F.roof(np.asarray(x, float))
    foot = float(top(x1))
    A = []
    for i in range(rows):
        h = i / (rows - 1)
        lead = x0 + (x1 + 0.045 - x0) * (0.55 * h + 0.45 * h * h)
        trail = x1 + 0.016 * np.sin(pi * h)
        u = np.linspace(0, 1, k)
        x = lead + (trail - lead) * u
        w = wide * (1 - 0.62 * h**1.3 + 0.75 * (1 - h) ** 5) * np.sqrt(np.clip(u, 0, 1)) * (1 - 0.25 * u)
        y = (top(x) - 0.004) * (1 - h) + (foot + tall * (1 - 0.12 * (1 - u) ** 2)) * h
        A.append(np.stack([x, y, w], 1))
    A = np.array(A)
    N = unit(np.cross(np.gradient(A, axis=1), np.gradient(A, axis=0)))
    N *= np.where(N[..., 2:] < 0, -1, 1)
    N = unit(N + [0, 0.42, 0])
    N[:, 0] = unit(N[:, 0] * [0, 0, 0.4] + [0.45, 0.7, 0])
    N[-1] = unit(N[-1] + [0, 1.2, 0])
    sheet(mat, A, N)
    e = A[:, -1]
    back = np.stack([e * [1, 1, 0], e], 1)
    sheet(mat, back, np.tile([-1.0, 0.1, 0], (rows, 2, 1)))
    c = A[-1]
    sheet(mat, np.stack([c * [1, 1, 0], c], 1), np.tile([0, 1.0, 0], (k, 2, 1)))


fin("gloss")
SPLIT = dict(OUT)
OUT = {}
for a, b in (((0.04, 0.985), (0.60, 1.045)), ((-0.56, 0.985), (-0.02, 1.035))):
    p, q = line("front", [a, b], 6)
    bar("matte", p + q * 0.006, q, 0.012, 0.010, 2, 0.02)
SINGLE = OUT
OUT = SPLIT


def swept(q):
    q = q.copy()
    z = q[..., 2] / 0.115
    q[..., 0] = q[..., 0] * (1 - 0.18 * z) - 0.030 * z * z - 0.012 * z
    q[..., 1] = q[..., 1] * (1 - 0.16 * z) + 0.008 * z
    return q


c = np.array([0.675, 1.005, 0.955])
blob("gloss", c, (0.058, 0.060, 0.110), (0.62, 0.62), 8, 14, swept)
blob("gloss", c - [0, 0.042, 0], (0.0560, 0.028, 0.101), (0.6, 0.62), 4, 12, swept)
a = np.linspace(0, 2 * pi, 14, endpoint=False)
g = lambda x, p: np.sign(x) * np.abs(x) ** p
q = swept(np.stack([np.full(14, -0.0612), 0.047 * g(np.sin(a), 0.6), 0.093 * g(np.cos(a), 0.6)], 1))
m = q.mean(0)
t = np.array([[m + c, q[i] + c, q[(i + 1) % 14] + c] for i in range(14)])
k = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])[:, 0] > 0
t[k] = t[k][:, ::-1]
put("chrome", t, np.tile([-1.0, 0, 0], (14, 3, 1)))
p0 = np.array([0.70, 0.955, 0.745])
p1 = np.array([0.680, 0.965, 0.885])
u = np.linspace(0, 1, 3)[:, None]
p = p0 * (1 - u) + p1 * u
bar("gloss", p, np.tile([0, 1.0, 0], (3, 1)), 0.075, 0.022, 4)
bar("gloss", p + [0, 0.002, 0], np.tile([0, -1.0, 0], (3, 1)), 0.075, 0.012, 2)
HALF = OUT
# ---------------------------------------------------------------- a wheel, its outer side toward +z
OUT = {}
R = F.R
r = 0.249
w = 0.115
k = 36
turned(
    "tyre",
    [(r, -w + 0.01), (R - 0.012, -w + 0.006), (R, -w + 0.035), (R, w - 0.035), (R - 0.012, w - 0.006), (0.294, w), (r + 0.004, w - 0.010)],
    k=k,
    sharp=60,
)
turned("rim", [(r + 0.004, w - 0.010), (r - 0.002, w - 0.003), (r - 0.012, w - 0.012)], k=k, sharp=20)
turned("rimdark", [(r - 0.012, w - 0.012), (r - 0.024, w - 0.10)], k=k)
turned("disc", [(0.172, 0.004), (0.172, 0.016), (0.070, 0.016)], k=20)
turned("matte", [(r - 0.022, -0.005), (0, -0.005)], k=16)
STILL = {}
keep = OUT
OUT = {}
a = np.linspace(-0.35, 0.35, 4) + 2.2
sheet(
    "caliper",
    np.stack(
        [np.stack([rr * np.cos(a), rr * np.sin(a), np.full(4, z)], 1) for rr, z in ((0.180, 0.012), (0.180, 0.040), (0.105, 0.040), (0.105, 0.012))]
    ),
    np.tile([0.0, 0, 1], (4, 4, 1)),
)
STILL = OUT
OUT = keep


def spoke(a0, a1, wi, wo):
    k = 3
    u = np.linspace(0, 1, k)
    e0, e1 = np.array([np.cos(a0), np.sin(a0)]) * 0.048, np.array([np.cos(a1), np.sin(a1)]) * (r - 0.010)
    xy = e0 + (e1 - e0) * u[:, None]
    z = w - 0.028 + 0.014 * u
    p = np.c_[xy, z]
    t = unit(np.gradient(p, axis=0))
    s = unit(np.cross([0, 0, 1], t))
    q = np.cross(t, s)
    ww = (wi + (wo - wi) * u) / 2
    prof = [(-1.25, -0.034), (-1, 0), (1, 0), (1.25, -0.034)]
    A = np.stack([p + s * (x * ww)[:, None] + q * y for x, y in prof], 1)
    for i, m in ((0, "rimdark"), (1, "rim"), (2, "rimdark")):
        e = A[:, i + 1] - A[:, i]
        nn = unit(np.cross(t, e))
        nn *= np.sign((nn * ((0, 0, 1) if i == 1 else s * (i - 1))).sum(1))[:, None]
        sheet(m, A[:, [i, i + 1]], np.repeat(nn[:, None], 2, 1))


for i in range(5):
    b = 2 * pi * i / 5 + pi / 2
    spoke(b - 0.20, b - 0.262, 0.024, 0.018)
    spoke(b + 0.20, b + 0.262, 0.024, 0.018)
turned("rimdark", [(0.062, w - 0.07), (0.060, w - 0.036), (0.034, w - 0.028)], k=15)
turned("gloss", [(0.034, w - 0.028), (0.030, w - 0.020), (0, w - 0.018)], k=12)
for i in range(5):
    x = 2 * pi * i / 5 + pi / 2 + pi / 5
    turned("chrome", [(0.008, w - 0.038), (0.007, w - 0.026), (0, w - 0.025)], at=(0.047 * np.cos(x), 0.047 * np.sin(x), 0), k=5)
WHEEL = OUT


# ---------------------------------------------------------------- how much of the sky each corner sees
def cat(o):
    return {m: (np.concatenate([a for a, _ in l]), unit(np.concatenate([b for _, b in l]))) for m, l in o.items() if l}


HALF, SINGLE, WHEEL, STILL = map(cat, (HALF, SINGLE, WHEEL, STILL))
mir = lambda a: a[:, ::-1] * [1, 1, -1]
solid = []
[solid.extend([a, mir(a)]) for m, (a, _) in HALF.items() if m not in ("cover", "silver")]
[solid.append(a) for a, _ in SINGLE.values()]
wh = np.concatenate([a for a, _ in WHEEL.values()])
for x in (F.AX, -F.AX):
    b = wh + [x, R, 0.7995]
    solid += [b, mir(b)]
gr = np.array([[[-9, 0, -9], [-9, 0, 9], [9, 0, 9]], [[-9, 0, -9], [9, 0, 9], [9, 0, -9]]], float)
T = np.concatenate(solid + [gr])
print(
    "whole car, without silver and calipers",
    sum(len(a) for a in solid),
    "triangles; per half",
    {m: len(a) for m, (a, _) in HALF.items()},
    "wheel",
    len(wh),
    {m: len(a) for m, (a, _) in WHEEL.items()},
    "cover",
    len(HALF["cover"][0]),
)
I = RayMeshIntersector(trimesh.Trimesh(T.reshape(-1, 3), np.arange(len(T) * 3).reshape(-1, 3), process=False))
rng = np.random.default_rng(1)
i = np.arange(96) + 0.5
ph = i * pi * (1 + 5**0.5)
cz = np.sqrt(1 - i / 96)
DIR = np.stack([np.sqrt(1 - cz**2) * np.cos(ph), np.sqrt(1 - cz**2) * np.sin(ph), cz], 1)


def ao(p, q, reach=0.55):
    p, q = p.reshape(-1, 3), q.reshape(-1, 3)
    key = np.round(np.c_[p * 1e4, q * 50])
    _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    p, q = p[fi], q[fi]
    h = np.where(np.abs(q[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]])
    a = unit(np.cross(h, q))
    b = np.cross(q, a)
    d = (DIR[None, :, 0:1] * a[:, None] + DIR[None, :, 1:2] * b[:, None] + DIR[None, :, 2:] * q[:, None]).reshape(-1, 3)
    o = np.repeat(p + q * 0.0025, len(DIR), 0)
    hit = I.intersects_first(o, d)
    t = np.full(len(o), 9.0)
    ok = hit >= 0
    tr = T[hit[ok]]
    m = np.cross(tr[:, 1] - tr[:, 0], tr[:, 2] - tr[:, 0])
    t[ok] = ((tr[:, 0] - o[ok]) * m).sum(1) / ((d[ok] * m).sum(1) + 1e-15)
    k = 1 - np.clip(1 - t / reach, 0, 1) ** 1.0 * (t < reach)
    return k.reshape(-1, len(DIR)).mean(1)[inv.reshape(-1)].reshape(-1, 3)


def shaded(o, at=(0, 0, 0)):
    return {m: (a, b, ao(a + at, b)) for m, (a, b) in o.items()}


HALF, SINGLE, WHEEL, STILL = shaded(HALF), shaded(SINGLE), shaded(WHEEL, (F.AX, R, 0.7995)), shaded(STILL, (F.AX, R, 0.7995))
# ---------------------------------------------------------------- the file. color, finish, part of the vehicle
M = json.loads(open(HERE + "colors.json").read())
names = list(M)


def pack(o):
    p = np.concatenate([a for a, _, _ in o.values()]).reshape(-1, 3)
    q = np.concatenate([b for _, b, _ in o.values()]).reshape(-1, 3)
    s = np.concatenate([c for _, _, c in o.values()]).reshape(-1)
    m = np.concatenate([np.full(len(a) * 3, names.index(k)) for k, (a, _, _) in o.items()])
    P_ = np.round(p * 12000).astype(np.int16)
    e = q / np.abs(q).sum(1)[:, None]
    fold = q[:, 1] < 0
    ox, oz = e[:, 0].copy(), e[:, 2].copy()
    sg = lambda x: np.where(x >= 0, 1, -1)
    ox[fold], oz[fold] = ((1 - np.abs(e[:, 2])) * sg(e[:, 0]))[fold], ((1 - np.abs(e[:, 0])) * sg(e[:, 2]))[fold]
    O = np.round(np.stack([ox, oz], 1) * 32000).astype(np.int16)
    A = np.round(np.clip(s, 0, 1) * 255).astype(np.uint8)
    k = np.c_[P_, O // 40, m, A // 6]
    _, fi, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1, 3)
    order = np.full(len(fi), -1)
    c = 0
    o_ = []
    keyt = m.reshape(-1, 3)[:, 0]
    tri = inv[np.argsort(keyt, kind="stable")]
    ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    tri = tri[ok]
    for x in tri.reshape(-1):
        if order[x] < 0:
            order[x] = c
            c += 1
            o_.append(fi[x])
    o_ = np.array(o_)
    return P_[o_], O[o_], m[o_].astype(np.uint8), A[o_], order[tri].astype(np.uint16)


import pickle

pickle.dump([("fine", dict(half=HALF, single=SINGLE, wheel=WHEEL, still=STILL))], open(D + "fine.pkl", "wb"))
print(round(time.time() - T0, 1), "s")

"""The Camry's body as one smooth volume: below 0 inside. x forward, y up, z out, metres. Only from the measured outlines."""

import json, numpy as np
from scipy.interpolate import PchipInterpolator, make_smoothing_spline
from scipy.spatial import cKDTree

D = json.load(open(__file__.rsplit("/", 1)[0] + "/made/measures.json"))
V, O = D["v"], D["o"]
HALF, AX, R = V["half"], V["axle"], V["wheelRadius"]
TIP, END = 2.447, -2.447


def line(pts, lam=None):
    p = np.array(sorted(tuple(map(float, q)) for q in pts))
    x, y = p[:, 0], p[:, 1]
    if lam:
        xs = np.linspace(x[0], x[-1], 80)
        s = make_smoothing_spline(xs, PchipInterpolator(x, y)(xs), lam=lam)
        a, b, da, db = float(s(x[0])), float(s(x[-1])), float(s.derivative()(x[0])), float(s.derivative()(x[-1]))
        return lambda q: np.where(q < x[0], a + (q - x[0]) * da, np.where(q > x[-1], b + (q - x[-1]) * db, s(np.clip(q, x[0], x[-1]))))
    f = PchipInterpolator(x, y)
    return lambda q: f(np.clip(q, x[0], x[-1]))


def ease(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * h * k / 6


def smin(a, b, k):
    return -smax(-a, -b, k)


def soft(x, w):
    return 0.5 * (x + np.sqrt(x * x + w * w))  # max(x,0) with a bend of about w


# Along the middle: hood and trunk, and over them the cabin
top = O["top"]
deck = line(
    [p for p in top if p[0] > 1.14] + [(0.9, 0.985), (0.3, 0.99), (-0.5, 1.0), (-1.2, 1.03), (-1.75, 1.07)] + [p for p in top if p[0] < -1.95], 2e-4
)
roof = line(
    [(1.75, 0.60), (1.45, 0.79)]
    + [p for p in top if -1.7 < p[0] < 1.0]
    + [(-1.91, 1.095), (-2.04, 1.02), (-2.14, 0.86), (-2.24, 0.60), (-2.5, 0.10)],
    2e-4,
)
edge = line(
    [p for p in O["edge"] if p[0] > 1.1] + [(0.6, 0.955), (-0.4, 0.985), (-1.2, 1.01), (-1.7, 1.03)] + [p for p in O["edge"] if p[0] < -1.9], 3e-4
)
_sill = line(O["sill"][1:-1], 3e-4)


def sill(x):
    return _sill(x) - 0.045 * ease(-1.86, -2.12, np.asarray(x, float))


nose_ = line(
    [
        (y, x - TIP)
        for x, y in [(2.36, 0.80), (2.405, 0.703), (2.424, 0.62), (2.424, 0.555), (2.412, 0.47), (2.400, 0.37), (2.400, 0.29), (2.385, 0.213)]
    ],
    1e-6,
)
tail_ = line(
    [
        (y, x - END)
        for x, y in [
            (-2.36, 1.10),
            (-2.378, 1.055),
            (-2.366, 0.99),
            (-2.366, 0.85),
            (-2.385, 0.72),
            (-2.412, 0.625),
            (-2.428, 0.55),
            (-2.420, 0.42),
            (-2.385, 0.33),
            (-2.335, 0.25),
        ]
    ],
    1e-6,
)
nose = lambda y: nose_(np.clip(y, 0.213, 0.80))
tail = lambda y: tail_(np.clip(y, 0.23, 1.10))


def sd(poly, X, Y):
    """How far points lie outside a polygon; below 0 inside."""
    P = np.array(poly, float)
    Q = np.roll(P, -1, 0)
    best = np.full(X.shape, 1e9)
    ins = np.zeros(X.shape, bool)
    for (ax, ay), (bx, by) in zip(P, Q):
        ex, ey = bx - ax, by - ay
        wx, wy = X - ax, Y - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12), 0, 1)
        best = np.minimum(best, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c = (ay > Y) != (by > Y)
        ins ^= c & (X < (bx - ax) * (Y - ay) / np.where(by == ay, 1e-12, by - ay) + ax)
    return np.where(ins, -1, 1) * np.sqrt(best)


def sdl(pts, X, Y):
    """Distance to an open line, and which side of it (above: +)."""
    P = np.array(pts, float)
    best = np.full(X.shape, 1e9)
    for (ax, ay), (bx, by) in zip(P[:-1], P[1:]):
        ex, ey = bx - ax, by - ay
        wx, wy = X - ax, Y - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12), 0, 1)
        best = np.minimum(best, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
    return np.sqrt(best)


# From above: the outline, as a curve with its length from the middle of the nose
def outline(pts, n=260):
    d = np.array([p[0] for p in pts])
    w = np.array([p[1] for p in pts])
    return d, w


def plan_curve():
    # a rounded nose, as a superellipse that runs through the measured points
    def end(tip, way, a, n):
        t = np.pi / 2 * np.linspace(0, 1, 700) ** 1.0
        z = HALF * np.sin(t) ** (2 / n[0])
        x = a * (1 - np.cos(t) ** (2 / n[1]))
        return np.stack([tip - way * x, z], 1)

    f = end(TIP, 1, 0.535, (3.053, 1.723))
    b = end(END, -1, 1.409, (2.818, 6.0))
    return np.concatenate([f, b[::-1]])


C = plan_curve()
seg = np.r_[0, np.cumsum(np.hypot(*np.diff(C, axis=0).T))]
_s = np.linspace(0, seg[-1], 6000)
_c = np.stack([np.interp(_s, seg, C[:, k]) for k in (0, 1)], 1)
_t = np.gradient(_c, axis=0)
_t /= np.linalg.norm(_t, axis=1)[:, None]
_n = np.stack([-_t[:, 1], _t[:, 0]], 1)
_n *= np.sign(_n[len(_n) // 2, 1])
_k = cKDTree(_c)
LONG = _s[-1]


def warp(x, y):  # the ends lean and jut as seen from the side
    a = ease(1.55, 2.35, x)
    b = ease(-1.55, -2.35, x)
    return x - nose(y) * a - tail(y) * b


def around(p):  # signed distance from the outline from above, and how far along it
    x, y, z = p.T
    q = np.stack([warp(x, y), np.abs(z)], 1)
    d, i = _k.query(q)
    i = np.clip(i, 1, len(_c) - 2)
    v = q - _c[i]
    along = (v * _t[i]).sum(1)
    return (v * _n[i]).sum(1), _s[i] + along


crest = line(
    [(2.40, 0.700), (2.1, 0.775), (1.734, 0.818), (1.1, 0.845), (0, 0.868), (-1.1, 0.892), (-1.8, 0.915), (-2.4, 0.935)], 1e-4
)  # the line along the flank


def inset(x, y, s):
    mid = ease(0.95, 1.5, s) * ease(LONG - 0.95, LONG - 1.55, s)  # full on the flank, none on the ends
    c = crest(x)
    up = y - c
    front = ease(1.95, 1.45, x)
    lean = 0.62 * soft(up, 0.016 + 0.05 * (1 - front)) + 15 * np.maximum(up - 0.035, 0) ** 2  # in over the line along the shoulder
    under = 0.011 * front * ease(-2.15, -1.8, x) * np.exp(-(((up + 0.05) / 0.045) ** 2)) * ease(0.018, -0.022, up)
    belly = 0.055 * np.clip((0.46 - y) / 0.2, 0, 1.5) ** 2 * 0.5 + 0.10 * np.clip((0.200 - y) / 0.1, 0, 1) ** 2
    return mid * (lean + under + belly) + (1 - mid) * (0.25 * np.maximum(y - 0.86, 0) + belly * 0.5) + 0.006 * ease(0.45, 0.72, y)


from scipy.ndimage import map_coordinates, spline_filter


def s_of_z(z, front=True):
    m = _c[:, 0] > 0 if front else _c[:, 0] < 0
    zz, ss = _c[m, 1], _s[m]
    return np.interp(z, zz, ss) if front else np.interp(z, zz[::-1], ss[::-1])


def s_of_x(x):
    return np.interp(-np.asarray(x, float), -_c[:, 0], _s)


Fz = lambda pts: [(float(s_of_z(z)), y) for z, y in pts]  # points of the front, the back and the flank as places on the map
Bz = lambda pts: [(float(s_of_z(z, False)), y) for z, y in pts]
Sx = lambda pts: [(float(s_of_x(x)), y) for x, y in pts]
over = lambda pts: [(z if z > 1e-6 else -0.2, y) for z, y in pts]
BEAK = [
    (0, 0.572),
    (0.075, 0.572),
    (0.13, 0.615),
    (0.21, 0.658),
    (0.36, 0.686),
    (0.535, 0.742),
    (0.53, 0.715),
    (0.485, 0.648),
    (0.31, 0.625),
    (0.195, 0.558),
    (0.125, 0.512),
    (0, 0.512),
]


def _front(z):
    return [(-0.3 if z_ < 1e-6 else float(s_of_z(z_)), y) for z_, y in z]


def _back(z):
    return [(LONG + 0.3 if z_ < 1e-6 else float(s_of_z(z_, False)), y) for z_, y in z]


DOOR = [
    (1.02, 0.438),
    (0.88, 0.450),
    (0.40, 0.505),
    (-0.24, 0.590),
    (-0.70, 0.650),
    (-1.02, 0.690),
    (-1.22, 0.722),
]  # the fold that climbs across both doors
QUART = [(-1.58, 0.735), (-1.8, 0.757), (-2.05, 0.785)]
INTAKE = [
    (0.445, 0.540),
    (0.58, 0.532),
    (0.70, 0.517),
    (0.775, 0.484),
    (0.806, 0.415),
    (0.815, 0.300),
    (0.70, 0.312),
    (0.645, 0.336),
    (0.575, 0.396),
    (0.50, 0.476),
]


def _sculpt():
    from os import path

    st, yt = 0.004, 0.003
    S_ = np.arange(-0.05, LONG + 0.05, st)
    Y_ = np.arange(0, 1.2, yt)
    s, y = np.meshgrid(S_, Y_, indexing="ij")
    x = np.interp(s, _s, _c[:, 0])
    D = np.zeros(s.shape)
    flank = ease(0.95, 1.45, s) * ease(LONG - 0.80, LONG - 1.25, s)
    # nose: the V-shaped bar stands proud between the two grilles; everything around the lower grille lies a little back
    q = sd(_front(BEAK), s, y)
    D += 0.012 * ease(0.010, -0.012, q)
    # a lip round the outer side of the side intakes, which runs on down to the chin
    # lower edge of the front bumper juts out
    D += 0.022 * ease(0.262, 0.225, y) * ease(1.05, 0.85, s)
    # doors: the skin falls in under the climbing fold and comes back out toward the skirt
    yc = np.interp(x, [p[0] for p in DOOR[::-1]], [p[1] for p in DOOR[::-1]])
    u = yc - y
    on = ease(1.04, 0.70, x) * ease(-1.30, -1.0, x)
    D -= on * 0.013 * ease(-0.022, 0.034, u) * np.exp(-np.maximum(u - 0.03, 0) / 0.11) * (1 + 0.35 * ease(0.6, -0.9, x))
    yq = np.interp(x, [p[0] for p in QUART[::-1]], [p[1] for p in QUART[::-1]])
    u = yq - y
    D -= 0.006 * ease(-1.50, -1.72, x) * ease(-2.2, -2.0, x) * ease(-0.02, 0.03, u) * np.exp(-np.maximum(u, 0) / 0.07)
    # skirt
    D += 0.030 * ease(1.0, 0.92, x) * ease(-1.0, -0.92, x) * ease(0.290, 0.262, y)
    # flat lips round the wheels
    for a in (-AX, AX):
        d = np.hypot(x - a, y - R) - 0.378
        D += 0.0125 * ease(0.066, 0.050, d) * ease(0.12, 0.2, y) * ease(0.75, 0.95, s) * ease(LONG - 0.75, LONG - 0.95, s)
    # tail: the plate's hollow, the bumper's shelf, the panel between the tail pipes
    q = sd(_back([(0, 0.893), (0.335, 0.893), (0.375, 0.800), (0.300, 0.705), (0.235, 0.676), (0, 0.672)]), s, y)
    D -= 0.022 * ease(0.006, -0.022, q)
    D += 0.016 * ease(0.622, 0.606, y) * ease(LONG - 0.90, LONG - 0.72, s)
    q = sd(_back([(0, 0.392), (0.34, 0.392), (0.41, 0.365), (0.50, 0.285), (0.53, 0.15), (0, 0.15)]), s, y)
    D += 0.020 * ease(0.016, -0.016, q)
    from scipy.ndimage import gaussian_filter

    return spline_filter(gaussian_filter(D, (2.0, 2.7)), 3), (S_[0], st, Y_[0], yt)


SCULPT, _g = _sculpt()


def sculpt(s, y):
    return map_coordinates(SCULPT, [(s - _g[0]) / _g[1], (y - _g[2]) / _g[3]], order=3, prefilter=False, mode="nearest")


# folds of the hood as seen from above: (x, z)
_in = [
    (2.46, 0.0),
    (2.42, 0.065),
    (2.2, 0.145),
    (2.0, 0.21),
    (1.6, 0.31),
    (1.46, 0.42),
    (1.27, 0.66),
    (1.0, 0.9),
    (0.9, 0.9),
    (0.9, -0.4),
    (2.46, -0.4),
]
_out = [(2.34, 0.30), (2.2, 0.40), (2.0, 0.52), (1.6, 0.69), (1.2, 0.775), (0.9, 0.80), (0.9, -0.4), (2.46, -0.4), (2.46, 0.18)]


def _hood():
    X_ = np.arange(0.9, 2.5, 0.006)
    Z_ = np.arange(0, 1.0, 0.005)
    x, z = np.meshgrid(X_, Z_, indexing="ij")
    f = ease(1.12, 1.45, x)
    D = f * (0.010 * ease(0.016, -0.020, sd(_in, x, z)) + 0.016 * ease(0.012, -0.030, sd(_out, x, z))) * (1 - 0.55 * ease(2.2, 2.42, x))
    return spline_filter(D, 3)


HOOD = _hood()


def deck_at(x, z):
    e = edge(x)
    t = deck(x)
    w = 0.86 * HALF
    q = np.minimum(z / w, 1.25)
    h = t - (t - e) * q**2.4
    f = x > 0.91
    if np.any(f):
        h = h + np.where(
            f,
            map_coordinates(HOOD, [(x - 0.9) / 0.006, np.minimum(z, 0.99) / 0.005], order=3, prefilter=False, mode="nearest")
            - 0.020 * ease(1.0, 1.3, x),
            0,
        )
    return h + ease(-2.0, -2.34, x) * 0.010


def lower(p, a=None):
    x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
    d, s = a if a is not None else around(p)
    side = d + inset(x, y, s) - sculpt(s, y)
    dk = (y - deck_at(x, z)) * 0.97
    return smax(smax(side, dk, 0.060), (sill(x) - y), 0.030)


def cabin(p):
    x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
    t = roof(x)
    w = np.clip(z / 0.6, 0, 1.35)
    crown = 0.022 * ease(0.95, 0.3, x) * ease(-1.75, -0.9, x) + 0.034
    top_ = (y - (t - crown * w**2.3)) / np.sqrt(1 + np.clip(droof(x), -1, 1) ** 2)
    h = (y - 0.96) / 0.42
    belt = 0.772 - 0.085 * ease(-0.35, -1.75, x) - 0.045 * ease(0.35, 1.15, x) - 0.02 * ease(-1.4, -2.0, x)
    side = (z - (belt - 0.150 * h - 0.040 * np.clip(h, 0, 1.2) ** 2)) * 0.92
    return smax(smax(top_, side, 0.066), 0.80 - y, 0.02)


_h = 1e-3


def droof(x):
    return (roof(x + _h) - roof(x - _h)) / (2 * _h)


def field(p):
    p = np.asarray(p, float)
    return smin(lower(p), cabin(p), 0.055)


def normal(p, e=2.5e-3):
    p = np.asarray(p, float)
    g = np.stack([field(p + d) - field(p - d) for d in np.eye(3) * e], 1)
    g[np.abs(p[:, 2]) < 1e-5, 2] = 0
    return g / np.maximum(np.linalg.norm(g, axis=1), 1e-12)[:, None]


def settle(p, n=4):
    p = np.array(p, float)
    flat = np.abs(p[:, 2]) < 1e-5
    for _ in range(n):
        g = np.stack([field(p + d) - field(p - d) for d in np.eye(3) * 2e-3], 1) / 4e-3
        if flat.any():
            g[flat, 2] = 0
        p -= np.clip(field(p) / np.maximum((g * g).sum(1), 0.05), -0.02, 0.02)[:, None] * g
    return p

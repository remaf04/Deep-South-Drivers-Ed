"""The body of any car as one smooth volume: below 0 inside. x forward, y up, z out, metres. From the measured outlines and
the car's own description in cars/."""

import importlib, json, os, sys, numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, spline_filter
from scipy.optimize import minimize
from scipy.spatial import cKDTree
from curves import ease, line, sd, smax, smin, soft
from where import CAR, D as made

_data = json.load(open(made + "measures.json"))
V, O = _data["v"], _data["o"]
C = importlib.import_module("cars." + CAR.replace("-", "_"))
S = C.SHAPE
KIND = V["kind"]
SEDAN, SUV, TRUCK = (KIND == k for k in ("sedan", "suv", "pickup"))
HALF, AX, R = V["half"], V["axle"], V["wheelRadius"]
TIP, END = V["front"], -V["front"]
ARCH = R + S.get("arch", 0.039)  # radius of a wheel's opening
BOX = (2 * TIP + 0.16, V["height"] - 0.03, HALF + 0.11), (END - 0.075, 0.11)
MANY, KEEP = S.get("many", 6700), S.get("keep", 0.3)  # triangles of the skin of one half, and how much its shading counts among them

# Along the middle: hood and trunk or bed, and over them the cabin
top = O["top"]
foot, heel = S["foot"], S["heel"]  # where the windshield and the back glass begin
yf = float(np.interp(-foot, [-p[0] for p in top], [p[1] for p in top]))
yh = float(np.interp(-heel, [-p[0] for p in top], [p[1] for p in top]))
BELT, ROOF = S["belt"], S["eaves"]  # height of the foot of the windows, and of the edge of the roof
CABIN = [S["door"], V["height"], S["belt"]]
SIGHT = dict(
    front=max(BELT - 0.03, yf - 0.06),
    back=heel + 0.75 if SEDAN else heel + 0.9 if SUV else heel + 0.35,
    top=(BELT - 0.13, S.get("topfrom", 0.6)),
    start=(foot + 0.6, END - 0.15, V["height"] + 0.1, HALF + 0.08),
)
if TRUCK:
    bed = O["bed"]
    _after = [(heel + 0.1, bed[0][1])] + [tuple(p) for p in bed]
elif SEDAN:
    _after = [(heel + 0.2, yh - 0.02)] + [p for p in top if p[0] < heel - 0.02]
else:
    _after = S["shelf"]  # under the back glass
_before = [p for p in top if p[0] > foot + 0.06]
_under = [(foot - 0.2, yf + 0.015), ((foot - 0.2) * 0.5 + _after[0][0] * 0.5, (yf + 0.015) * 0.5 + _after[0][1] * 0.5)]
deck = line(S.get("deck") or _before + _under + _after, 2e-4)
_fall = [(-0.09, -0.02), (-0.22, -0.12), (-0.32, -0.28), (-0.42, -0.54), (-0.68, -1.04)]
_rise = [(foot + 0.6, yf - 0.36), (foot + 0.32, yf - 0.17)]
_mid = [p for p in top if p[0] < foot - 0.02]
if TRUCK:
    _mid = [p for p in _mid if p[0] > S["rear"]] + [(S["rear"] - 0.6, S.get("roofend", _mid[0][1]))]
    _cab = line([(p[1], p[0]) for p in S["back"]], 2e-5)  # the cab's rear wall
    _lo, _hi = min(p[1] for p in S["back"]), max(p[1] for p in S["back"])
    wall = lambda y: _cab(np.clip(y, _lo, _hi))
elif SEDAN:
    _mid = [p for p in _mid if p[0] > heel + 0.06] + [(heel + a, yh + b) for a, b in _fall]
else:
    _mid = S.get("roof") or _mid
roof = line(_rise + _mid, S.get("ease", 2e-4))
edge = line(
    S.get("edge")
    or [p for p in O["edge"] if p[0] > foot + 0.03]
    + [(a, b - 0.035) for a, b in _under]
    + ([(a, b - 0.012) for a, b in _after] if not SEDAN else [(_after[0][0], _after[0][1] - 0.03)] + [p for p in O["edge"] if p[0] < heel]),
    3e-4,
)
sill = line(S.get("sill") or O["sill"][1:-1], 3e-4)
SILL = float(sill(0.0))


def _end(name, tip):
    p = S.get(name) or O[name][: S.get(name + "s", 99)]
    got = {}
    for x, y in p:
        got[round(y, 3)] = x - tip
    f = line(list(got.items()), S.get("endease", 2e-6))
    lo, hi = min(got), max(got)
    return lambda y: np.minimum(f(np.clip(y, lo, hi)) * np.sign(tip), 0) * np.sign(tip)


nose, tail = _end("nose", TIP), _end("tail", END)


# From above: the outline, as a curve with its length from the middle of the nose. Each end is a superellipse through the measured points
def _round(tip, way, a, n, k=700):
    t = np.pi / 2 * np.linspace(0, 1, k)
    return np.stack([tip - way * a * (1 - np.cos(t) ** (2 / n[1])), HALF * np.sin(t) ** (2 / n[0])], 1)


def _fit(tip, way, pts, given):
    if given:
        return _round(tip, way, *given)
    q = np.array([(tip - way * d, w * HALF) for d, w in pts])
    far = lambda p: cKDTree(_round(tip, way, p[0], (p[1], p[2]), 200)).query(q)[0]
    cost = lambda p: (far(p) ** 2).sum() + 10 * sum(max(lo - x, 0, x - hi) ** 2 for x, lo, hi in zip(p, (0.3, 1.5, 1.4), (1.7, 7, 6)))
    best = min((minimize(cost, s, method="Nelder-Mead", options=dict(maxiter=300)) for s in ((0.6, 3, 1.8), (1.2, 3, 5))), key=lambda r: r.fun)
    print("plan", "front" if way > 0 else "back", best.x.round(3), "off by", (far(best.x).max() * 1000).round(), "mm")
    return _round(tip, way, best.x[0], best.x[1:])


if os.path.exists(made + "plan.npy") and os.path.getmtime(made + "plan.npy") > os.path.getmtime(C.__file__):
    _curve = np.load(made + "plan.npy")
else:
    _curve = np.concatenate([_fit(TIP, 1, O["plan"], S.get("plan")), _fit(END, -1, O["planTail"], S.get("planTail"))[::-1]])
    np.save(made + "plan.npy", _curve)
_seg = np.r_[0, np.cumsum(np.hypot(*np.diff(_curve, axis=0).T))]
_s = np.linspace(0, _seg[-1], 6000)
_c = np.stack([np.interp(_s, _seg, _curve[:, k]) for k in (0, 1)], 1)
_t = np.gradient(_c, axis=0)
_t /= np.linalg.norm(_t, axis=1)[:, None]
_n = np.stack([-_t[:, 1], _t[:, 0]], 1)
_n *= np.sign(_n[len(_n) // 2, 1])
_k = cKDTree(_c)
LONG = _s[-1]
E0, E1, E2, E3 = S.get("ends") or (AX + 0.14, TIP - 0.1, -AX - 0.14, END + 0.1)


def lean(x, y):  # the ends lean and jut as seen from the side
    return nose(y) * ease(E0, E1, x) + tail(y) * ease(E2, E3, x)


def warp(x, y):
    return x - lean(x, y)


def around(p):  # signed distance from the outline from above, and how far along it
    x, y, z = p.T
    q = np.stack([warp(x, y), np.abs(z)], 1)
    d, i = _k.query(q)
    i = np.clip(i, 1, len(_c) - 2)
    v = q - _c[i]
    return (v * _n[i]).sum(1), _s[i] + (v * _t[i]).sum(1)


# Places on the map of the skin that is wrapped round the car: how far along the outline, and how high
def s_of_z(z, front=True):
    m = _c[:, 0] > 0 if front else _c[:, 0] < 0
    zz, ss = _c[m, 1], _s[m]
    return np.interp(z, zz, ss) if front else np.interp(z, zz[::-1], ss[::-1])


def s_of_x(x, y):
    return np.interp(-warp(np.asarray(x, float), np.asarray(y, float)), -_c[:, 0], _s)


def front(z, y):
    """A point of the front view; 0 is a little beyond the middle, so that a cut goes right through."""
    return (float(s_of_z(z)) if z > 1e-6 else -0.12, y)


def back(z, y):
    return (float(s_of_z(z, False)) if z > 1e-6 else LONG + 0.12, y)


def flank(x, y):
    return (float(s_of_x(x, y)), y)


crest = line(S["crest"], 1e-4)  # the line along the flank, over which it leans in
_corner = HALF + 0.03


def inset(x, y, s):
    mid = ease(_corner, _corner + 0.55, s) * ease(LONG - _corner, LONG - _corner - 0.6, s)  # full on the flank, none on the ends
    up = y - crest(x)
    blunt = ease(TIP - 0.5, TIP - 1.0, x)
    slant = S.get("slant", 0.62)
    over = slant * soft(up, 0.016 + 0.05 * (1 - blunt)) + S.get("curl", 15) * np.maximum(up - 0.035, 0) ** 2
    under = S.get("under", 0.011) * blunt * ease(END + 0.3, END + 0.65, x) * np.exp(-(((up + 0.05) / 0.045) ** 2)) * ease(0.018, -0.022, up)
    low = SILL + 0.29 - y
    belly = 0.0275 * np.clip(low / 0.2, 0, 1.5) ** 2 + 0.10 * np.clip((SILL + 0.028 - y) / 0.1, 0, 1) ** 2
    ends = S.get("endslant", 0.25) * np.maximum(y - np.where(x > 0, *S.get("endtop", (BELT - 0.1, BELT - 0.1))), 0)
    return mid * (over + under + belly) + (1 - mid) * (ends + belly * 0.5) + 0.006 * ease(SILL + 0.28, SILL + 0.55, y)


def _sculpt():
    """What stands out of the skin and lies back in it, on the map."""
    st, yt = 0.004, 0.003
    S_, Y_ = np.arange(-0.05, LONG + 0.05, st), np.arange(0, BELT + 0.25, yt)
    s, y = np.meshgrid(S_, Y_, indexing="ij")
    x = np.interp(s, _s, _c[:, 0])
    x = x + lean(x, y)
    D = np.zeros(s.shape)
    lip, out = S.get("lip", (0.052, 0.0125))  # the lips round the wheels: how wide, how proud
    for a in (-AX, AX):
        d = np.hypot(x - a, np.maximum(y - R, 0)) - ARCH - 0.004
        D += out * ease(lip + 0.014, lip - 0.002, d) * ease(0.12, 0.2, y) * ease(0.75, 0.95, s) * ease(LONG - 0.75, LONG - 0.95, s)
    skirt = S.get("skirt", 0.03)
    D += skirt * ease(AX - 0.41, AX - 0.49, x) * ease(-AX + 0.41, -AX + 0.49, x) * ease(SILL + 0.118, SILL + 0.09, y)
    pressed = C.relief(sys.modules[__name__], s, y, x)
    k = S.get("press", 7.0)  # how softly the panels are pressed
    return spline_filter(gaussian_filter(D, (2.0, 2.7)) + gaussian_filter(pressed, (k, k * 1.33)), 3), (S_[0], st, Y_[0], yt)


def crease(x, y, points, depth=0.012, turn=0.03, fade=0.11, ends=0.25):
    """The skin falls in under a line and comes back out below it."""
    p = np.array(sorted(points))
    u = np.interp(x, p[:, 0], p[:, 1]) - y
    on = ease(p[0, 0], p[0, 0] + ends, x) * ease(p[-1, 0], p[-1, 0] - ends, x)
    return -depth * on * ease(-0.7 * turn, turn, u) * np.exp(-np.maximum(u - turn, 0) / fade)


def ridge(x, y, points, height=0.008, wide=0.03, ends=0.2):
    """A soft raised line."""
    p = np.array(sorted(points))
    u = np.interp(x, p[:, 0], p[:, 1]) - y
    on = ease(p[0, 0], p[0, 0] + ends, x) * ease(p[-1, 0], p[-1, 0] - ends, x)
    return height * on * np.exp(-((u / wide) ** 2))


SCULPT, _g = _sculpt()


def sculpt(s, y):
    return map_coordinates(SCULPT, [(s - _g[0]) / _g[1], (y - _g[2]) / _g[3]], order=3, prefilter=False, mode="nearest")


# The folds of the hood as seen from above, as [outline in (x, z), how high within it, how soft its edge]
_x0 = foot - 0.24


def _hood():
    x, z = np.meshgrid(np.arange(_x0, TIP + 0.06, 0.006), np.arange(0, 1.1, 0.005), indexing="ij")
    f = ease(foot, foot + 0.33, x)
    D = sum((high * f * ease(wide * 0.45, -wide, sd(p, x, z)) for p, high, wide in C.HOOD), 0 * x)
    D = gaussian_filter(D, (4, 5), mode="nearest")
    return spline_filter(D * (1 - S.get("hoodfade", 0.75) * ease(TIP - 0.40, TIP - 0.05, x)), 3)


HOOD = _hood()


def deck_at(x, z):
    e, t = edge(x), deck(x)
    q = np.minimum(z / (S.get("deckwide", 0.86) * HALF), 1.25)
    h = t - (t - e) * q ** S.get("deckround", 2.4)
    h = h + np.where(x > _x0, map_coordinates(HOOD, [(x - _x0) / 0.006, np.minimum(z, 1.09) / 0.005], order=3, prefilter=False, mode="nearest"), 0)
    return h + ease(END + 0.45, END + 0.1, x) * S.get("duck", 0.0)


def lower(p, a=None):
    x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
    d, s = a if a is not None else around(p)
    side = d + inset(x, y, s) - sculpt(s, y)
    return smax(smax(side, (y - deck_at(x, z)) * 0.97, S.get("shoulder", 0.060)), sill(x) - y, 0.030)


_taper = line(S["taper"], 1e-3)  # how much wider or narrower the cabin is along the car
WB, WR = S.get("beltwide") or O["front"]["belt"] + 0.004, S.get("roofwide") or O["front"]["roof"] + 0.013
BF, BR = S.get("bow", (0.16, 0.10))  # how round the glass is as seen from above
CROWN = S.get("crown", (0.034, 0.022))
STEEP = S.get("steep", 1.0 if SEDAN else 2.4)


def cabin(p):
    x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
    xe = x + BF * z * z * ease(foot - 1.0, foot - 0.25, x) - (0 if TRUCK else BR * z * z * ease(heel + 1.0, heel + 0.25, x))
    t, slope = roof(xe), droof(xe)
    w = np.clip(z / (WR + 0.017), 0, 1.35)
    crown = CROWN[1] * ease(foot, foot - 0.7, x) * ease(heel, heel + 0.85, x) + CROWN[0]
    top_ = (y - (t - crown * w**2.3)) / np.sqrt(1 + np.clip(slope, -STEEP, STEEP) ** 2)
    h = np.maximum((y - BELT) / (ROOF - BELT), S.get("tuck", -9))  # how far below the belt the cabin still grows wider
    side = (z - (WB + _taper(x) - (WB - WR) * (0.79 * h + 0.21 * np.clip(h, 0, 1.2) ** 2))) * 0.92
    d = smax(top_, side, S.get("eave", 0.066))
    if TRUCK:
        d = smax(d, wall(y) + BR * z * z - x, 0.05)
    return smax(d, BELT - 0.16 - y, 0.02)


_h = 1e-3


def droof(x):
    return (roof(x + _h) - roof(x - _h)) / (2 * _h)


def field(p):
    p = np.asarray(p, float)
    d = smin(lower(p), cabin(p), S.get("cove", 0.055))
    if "spoiler" in S:  # (its outline from the side, half its width, how much it is swept forward on the outside)
        poly, wide, sweep = S["spoiler"]
        z = np.abs(p[:, 2])
        d = smin(
            d, smax(sd(poly, p[:, 0] - sweep * z * z, p[:, 1] + (CROWN[0] + CROWN[1] * 0.5) * (z / WR) ** 2.3), (z - wide) * 0.95, 0.03) - 0.004, 0.02
        )
    return d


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

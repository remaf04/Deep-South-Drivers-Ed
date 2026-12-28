"""Where the skin of the Camry is cut, measured on the drawing. (name, view, outline, out of which part)"""

import numpy as np, field as F, cut as K
from shapely.geometry import Polygon, LineString, box
from shapely.ops import unary_union

O = F.O
s_ = O["side"]
L = F.LONG
P = K.rounded
S = K.smoothed
Fz, Bz = F.Fz, F.Bz
X = lambda pts: [(float(K.s_of_x(x, y)), y) for x, y in pts]
both = lambda pts, front=True: [
    ((1 if front else 0) * 0 + (float(F.s_of_z(z, front)) if z > 1e-6 else (-0.12 if front else L + 0.12)), y) for z, y in pts
]
over = lambda pts: [(z if z > 1e-6 else -0.05, y) for z, y in pts]


def curve(pts, n=5):
    p = np.array(pts, float)
    if len(p) < 3:
        return p
    m = (p[1:] + p[:-1]) / 2
    out = []
    for i in range(1, len(p) - 1):
        a = p[0] if i == 1 else m[i - 1]
        b = p[-1] if i == len(p) - 2 else m[i]
        out += [(1 - t) ** 2 * a + 2 * t * (1 - t) * p[i] + t * t * b for t in np.linspace(0, 1, n + 1)[(i > 1) :]]
    return np.array(out)


HEAD = (
    Fz([(0.425, 0.602), (0.470, 0.640), (0.545, 0.712), (0.605, 0.768), (0.70, 0.778)])
    + X([(2.13, 0.795), (1.95, 0.805), (1.742, 0.812), (1.80, 0.775), (1.90, 0.735), (2.06, 0.690)])
    + Fz([(0.70, 0.655), (0.56, 0.622)])
)
TAIL = (
    Bz([(0.315, 0.893), (0.398, 0.930), (0.60, 0.936)])
    + X([(-2.17, 0.936), (-2.0, 0.935), (-1.87, 0.930), (-1.828, 0.905), (-1.90, 0.872), (-2.02, 0.835), (-2.13, 0.802)])
    + Bz([(0.735, 0.790), (0.60, 0.798), (0.395, 0.803)])
)
CLEAR = (
    Bz([(0.415, 0.866), (0.445, 0.892), (0.60, 0.896)])
    + X([(-2.15, 0.893), (-2.06, 0.886), (-2.07, 0.868), (-2.13, 0.828)])
    + Bz([(0.752, 0.803), (0.70, 0.842), (0.60, 0.852)])
)
SLASH = Bz([(0.782, 0.778), (0.803, 0.775)]) + X([(-2.105, 0.580)]) + []
UPPER = both(
    [
        (0, 0.715),
        (0.10, 0.717),
        (0.30, 0.740),
        (0.525, 0.757),
        (0.510, 0.733),
        (0.35, 0.688),
        (0.21, 0.662),
        (0.125, 0.618),
        (0.072, 0.578),
        (0, 0.578),
    ]
)
WING = Fz([(0.445, 0.634), (0.32, 0.612), (0.212, 0.560), (0.150, 0.530), (0.35, 0.530), (0.410, 0.560)])
FRAME = both(
    [
        (0, 0.508),
        (0.128, 0.508),
        (0.20, 0.550),
        (0.315, 0.618),
        (0.482, 0.640),
        (0.470, 0.618),
        (0.445, 0.560),
        (0.50, 0.468),
        (0.58, 0.345),
        (0.640, 0.262),
        (0.60, 0.215),
        (0, 0.215),
    ]
)
MOUTH = both([(0, 0.478), (0.355, 0.478), (0.385, 0.462), (0.505, 0.290), (0.49, 0.278), (0, 0.278)])


def regions():
    out = []
    add = lambda n, v, p, o="paint": out.append((n, v, p, o))
    for a, n in ((F.AX, "archF"), (-F.AX, "archB")):
        add(
            n,
            "side",
            Polygon([(a + 0.374 * np.cos(t), F.R + 0.374 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 41)[:-1]]).union(
                box(a - 0.374, -1, a + 0.374, F.R)
            ),
        )
    for a in (F.AX, -F.AX):
        add("archF" if a > 0 else "archB", "under", box(0.52, a - 0.374, 1.2, a + 0.374))
    dlo = P(S(s_["frames"][0], 3), 0.012)
    add("dlo", "side", dlo)
    for p in s_["panes"]:
        add("pane", "side", P(S(p, 3), 0.012).intersection(dlo.buffer(-0.012)), "dlo")
    sh = P(S(over([(0, 1.305), (0.46, 1.300), (0.575, 1.285), (0.625, 1.20), (0.700, 0.985), (0.698, 0.968), (0.45, 0.962), (0, 0.960)]), 3), 0.02)
    add("shield", "front", sh)
    add("shieldGlass", "front", sh.buffer(-0.030), "shield")
    bk = P(S(over([(0, 1.322), (0.40, 1.316), (0.560, 1.292), (0.600, 1.20), (0.610, 1.110), (0.30, 1.092), (0, 1.090)]), 3), 0.02)
    add("glass", "back", bk)
    add(
        "backGlass",
        "back",
        P(S(over([(0, 1.290), (0.40, 1.286), (0.520, 1.268), (0.548, 1.20), (0.560, 1.122), (0.30, 1.106), (0, 1.104)]), 3), 0.02),
        "glass",
    )
    add("head", "wrap", P(HEAD, 0.006))
    t = P(TAIL, 0.007)
    add("tailEdge", "wrap", t)
    add("tail", "wrap", t.buffer(-0.005), "tailEdge")
    add("tailClear", "wrap", P(CLEAR, 0.006), "tail")
    add("upper", "wrap", P(UPPER, 0.006))
    fr = P(FRAME, 0.008)
    add("frame", "wrap", fr)
    add("wing", "wrap", P(WING, 0.006), "frame")
    add("mouth", "wrap", P(MOUTH, 0.012), "frame")
    add("intake", "wrap", P(S(Fz(F.INTAKE), 3), 0.012))
    add(
        "chin",
        "wrap",
        Polygon(
            [
                (-0.12, 0),
                (-0.12, 0.232),
                (float(F.s_of_z(0.52)), 0.232),
                (float(F.s_of_z(0.62)), 0.212),
                (float(F.s_of_z(0.80)), 0.196),
                (float(K.s_of_x(1.84, 0.18)), 0.186),
                (float(K.s_of_x(1.84, 0.18)), 0),
            ]
        ),
        ("paint", "frame"),
    )
    add("outlet", "wrap", P(Bz([(0.555, 0.302), (0.742, 0.302), (0.778, 0.262), (0.800, 0.10), (0.535, 0.10), (0.538, 0.25)]), 0.008))
    add("valance", "wrap", P(Bz([(0.016, 0.350), (0.318, 0.350), (0.352, 0.338), (0.425, 0.252), (0.440, 0.10), (0.016, 0.10)]), 0.005))
    add("plate", "wrap", P(both([(0, 0.862), (0.172, 0.862), (0.180, 0.854), (0.180, 0.700), (0.172, 0.692), (0, 0.692)], False), 0.004))
    add("red", "wrap", P(Bz([(0.605, 0.416), (0.715, 0.416), (0.755, 0.383), (0.635, 0.378)]), 0.003))
    add("slash", "wrap", P(X([(-2.255, 0.782), (-2.215, 0.786), (-2.115, 0.592), (-2.140, 0.580)]), 0.004))
    for x, y in s_["handles"]:
        add(
            "cup",
            "side",
            Polygon(
                [
                    (x + 0.060 * np.sign(c) * abs(c) ** 0.8, y + 0.012 + 0.026 * np.sign(q) * abs(q) ** 0.8)
                    for c, q in [(np.cos(t), np.sin(t)) for t in np.linspace(0, 2 * np.pi, 21)[:-1]]
                ]
            ),
        )
    # the skirt under the doors and the lower edge all round are black
    ss = np.linspace(-0.05, L + 0.05, 90)
    xs = np.interp(ss, F._s, F._c[:, 0])
    add("belly", "wrap", Polygon([(-0.12, 0)] + [(a, float(F.sill(b)) + 0.010) for a, b in zip(ss, xs)] + [(L + 0.12, 0)]))
    # the roof is black down to a line from the foot of the back glass to the side windows
    add(
        "roof",
        "flank",
        Polygon(
            [
                (-1.965, 1.082),
                (-1.86, 1.112),
                (-1.72, 1.146),
                (-1.56, 1.180),
                (-1.38, 1.216),
                (-1.20, 1.252),
                (-1.04, 1.285),
                (-0.9, 1.31),
                (-0.3, 1.33),
                (0.3, 1.30),
                (0.62, 1.12),
                (0.90, 0.950),
                (1.02, 0.946),
                (1.10, 0.946),
                (1.10, 1.7),
                (-1.985, 1.7),
            ]
        ),
    )
    add("roof", "top", box(-0.2, -1.7, 0.3, 1.0))
    add(
        "paint",
        "top",
        Polygon([(-0.2, -1.945), (0.25, -1.940), (0.45, -1.925), (0.58, -1.895), (0.66, -1.87), (1.0, -1.87), (1.0, -2.3), (-0.2, -2.3)]),
        ("glass", "roof", "backGlass"),
    )  # the foot of the back glass
    w = 0.0022
    ln = lambda pts: LineString(curve(pts)).buffer(w, quad_segs=1, cap_style="flat")
    k = 0.292
    for p in (
        [(0.905, 0.952), (0.952, 0.86), (0.962, 0.66), (0.950, 0.42), (0.925, k)],
        [(-0.262, 0.985), (-0.238, 0.75), (-0.238, 0.45), (-0.262, k)],
        [(-1.285, 1.055), (-1.322, 0.96), (-1.265, 0.835), (-1.10, 0.665), (-0.985, 0.50), (-0.945, 0.38), (-0.905, k)],
        [(0.925, k), (0, k), (-0.905, k)],
    ):
        add("gap", "side", ln(p))
    add("gap", "top", ln([(0.735, 1.10), (0.770, 1.35), (0.775, 1.70), (0.752, 1.95), (0.725, 2.09)]))
    add("gap", "top", ln([(-0.06, 2.335), (0.15, 2.330), (0.35, 2.305), (0.50, 2.262), (0.60, 2.205), (0.68, 2.12)]))
    c_ = K.find("top", np.c_[np.full(60, 0.640), np.linspace(-1.98, -2.25, 60)])
    e_ = c_[np.argmax(F.normal(c_)[:, 1] < 0.5)]
    add("gap", "top", ln([(0.630, -1.93), (0.642, -2.0), (0.640, float(e_[0]))]))
    s0 = float(F.around(e_[None])[1][0])
    add(
        "gap",
        "wrap",
        ln(
            [
                (s0, float(e_[1]) + 0.002),
                (s0 - 0.006, float(e_[1]) - 0.03),
                (float(F.s_of_z(0.625, False)), 0.965),
                (float(F.s_of_z(0.622, False)), 0.932),
            ]
        ),
    )
    add("gap", "wrap", ln(both([(0.572, 0.800), (0.505, 0.720), (0.450, 0.648), (0.40, 0.628), (0.20, 0.624), (0, 0.624)], False)))
    add("gap", "wrap", ln(X([(-1.752, 0.628), (-1.95, 0.634), (-2.06, 0.655), (-2.11, 0.70), (-2.135, 0.80)])))
    add("gap", "wrap", ln(X([(1.86, 0.752), (1.80, 0.715), (1.72, 0.665)])))
    return out

"""Where the skin of a car is cut, in this order: (name, view, outline, out of which part). The windows come from the measured
outlines, the lamps and grilles from the car's own description."""

import numpy as np, field as F, cut as K
from shapely.geometry import Polygon, LineString, box
from shapely.ops import unary_union

O, C, S = F.O, F.C, F.S
o_ = O["side"]
L = F.LONG
P, smooth = K.rounded, K.smoothed
over = lambda pts: [(z if z > 1e-6 else -0.05, y) for z, y in pts]
CUTS = {c["name"]: c for c in C.cuts(F)}
WINDOWS = ("pane", "shieldGlass", "backGlass")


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


def arch(a, r):
    return Polygon([(a + r * np.cos(t), F.R + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 41)[:-1]]).union(box(a - r, -1, a + r, F.R))


def shape_of(c):
    pts = c["pts"]
    return pts if hasattr(pts, "geom_type") else P(pts, c["r"])


def cowl(wide):
    """The black strip at the foot of the windshield, where the hood bends up to it, as seen from above."""
    zs, xs = np.linspace(0, wide, 12), np.arange(F.foot - 0.45, F.foot + 0.12, 0.005)
    at = []
    for z in zs:
        rise = -np.diff(K.find("top", np.array([np.full(len(xs), z), xs]).T)[:, 1]) / 0.005
        glass, hood = np.median(rise[:30]), np.median(rise[-10:])
        at.append(xs[np.flatnonzero(rise > hood + 0.35 * (glass - hood))[-1]])
    x = np.polyval(np.polyfit(zs**2, at, 2), zs**2)
    ahead, behind = np.array([zs, x + (0.065 if F.TRUCK else 0.042)]).T, np.array([zs, x - 0.050]).T
    return Polygon([(-0.05, ahead[0, 1]), *ahead, *behind[::-1], (-0.05, behind[0, 1])]).buffer(-0.01).buffer(0.01)


def folds():
    """Bands on whose borders edges of triangles come to lie, so that a highlight runs straight along them: (view, outline, of what)."""
    if S.get("lipfolds"):  # and along the lips over the wheels
        a, b = S["lipfolds"]
        for x in (F.AX, -F.AX):
            yield "side", arch(x, F.ARCH + b).difference(arch(x, F.ARCH + a)).intersection(box(-9, F.R, 9, 9)), "paint"
    for pts, below, above, *rest in S.get("folds", []):
        view, of = rest or ("side", "paint")
        p = curve(pts(F) if callable(pts) else pts)
        yield view, Polygon([*(p - [0, below]), *(p + [0, above])[::-1]]), of


_made = None


def regions():
    global _made
    if _made is None:
        _made = _regions()
    return _made


def _regions():
    out = []
    add = lambda n, v, p, o="paint": out.append((n, v, p, o))
    for a, n in ((F.AX, "archF"), (-F.AX, "archB")):
        add(n, "side", arch(a, F.ARCH))
    for a in (F.AX, -F.AX):
        add("archF" if a > 0 else "archB", "under", box(0.52, a - F.ARCH, 1.2, a + F.ARCH))
    frames = [P(smooth(p, 3), 0.012) for p in S.get("frames") or o_["frames"]]
    add("dlo", "side", unary_union(frames))
    inner = unary_union([p.buffer(-0.012) for p in frames])
    for p in S.get("panes") or o_["panes"]:
        add("pane", "side", P(smooth(p, 3), 0.012).intersection(inner), "dlo")
    shield = P(smooth(over(S.get("shield") or O["front"]["shield"]), 3), 0.02)
    add("shield", "front", shield.buffer(0.010))
    add("shield", "top", cowl(shield.bounds[2] - 0.08))
    add("shieldGlass", "front", shield.buffer(-0.022), "shield")
    glass = P(smooth(over(S.get("glass") or O["back"]["glass"]), 3), 0.02)
    frame = S.get("glassframe") or O["back"].get("frame")
    add("glass", "back", P(smooth(over(frame), 3), 0.02).union(glass.buffer(0.01)) if frame else glass.buffer(0.028), ("paint", "dlo"))
    add("backGlass", "back", glass, "glass")
    for c in CUTS.values():
        of = c["of"]
        if c["how"] == "tail":
            s = shape_of(c)
            add(c["name"] + "Edge", c["view"], s, of)
            add(c["name"], c["view"], s.buffer(-c["rim"]), c["name"] + "Edge")
        else:
            add(c["name"], c["view"], shape_of(c), of)
    if F.TRUCK:
        x0, x1, z1 = S["well"]
        whole = P([(-0.05, x0), (z1, x0), (z1, x1), (-0.05, x1)], 0.03)
        rail = Polygon([(-0.05, F.END - 0.05), (z1 + 0.06, F.END - 0.05), (z1 + 0.06, x1 + 0.03), (-0.05, x1 + 0.03)])
        add("rail", "top", rail)
        add("well", "top", whole, "rail")
    for x, y in S.get("handles") or o_["handles"]:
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
    add(
        "belly",
        "wrap",
        Polygon([(-0.12, 0)] + [(a, float(F.sill(b)) + 0.010) for a, b in zip(ss, xs)] + [(L + 0.12, 0)]),
        tuple({"paint", *[c["name"] for c in CUTS.values() if c["how"] == "patch"]}),
    )
    if S.get("clad"):  # dark plastic round the wheels and along the lower edge
        wide = S["clad"]
        low = [Polygon(p) for p in S.get("low") or o_.get("low", [])]
        rings = [arch(a, F.ARCH + wide).intersection(box(-9, F.SILL, 9, 9)) for a in (F.AX, -F.AX)]
        add("clad", "side", unary_union(rings + low))
    if S.get("black"):  # the roof in black
        add("roof", "flank", Polygon(S["black"]), ("paint",))
        w, (x0, w0) = S.get("blackwide", 0.45), S.get("blackend", (F.heel, 0.45))  # narrower behind x0, where the pillars are painted
        add("roof", "top", box(-0.2, x0, w, F.foot - 0.35).union(box(-0.2, F.heel, w0, x0 + 0.01)))
    for name, view, pts, of in getattr(C, "after", lambda F: [])(F):
        add(name, view, pts if hasattr(pts, "geom_type") else Polygon(pts), of)
    ln = lambda pts, w=0.0022: LineString(curve(pts)).buffer(w, quad_segs=1, cap_style="flat")
    whole = ("paint", "clad") if S.get("clad") else "paint"
    for p in S.get("seams") or o_["seams"]:
        add("gap", "side", ln(p), whole)
    for view, pts, *w in S.get("gaps", []):
        add("gap", view, ln(pts(F) if callable(pts) else pts, *w), whole)
    return out

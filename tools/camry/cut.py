"""Cuts the skin into parts: openings with walls, floors and rolled edges. Everything as triangles with exact normals."""

import numpy as np, shapely, field as F
from field import s_of_z
from shapely.geometry import Polygon, LineString, box
from shapely import affinity

H = F.HALF


# ---- views: 3D -> 2D
def s_of_x(x, y):
    x = np.asarray(x, float)
    xx = F.warp(x, np.asarray(y, float))
    return np.interp(-xx, -F._c[:, 0], F._s)


def see(view, p):
    if view in ("side", "flank"):
        return p[:, [0, 1]]
    if view in ("top", "under"):
        return p[:, [2, 0]]
    if view in ("front", "back"):
        return p[:, [2, 1]]
    return np.stack([F.around(p)[1], p[:, 1]], 1)


def facing(view, c, n):
    if view == "side":
        return n[:, 2] > 0.25
    if view == "top":
        return (n[:, 1] > 0.25) & (c[:, 1] > np.where(c[:, 0] < 0, 0.85, 0.6))
    if view == "under":
        return (n[:, 1] < -0.2) & (c[:, 1] < 0.6)
    if view == "flank":
        return n[:, 2] > 0.03
    if view == "shield":
        return n[:, 0] > 0.2
    if view == "front":
        return (n[:, 0] > 0.15) & (c[:, 0] > 0.2) & (c[:, 1] > 0.93)
    if view == "back":
        return (n[:, 0] < -0.08) & (c[:, 0] < -1.0)
    return np.abs(n[:, 1]) < 0.93


def find(view, q):
    """The point of the surface at q of a view."""
    q = np.atleast_2d(np.asarray(q, float))
    n = len(q)
    if view == "side":
        p = np.stack([q[:, 0], q[:, 1], np.full(n, 1.0)], 1)
        d = np.tile([0, 0, 1.0], (n, 1))
    elif view == "top":
        p = np.stack([q[:, 1], np.full(n, 1.5), q[:, 0]], 1)
        d = np.tile([0, 1.0, 0], (n, 1))
    elif view == "front":
        p = np.stack([np.full(n, 1.6), q[:, 1], q[:, 0]], 1)
        d = np.tile([1.0, 0, 0], (n, 1))
    elif view == "back":
        p = np.stack([np.full(n, -2.6), q[:, 1], q[:, 0]], 1)
        d = np.tile([-1.0, 0, 0], (n, 1))
    else:
        i = np.clip(np.searchsorted(F._s, q[:, 0]), 0, len(F._s) - 1)
        c, nn = F._c[i], F._n[i]
        y = q[:, 1]
        lean = np.where(c[:, 0] > 0, F.nose(y) * F.ease(1.55, 2.35, c[:, 0]), F.tail(y) * F.ease(-1.55, -2.35, c[:, 0]))
        d = np.stack([nn[:, 0], 0 * y, nn[:, 1]], 1)
        p = np.stack([c[:, 0] + lean, y, c[:, 1]], 1) + d * 0.12
    for _ in range(60):  # walks in until it touches
        f = F.field(p)
        p = p - d * np.clip(f * 0.8, -0.02, 0.05)[:, None]
    return p


def rounded(pts, r=0.012, more=3):
    g = Polygon(pts).buffer(0)
    return g.buffer(-r, quad_segs=more).buffer(2 * r, quad_segs=more).buffer(-r, quad_segs=more).simplify(0.0008)


def smoothed(pts, n=4, corner=0.80):
    """A closed line bent round its slight corners, while sharp ones stay."""
    p = np.array(pts, float)
    out = []
    for i in range(len(p)):
        a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
        u, v = (b - a), (c - b)
        cs = (u @ v) / np.linalg.norm(u) / np.linalg.norm(v)
        if cs < corner:
            out.append(b)
            continue
        l = min(np.linalg.norm(u), np.linalg.norm(v)) * 0.45
        p0, p1 = b - u / np.linalg.norm(u) * l, b + v / np.linalg.norm(v) * l
        for t in np.linspace(0, 1, n + 1):
            out.append((1 - t) ** 2 * p0 + 2 * t * (1 - t) * b + t * t * p1)
    return out


class Skin:
    def __init__(s, v, f):
        s.tri = v[f]
        s.lab = np.full(len(f), "paint", object)

    def cut(s, name, view, poly, only="paint", edge_len=0.05):
        """Labels what lies within poly; triangles on its edge are divided along it."""
        poly = shapely.segmentize(poly, edge_len)
        shapely.prepare(poly)
        cand = np.flatnonzero(np.isin(s.lab, [only] if isinstance(only, str) else only))
        T = s.tri[cand]
        n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        n /= np.maximum(np.linalg.norm(n, axis=1), 1e-15)[:, None]
        ok = facing(view, T.mean(1), n)
        cand, T = cand[ok], T[ok]
        q = see(view, T.reshape(-1, 3)).reshape(-1, 3, 2)
        b = poly.bounds
        ok = (q[:, :, 0].min(1) < b[2]) & (q[:, :, 0].max(1) > b[0]) & (q[:, :, 1].min(1) < b[3]) & (q[:, :, 1].max(1) > b[1])
        cand, T, q = cand[ok], T[ok], q[ok]
        P = shapely.polygons(q)
        inside = shapely.contains(poly, P)
        cross = shapely.intersects(poly, P) & ~inside
        s.lab[cand[inside]] = name
        drop = []
        new = []
        lab = []
        for i in np.flatnonzero(cross):
            t = P[i]
            if t.area < 1e-10:
                continue
            a = t.intersection(poly)
            if a.area < 1e-9:
                continue
            o = t.difference(poly)
            M = np.linalg.inv(np.stack([q[i, 1] - q[i, 0], q[i, 2] - q[i, 0]], 1))
            sg = np.sign(np.linalg.det(M))
            for g, l in ((a, name), (o, only if isinstance(only, str) else s.lab[cand[i]])):
                for piece in getattr(g, "geoms", [g]):
                    if piece.geom_type != "Polygon" or piece.area < 1e-10:
                        continue
                    for k in shapely.constrained_delaunay_triangles(piece).geoms:
                        c = np.array(k.exterior.coords)[:3]
                        if ((c[1] - c[0])[0] * (c[2] - c[0])[1] - (c[1] - c[0])[1] * (c[2] - c[0])[0]) * sg < 0:
                            c = c[::-1]
                        w = (c - q[i, 0]) @ M.T
                        new.append(T[i, 0] + w[:, :1] * (T[i, 1] - T[i, 0]) + w[:, 1:] * (T[i, 2] - T[i, 0]))
                        lab.append(l)
            drop.append(cand[i])
        if drop:
            keep = np.ones(len(s.tri), bool)
            keep[drop] = False
            s.tri = np.concatenate([s.tri[keep], np.array(new)])
            s.lab = np.concatenate([s.lab[keep], np.array(lab, object)])

    def weld(s):
        v = s.tri.reshape(-1, 3)
        from_ = F.cKDTree(v)
        g = np.arange(len(v))
        pairs = from_.query_pairs(6e-5, output_type="ndarray")
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components

        _, g = connected_components(coo_matrix((np.ones(len(pairs)), pairs.T), shape=(len(v),) * 2), directed=False)
        first = np.full(g.max() + 1, -1)
        first[g[::-1]] = np.arange(len(v))[::-1]
        s.v = v[first]
        s.f = g.reshape(-1, 3)
        ok = (s.f[:, 0] != s.f[:, 1]) & (s.f[:, 1] != s.f[:, 2]) & (s.f[:, 0] != s.f[:, 2])
        s.f = s.f[ok]
        s.lab = s.lab[ok]
        s.heal()
        mid = np.abs(s.v[:, 2]) < 1e-4
        s.v[mid, 2] = 0
        s.v = F.settle(s.v, 3)
        s.n = F.normal(s.v)

    def heal(s, near=2.5e-4):
        """Where a corner of one triangle lies on the edge of another, that one is divided there too, so that no crack is left."""
        for turn in range(8):
            f = s.f
            e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
            t = np.tile(np.arange(len(f)), 3)
            w = np.repeat([2, 0, 1], len(f))
            _, i, c = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
            o = np.flatnonzero((c[i.reshape(-1)] == 1) & ~((np.abs(s.v[e[:, 0], 2]) < 1e-4) & (np.abs(s.v[e[:, 1], 2]) < 1e-4)))
            pts = np.unique(e[o])
            tree = F.cKDTree(s.v[pts])
            done = set()
            new = []
            lab = []
            drop = []
            for k in o:
                if t[k] in done:
                    continue
                a, b = e[k]
                A, B = s.v[a], s.v[b]
                d = B - A
                l = np.linalg.norm(d)
                q = pts[tree.query_ball_point((A + B) / 2, l / 2 + near)]
                q = q[(q != a) & (q != b)]
                if not len(q):
                    continue
                u = ((s.v[q] - A) @ d) / l**2
                off = np.linalg.norm(s.v[q] - A - u[:, None] * d, axis=1)
                m = (off < near) & (u * l > 1e-5) & ((1 - u) * l > 1e-5)
                q, u = q[m], u[m]
                third = f[t[k], w[k]]
                keep = q != third
                q, u = q[keep], u[keep]
                if not len(q):
                    continue
                chain = [a, *q[np.argsort(u)], b]
                done.add(t[k])
                drop.append(t[k])
                new += [(x, y, third) for x, y in zip(chain, chain[1:])]
                lab += [s.lab[t[k]]] * (len(chain) - 1)
            if turn == 0:
                print("open edges", len(o), end=" ")
            if not drop:
                break
            keep = np.ones(len(f), bool)
            keep[drop] = False
            s.f = np.concatenate([f[keep], np.array(new)])
            s.lab = np.concatenate([s.lab[keep], np.array(lab, object)])
        print("->", len(o))

    def rims(s, names):
        """The directed edges round a set of regions, and not along the middle of the car."""
        m = np.isin(s.lab, names)
        f = s.f[m]
        e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
        have = set(map(tuple, e))
        e = np.array([p for p in map(tuple, e) if p[::-1] not in have]).reshape(-1, 2)
        return e[~((s.v[e[:, 0], 2] < 1e-5) & (s.v[e[:, 1], 2] < 1e-5))]

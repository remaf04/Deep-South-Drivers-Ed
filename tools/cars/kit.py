import sys, time, numpy as np, json, shapely
import field as F, cut as K, parts as P
from math import pi

from where import CAR, D, HERE

T0 = time.time()
d = np.load(D + "cut.npz", allow_pickle=True)
v, f, n, lab = d["v"], d["f"], d["n"], d["lab"]
OUT = {}  # material -> list of (points[k,3,3], normals[k,3,3])


def put(mat, p, q):
    if len(p):
        OUT.setdefault(mat, []).append((np.asarray(p, float), np.asarray(q, float)))


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1), 1e-12)[..., None]


def sheet(mat, A, NA, flip=False, close=False):
    """A grid of points [i,j] as a surface."""
    A, NA = np.asarray(A, float), np.asarray(NA, float)
    if close:
        A = np.concatenate([A, A[:, :1]], 1)
        NA = np.concatenate([NA, NA[:, :1]], 1)
    a, b, c, e = (
        (slice(None, -1), slice(None, -1)),
        (slice(1, None), slice(None, -1)),
        (slice(1, None), slice(1, None)),
        (slice(None, -1), slice(1, None)),
    )
    t = lambda M: np.concatenate([np.stack([M[a], M[b], M[c]], 2).reshape(-1, 3, 3), np.stack([M[a], M[c], M[e]], 2).reshape(-1, 3, 3)])
    p, q = t(A), t(NA)
    g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    wrong = (g * q.mean(1)).sum(1) < 0
    p[wrong] = p[wrong][:, ::-1]
    q[wrong] = q[wrong][:, ::-1]
    ok = np.linalg.norm(g, axis=1) > 1e-10
    put(mat, p[ok], q[ok])


def region(mat, name, down=0.0):
    m = np.isin(lab, name if isinstance(name, list) else [name])
    put(mat, v[f[m]] - n[f[m]] * down, n[f[m]])


def rims(names, skip=(), only=()):
    m = np.isin(lab, names)
    g = f[m]
    e = np.concatenate([g[:, [0, 1]], g[:, [1, 2]], g[:, [2, 0]]])
    key = lambda q: q[:, 0] * 10**7 + q[:, 1]
    if skip or only:
        h = f[np.isin(lab, skip or only)]
        h = np.concatenate([h[:, [0, 1]], h[:, [1, 2]], h[:, [2, 0]]])
        e = e[np.isin(key(e), key(h[:, ::-1])) == bool(only)]
    e = e[~np.isin(key(e), key(e[:, ::-1]))]
    return e[~((v[e[:, 0], 2] < 1e-5) & (v[e[:, 1], 2] < 1e-5))]


def inward(e):
    """At each end of each edge: which way the opening lies, along the skin."""
    w = np.zeros_like(v)
    t = v[e[:, 1]] - v[e[:, 0]]
    for k in (0, 1):
        np.add.at(w, e[:, k], unit(np.cross(n[e[:, k]], unit(t))))
    w[v[:, 2] < 1e-5, 2] = 0
    return unit(w)


def walls(names, mat, deep, roll=0.004, steps=3, wall=None, to=None, skip=(), only=()):
    """A rolled edge round a region and its wall down to the floor."""
    e = rims(names, skip, only)
    w = inward(e)
    rows = []
    for t in np.linspace(0, pi / 2, steps):
        rows.append((v + w * roll * np.sin(t) - n * roll * (1 - np.cos(t)), unit(n * np.cos(t) + w * np.sin(t))))
    last = rows[-1]
    end = (last[0] - n * (deep - roll), last[1]) if to is None else (np.stack([last[0][:, 0], last[0][:, 1], np.full(len(v), to)], 1), last[1])
    for a, b, m in [(rows[i], rows[i + 1], mat) for i in range(steps - 1)] + ([(last, end, wall or mat)] if deep > roll or to is not None else []):
        p = np.stack([a[0][e[:, 0]], a[0][e[:, 1]], b[0][e[:, 1]], b[0][e[:, 0]]], 1)
        q = np.stack([a[1][e[:, 0]], a[1][e[:, 1]], b[1][e[:, 1]], b[1][e[:, 0]]], 1)
        P2 = np.concatenate([p[:, [0, 1, 2]], p[:, [0, 2, 3]]])
        Q = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        g = np.cross(P2[:, 1] - P2[:, 0], P2[:, 2] - P2[:, 0])
        bad = (g * Q.mean(1)).sum(1) < 0
        P2[bad] = P2[bad][:, ::-1]
        Q[bad] = Q[bad][:, ::-1]
        put(m, P2, Q)


def on(view, pts):
    p = K.find(view, pts)
    return p, F.normal(p)


def bar(mat, p, q, wide, high, round_=6, taper=0):
    """A bar with a rounded back along points p that stands on directions q."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    t = unit(np.gradient(p, axis=0))
    s = unit(np.cross(t, q))
    k = len(p)
    wide = np.broadcast_to(wide, k).copy()
    high = np.broadcast_to(high, k).copy()
    if taper:
        x = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        g = np.sqrt(np.clip(np.minimum(x, x[-1] - x) / taper, 0, 1))
        wide *= 0.25 + 0.75 * g
        high = high * (0.05 + 0.95 * g)
    a = np.linspace(0, pi, round_ + 1)
    c, z = np.cos(a), np.sin(a) ** 0.7
    A = p[:, None] + s[:, None] * (c[None, :, None] * wide[:, None, None] / 2) + q[:, None] * (z[None, :, None] * high[:, None, None])
    N = unit(s[:, None] * c[None, :, None] / wide[:, None, None] * 2 + q[:, None] * np.sin(a)[None, :, None] / np.maximum(high, 1e-4)[:, None, None])
    sheet(mat, A, N)
    for i, g in ((0, -1), (-1, 1)):
        m = A[i].mean(0)
        end = np.array([[m, A[i, j], A[i, j + 1]] for j in range(round_)])
        if (np.cross(end[:, 1] - end[:, 0], end[:, 2] - end[:, 0]) @ (t[i] * g)).sum() < 0:
            end = end[:, ::-1]
        put(mat, end, [[t[i] * g] * 3] * round_)


def line(view, pts, k):
    pts = np.array(pts, float)
    x = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    u = np.linspace(0, x[-1], k)
    return on(view, np.stack([np.interp(u, x, pts[:, i]) for i in (0, 1)], 1))


def blob(mat, at, size, pw=(0.55, 0.55), n1=12, n2=20, bend=None, keep=None):
    a = np.linspace(-pi / 2, pi / 2, n1 + 1)
    b = np.linspace(0, 2 * pi, n2, endpoint=False)
    g = lambda x, p: np.sign(x) * np.abs(x) ** p
    A, B = np.meshgrid(a, b, indexing="ij")
    u = np.stack([g(np.cos(A), pw[0]) * g(np.cos(B), pw[1]), g(np.sin(A), pw[0]), g(np.cos(A), pw[0]) * g(np.sin(B), pw[1])], -1)
    m = np.stack([g(np.cos(A), 2 - pw[0]) * g(np.cos(B), 2 - pw[1]), g(np.sin(A), 2 - pw[0]), g(np.cos(A), 2 - pw[0]) * g(np.sin(B), 2 - pw[1])], -1)
    q = u * size
    m = unit(m / np.array(size))
    if bend:
        q = bend(q)
    sheet(mat, q + at, m, close=True)


def turned(mat, prof, axis=2, at=(0, 0, 0), k=36, sharp=35):
    """A profile [(radius, along)] turned round an axis; corners sharper than so many degrees stay sharp."""
    r = np.array(prof, float)
    a = np.linspace(0, 2 * pi, k, endpoint=False)
    e = np.diff(r, axis=0)
    nn = unit(np.stack([e[:, 1], -e[:, 0]], 1))
    for i in range(len(e)):
        n0 = n1 = nn[i]
        if i and nn[i] @ nn[i - 1] > np.cos(np.radians(sharp)):
            n0 = unit(nn[i] + nn[i - 1])
        if i < len(e) - 1 and nn[i] @ nn[i + 1] > np.cos(np.radians(sharp)):
            n1 = unit(nn[i] + nn[i + 1])
        A = []
        N = []
        for (R, z), m in ((r[i], n0), (r[i + 1], n1)):
            c = [np.cos(a) * R, np.sin(a) * R, np.full(k, z)]
            w = [np.cos(a) * m[0], np.sin(a) * m[0], np.full(k, m[1])]
            o = {2: (0, 1, 2), 0: (2, 0, 1)}[axis]
            A.append(np.stack([c[j] for j in o], 1))
            N.append(np.stack([w[j] for j in o], 1))
        sheet(mat, np.array(A) + at, np.array(N), close=True)


def run(view, pts, mat, wide, high, deep=0, k=24, taper=0, seg=6):
    p, q = line(view, P.curve(pts), k)
    bar(mat, p - q * deep, q, wide, high, seg, taper)

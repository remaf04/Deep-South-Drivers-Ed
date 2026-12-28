# ---------------------------------------------------------------- how much of the sky each corner sees
def cat(o):
    return {m: (np.concatenate([a for a, _ in l]), unit(np.concatenate([b for _, b in l]))) for m, l in o.items() if l}


HALF, SINGLE, WHEEL, STILL = map(cat, (HALF, SINGLE, WHEEL, STILL))
SIDE = F.V["track"] / 2  # to the middle of a wheel
mir = lambda a: a[:, ::-1] * [1, 1, -1]
solid = []
[solid.extend([a, mir(a)]) for m, (a, _) in HALF.items() if m != "cover"]
[solid.append(a) for a, _ in SINGLE.values()]
wh = np.concatenate([a for a, _ in WHEEL.values()])
for x in (F.AX, -F.AX):
    b = wh + [x, R, SIDE]
    solid += [b, mir(b)]
gr = np.array([[[-9, 0, -9], [-9, 0, 9], [9, 0, 9]], [[-9, 0, -9], [9, 0, 9], [9, 0, -9]]], float)
T = np.concatenate(solid + [gr])
print(
    "whole car",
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


def ao(p, q, reach=0.55, out=0.0025):
    p, q = p.reshape(-1, 3), q.reshape(-1, 3)
    key = np.round(np.c_[p * 1e4, q * 50])
    _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    p, q = p[fi], q[fi]
    h = np.where(np.abs(q[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]])
    a = unit(np.cross(h, q))
    b = np.cross(q, a)
    d = (DIR[None, :, 0:1] * a[:, None] + DIR[None, :, 1:2] * b[:, None] + DIR[None, :, 2:] * q[:, None]).reshape(-1, 3)
    o = np.repeat(p + q * out, len(DIR), 0)
    hit = I.intersects_first(o, d)
    t = np.full(len(o), 9.0)
    ok = hit >= 0
    tr = T[hit[ok]]
    m = np.cross(tr[:, 1] - tr[:, 0], tr[:, 2] - tr[:, 0])
    t[ok] = ((tr[:, 0] - o[ok]) * m).sum(1) / ((d[ok] * m).sum(1) + 1e-15)
    k = 1 - np.clip(1 - t / reach, 0, 1) ** 1.0 * (t < reach)
    return k.reshape(-1, len(DIR)).mean(1)[inv.reshape(-1)].reshape(-1, 3)


SOFT = ("paint", *getattr(F, "S", {}).get("soft", ()))


def shaded(o, at=(0, 0, 0)):
    # paint looks from 16 mm out: under a thin trim, single corners would darken whole panels
    return {m: (a, b, ao(a + at, b, out=0.016 if m in SOFT else 0.0025)) for m, (a, b) in o.items()}


HALF, SINGLE, WHEEL, STILL = shaded(HALF), shaded(SINGLE), shaded(WHEEL, (F.AX, R, SIDE)), shaded(STILL, (F.AX, R, SIDE))

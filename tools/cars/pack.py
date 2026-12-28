import sys

from where import HERE

exec(open(HERE + "kit.py").read())
import pickle

# ---------------------------------------------------------------- the file. color, finish, part of the vehicle
M = json.loads(open(HERE + "colors.json").read())
M.update(getattr(F.C, "TONES", {}))  # colors of this car alone
names = list(M)
STEPS = 12000 if F.TIP < 2.7 else 11000  # in a metre: whole numbers up to 32767


def pack(o):
    p = np.concatenate([a for a, _, _ in o.values()]).reshape(-1, 3)
    q = np.concatenate([b for _, b, _ in o.values()]).reshape(-1, 3)
    s = np.concatenate([c for _, _, c in o.values()]).reshape(-1)
    m = np.concatenate([np.full(len(a) * 3, names.index(k)) for k, (a, _, _) in o.items()])
    P_ = np.round(p * STEPS).astype(np.int16)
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


def fit(look, o):
    """Exactly the length, width and height that vehicles.config.js gives: a matter of millimetres."""
    body = [g for nm in ("half", "single") for g in o.get(nm, {}).values()]
    p = np.concatenate([a.reshape(-1, 3) for a, _, _ in body])
    mirror = (p[:, 2] > F.HALF - 0.019) & (p[:, 1] > F.CABIN[2] - 0.03)
    b = p[~mirror]
    lo, hi = b.min(0), b.max(0)
    L_ = F.TIP
    kx = 2 * L_ / (hi[0] - lo[0])
    mx = (hi[0] + lo[0]) / 2
    if look == "fine":  # the skin alone, without handles and steps
        hi[2] = np.load(D + "cut.npz")["v"][:, 2].max()
    kz = F.HALF / hi[2]
    ky = F.V["height"] / hi[1] if look == "fine" else 1
    print(look, "was", [round(float(x), 3) for x in (hi[0] - lo[0], 2 * hi[2], hi[1])], "scaled by", round(kx, 4), round(kz, 4), round(ky, 4))
    for a, _, _ in body:
        a[..., 0] = (a[..., 0] - mx) * kx
        a[..., 2] *= kz
        a[..., 1] *= 1 + (ky - 1) * np.clip((a[..., 1] - F.CABIN[2] + 0.01) / 0.5, 0, 1)


buf = b""
index = {}
for look, o in pickle.load(open(D + "fine.pkl", "rb")) + pickle.load(open(D + "far.pkl", "rb")):
    index[look] = []
    fit(look, o)
    for nm, g in o.items():
        if not g:
            continue
        p, q, m, s, t = pack(g)
        d_ = lambda a: np.diff(a, axis=0, prepend=a[:1] * 0).astype(a.dtype)
        buf += d_(p).tobytes() + d_(q).tobytes() + d_(t.reshape(-1)).tobytes() + m.tobytes() + s.tobytes()
        index[look].append((nm, len(p), len(t)))
print(index, len(buf), "bytes")
open(D + "body.bin", "wb").write(buf)
json.dump(dict(index=index, M=M, steps=STEPS, cabin=F.CABIN), open(D + "index.json", "w"))

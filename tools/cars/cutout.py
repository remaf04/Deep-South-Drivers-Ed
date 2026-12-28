import sys, time, subprocess, numpy as np

from where import D, HERE
import field as F, cut as K, parts as P

SOFT = dict(
    roof=0.45,
    dlo=0.4,
    shield=0.4,
    glass=0.4,
    pane=0.4,
    shieldGlass=0.4,
    backGlass=0.4,
    belly=0.06,
    chin=0.3,
    archF=0.03,
    archB=0.03,
    mouth=0.1,
    wing=0.1,
    intake=0.1,
    upper=0.1,
    outlet=0.1,
    frame=0.6,
    head=0.3,
    gap=0.3,
)


def simplify(v, f, lab, want, weight, err, key="a", keep=None):
    names, li = np.unique(lab.astype(str), return_inverse=True)
    k = f.reshape(-1).astype(np.int64) * len(names) + np.repeat(li, 3)
    u, inv = np.unique(k, return_inverse=True)
    vi = u // len(names)
    p = v[vi].astype(np.float32)
    n = (F.normal(v)[vi] * np.array([SOFT.get(str(x), 1) for x in names])[u % len(names)][:, None]).astype(np.float32)
    g = inv.reshape(-1).astype(np.uint32)
    lk = np.zeros(len(u), np.uint8)
    if keep is not None:  # corners that stay: whichever border point lies nearest to each
        _, b, c = np.unique(vi, return_index=True, return_counts=True)
        two = np.isin(vi, vi[b[c > 1]])
        w = np.where(two)[0]
        for q in keep:
            k = w[((p[w] - q) ** 2).sum(1).argmin()]
            lk[vi == vi[k]] = 1
    open(D + f"s{key}.bin", "wb").write(np.array([len(u), len(f)], np.uint32).tobytes() + p.tobytes() + n.tobytes() + g.tobytes() + lk.tobytes())
    print(
        subprocess.run(
            ["node", HERE + "simplify.mjs", D + f"s{key}.bin", D + f"r{key}.bin", str(want), str(weight), str(err)], stdout=subprocess.PIPE, text=True, check=True
        ).stdout.strip()
    )
    q = np.fromfile(D + f"r{key}.bin", np.uint32).reshape(-1, 3)
    return vi[q].astype(int), names[(u % len(names))[q[:, 0]]]


def tidy(s, least=4e-4, kinds=("paint", "roof", "glass", "dlo", "shield", "backGlass", "pane", "shieldGlass")):
    """Crumbs that the cuts left behind go to whatever lies round them."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components as cc

    lab = s.lab.astype(object)
    f = s.f
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    t = np.tile(np.arange(len(f)), 3)
    k = e[:, 0].astype(np.int64) * len(s.v) + e[:, 1]
    o = np.argsort(k, kind="stable")
    m = k[o][1:] == k[o][:-1]
    a, b = t[o][:-1][m], t[o][1:][m]
    area = np.linalg.norm(np.cross(s.v[f[:, 1]] - s.v[f[:, 0]], s.v[f[:, 2]] - s.v[f[:, 0]]), axis=1) / 2
    for _ in range(3):
        same = lab[a] == lab[b]
        _, c = cc(coo_matrix((np.ones(same.sum()), (a[same], b[same])), shape=(len(f),) * 2), False)
        w = np.bincount(c, area)
        small = (w[c] < least) & np.isin(lab, kinds)
        n_ = 0
        for x, y in ((a, b), (b, a)):
            q = small[x] & ~small[y] & np.isin(lab[y], kinds)
            n_ += q.sum()
            new = lab.copy()
            new[x[q]] = lab[y[q]]
            put = dict(zip(c[x[q]], lab[y[q]]))
            hit = small & np.isin(c, list(put))
            lab[hit] = [put[i] for i in c[hit]]
            small = small & ~hit
        print("crumbs", n_)
        if not n_:
            break
    s.lab = lab.astype(str)


if __name__ == "__main__":
    t = time.time()
    d = np.load(D + "skin.npz")
    v, f = d["v"], d["f"]
    f, _ = simplify(v, f, np.full(len(f), "x"), 60000, 0.01, 0.0008, "0")
    print(len(f), round(time.time() - t, 1))
    s = K.Skin(v, f)
    for name, view, poly, only in P.regions():
        s.cut(name, view, poly, only)
    for view, poly, of in getattr(P, "folds", list)():
        s.cut("fold" if of == "paint" else "fold " + of, view, poly, of)
    s.weld()
    tidy(s)
    c = s.v[s.f].mean(1)
    lo = (s.lab == "paint") & (s.v[s.f][:, :, 1].max(1) < 0.30) & (s.n[s.f][:, :, 1].mean(1) < -0.9)
    s.lab[lo] = "belly"
    np.savez(D + "whole.npz", v=s.v, f=s.f, n=s.n, lab=s.lab.astype(str))
    print("cut", len(s.f), round(time.time() - t, 1))
    g, l = simplify(s.v, s.f, s.lab, F.MANY, F.KEEP, 0.004, "1")
    l = np.array([x[5:] or "paint" if x.startswith("fold") else x for x in l.astype(str)])
    us = np.unique(g)
    r = np.full(len(s.v), -1)
    r[us] = np.arange(len(us))
    v = s.v[us]
    g = r[g]
    n = s.n[us]
    u, ct = np.unique(l, return_counts=True)
    print(dict(zip(u.tolist(), ct.tolist())), round(time.time() - t, 1))
    np.savez(D + "cut.npz", v=v, f=g, n=n, lab=l)
    C = dict(
        paint=(0.06, 0.13, 0.25),
        pane=(0.10, 0.12, 0.13),
        shieldGlass=(0.10, 0.12, 0.13),
        backGlass=(0.10, 0.12, 0.13),
        head=(0.6, 0.6, 0.5),
        tail=(0.4, 0.01, 0.01),
        tailClear=(0.4, 0.4, 0.4),
        red=(0.5, 0, 0),
        plate=(0.6, 0.6, 0.6),
    )
    col = np.array([C.get(x, (0.012, 0.012, 0.013)) for x in l])
    np.savez(D + "seen.npz", v=v[g].reshape(-1, 3), f=np.arange(len(g) * 3).reshape(-1, 3), n=n[g].reshape(-1, 3), c=np.repeat(col, 3, 0))

import os

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
import sys, time, numpy as np
import field as F
from where import D
from skimage.measure import marching_cubes
from concurrent.futures import ProcessPoolExecutor


def part(p):
    return F.field(p).astype(np.float32)


def spread(pool, p):
    return np.concatenate(list(pool.map(part, np.array_split(p, 16))))


def skin(h=0.010, B=8):
    size, low = F.BOX  # the space that the volume lies in: its length, height and half width; its lowest corner
    n = np.array([int(a / h) // B * B + B for a in size])
    o = np.array([*low, -h])
    with ProcessPoolExecutor(4) as pool:
        c = np.stack(np.meshgrid(*[np.arange(k // B) for k in n], indexing="ij"), -1).reshape(-1, 3)
        far = spread(pool, o + (c * B + B / 2) * h)
        near = np.abs(far) < h * B * 1.15
        G = np.repeat(np.repeat(np.repeat(far.reshape(n // B), B, 0), B, 1), B, 2)
        k = np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing="ij"), -1).reshape(-1, 3)
        ix = (c[near][:, None] * B + k[None]).reshape(-1, 3)
        val = spread(pool, o + ix * h)
        G[ix[:, 0], ix[:, 1], ix[:, 2]] = val
    v, f, _, _ = marching_cubes(G, 0, spacing=(h,) * 3, gradient_direction="ascent")
    v += o
    f = f[(v[f][:, :, 2] >= -1e-6).all(1)]
    us = np.unique(f)
    r = np.full(len(v), -1)
    r[us] = np.arange(len(us))
    v = v[us]
    f = r[f][:, ::-1]
    v[np.abs(v[:, 2]) < 1e-4, 2] = 0
    return F.settle(v, 3), f, len(ix)


if __name__ == "__main__":
    t = time.time()
    v, f, k = skin(float(sys.argv[1]) if len(sys.argv) > 1 else 0.010)
    print(len(v), len(f), k, round(time.time() - t, 1), "s", v.min(0).round(3), v.max(0).round(3))
    np.savez(D + "skin.npz", v=v, f=f)

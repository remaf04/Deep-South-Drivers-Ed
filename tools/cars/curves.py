"""Smooth lines through measured points, soft corners, and distances to outlines."""

import numpy as np
from scipy.interpolate import PchipInterpolator, make_smoothing_spline


def line(pts, lam=None):
    """y of x along a line through points; lam: how much it may leave them to run smoothly."""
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

"""What the descriptions in cars/ are written with: one entry for each place that is cut out of a skin, and what comes of it."""


def hole(
    name, pts, floor="matte", deep=0.04, edge="paint", wall="matte", of="paint", base=0.0, roll=0.004, r=0.008, far="dark", spare=False, view="wrap"
):
    """An opening with a rolled edge, walls and a floor. base: how far back the part lies that it is cut out of; far: its color from afar."""
    return dict(
        name=name,
        pts=pts,
        how="hole",
        floor=floor,
        deep=deep,
        edge=edge,
        wall=wall,
        of=of,
        base=base,
        roll=roll,
        r=r,
        far=far,
        spare=spare,
        view=view,
    )


def patch(name, pts, mat, of="paint", base=0.0, r=0.006, far=None, spare=False, view="wrap", up=0.0):
    """A piece of the skin in another material, flush with it, or up a little proud of it."""
    return dict(name=name, pts=pts, how="patch", mat=mat, of=of, base=base, r=r, far=far, spare=spare, view=view, up=up)


def headlamp(pts, name="head", r=0.006, of="paint", deep=0.042, edge="paint"):
    """A dark housing under a clear cover."""
    return dict(name=name, pts=pts, how="head", of=of, r=r, view="wrap", far="head", spare=True, base=0.0, deep=deep, edge=edge)


def taillamp(pts, name="tail", r=0.006, of="paint", rim=0.005, view="wrap"):
    """Red glass with a dark rim."""
    return dict(name=name, pts=pts, how="tail", of=of, r=r, view=view, far="tail", spare=True, base=0.0, rim=rim)


def clear(name, pts, mat="smoke", of="tail", r=0.004, deep=0.012):
    """A clear or dark window in a tail lamp."""
    return dict(name=name, pts=pts, how="clear", mat=mat, of=of, r=r, view="wrap", far=None, spare=False, base=0.0, deep=deep)


def light(mat, pts, wide, high=0.006, deep=0.02, k=10, taper=0.01, far=False, view="wrap"):
    """A bar of light in a lamp, or of any material on the skin. far: seen from 45 m too."""
    return dict(mat=mat, pts=pts, wide=wide, high=high, deep=deep, k=k, taper=taper, far=far, view=view)

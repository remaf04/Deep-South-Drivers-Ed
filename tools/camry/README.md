# The Toyota Camry's body

These scripts make `src/sculpted.camry.js`. The game doesn't need them: run them only to change the car.

## Run it

You need Python 3.11 or newer and Node.

```sh
python3 -m pip install numpy scipy shapely scikit-image trimesh embreex
npm install --no-save meshoptimizer
tools/camry/build.sh
npm test
```

It takes about a minute. Set `PYTHON` to use another Python. What it needs on the way goes into `tools/camry/made`, which Git ignores.

## What is where

| File | What it does |
|---|---|
| `measures.mjs` | Takes the car's size and outlines from the game |
| `field.py` | The body as one smooth volume: change creases, bumpers and the roofline here |
| `mesh.py` | Turns the volume into a skin |
| `parts.py` | Outlines of everything cut out of the skin: windows, lamps, grilles, gaps |
| `cut.py`, `cutout.py`, `simplify.mjs` | Cut it, close the cracks and leave fewer triangles |
| `details.py`, `kit.py` | Grilles, lamps, pipes, mirrors, fin and wheels, for up close |
| `far.py` | The two lighter looks, from 45 m and from 80 m |
| `sky.py` | How dark each corner is |
| `colors.json` | Colors, finishes, and which part of the car each belongs to |
| `pack.py`, `emit.py` | Fit it to the exact size and write the file |

The shape comes from measured outlines only. No part of another artist's model is in it.

# The bodies of the ten cars

These scripts make `src/sculpted/*.js`, one file for each vehicle. The game doesn't need them: run them only to change a car.

## Run it

You need Python 3.11 or newer and Node.

```sh
python3 -m pip install numpy scipy shapely scikit-image trimesh embreex
npm install --no-save meshoptimizer
tools/cars/build.sh honda-civic      # one car or several; without a name, all ten
npm test
```

It takes about a minute for each car. Set `PYTHON` to use another Python. What it needs on the way goes into `tools/cars/made`, which Git ignores.

## What is where

| File | What it does |
|---|---|
| `measures.mjs` | Takes a car's size and outlines from the game |
| `cars/*.py` | What is special about each car: its lines, folds, lamps, grille, wheels and trim |
| `any/` | How any of the nine cars is made from those: `field.py` the body as one smooth volume, `parts.py` what is cut out of it, `details.py` what is added up close, `far.py` the two lighter looks |
| `camry/` | The same four for the Toyota Camry, which came first and is written out in full |
| `words.py`, `curves.py` | The words the descriptions use, such as `hole`, `patch` and `headlamp`, and smooth lines through points |
| `mesh.py` | Turns the volume into a skin |
| `cutout.py`, `cut.py`, `simplify.mjs` | Cut the openings, close the cracks and leave fewer triangles |
| `kit.py` | Bars, nets, tubes, walls and wheels for `details.py` |
| `sky.py` | How dark each corner is |
| `colors.json` | Colors, finishes, and which part of the car each belongs to |
| `pack.py`, `emit.py` | Fit it to the exact size and write the file |

## Change a car

Everything is in metres. `x` runs forward from the middle between the axles, `y` up from the road and `z` out to the right. Only the right half is described.

A description in `cars/` has these parts:

- `SHAPE`: the lines of the body, listed below
- `HOOD`: folds in the hood, each with its outline, height and softness
- `WHEEL`: the spokes. `twin` and `spread` set two side by side, `fork` parts one in two on its way out, `hub` is a broad face in the middle, `ring` is where the nuts sit
- `TONES`: colors for this car alone, if any, written like those in `colors.json`
- `relief(F, s, y, x)`: what is pressed into the front, the sides and the tail
- `cuts(F)`: openings and patches of another color. Put what lies inside another after it
- `lights(F)`: strips of light
- `dress(G)`: slats, nets, lenses, trim and pipes

`F.front(z, y)`, `F.back(z, y)` and `F.flank(x, y)` say where on the body a point is.

`SHAPE` needs these:

| Key | What it is |
|---|---|
| `foot`, `heel` | Where the windshield and the back glass begin |
| `belt`, `eaves` | Height of the foot of the windows and of the roof's edge |
| `door` | Where the front door ends |
| `crest`, `taper` | The line along the flank above which it leans in, and how much narrower the cabin gets along the car |
| `nose`, `tail` | The front and the tail as seen from the side |
| `well`, `rear`, `back`, `shelf` | Pickups only: the bed, and the cab's rear wall |

These are optional; without them, the measured outlines or a usual value are used:

| Key | What it is |
|---|---|
| `clad`, `low`, `skirt` | Dark plastic round the wheels and along the lower edge |
| `black`, `blackwide`, `blackend`, `blackmirror` | A black roof, how far it reaches, and black mirrors |
| `spoiler` | Its outline from the side, half its width, and how much it is swept |
| `duck` | How much the trunk's edge turns up |
| `gaps`, `seams` | Thin gaps between panels |
| `panes`, `frames`, `shield`, `glass`, `glassframe`, `handles` | Windows and door handles, in place of the measured ones |
| `press`, `hoodfade` | How softly panels are pressed, and how much the hood's folds fade toward the nose |
| `mirror`, `mirrorsize`, `inner`, `floor` | Mirrors, wheel houses, and the floor of the bed |
| `many`, `spare` | Triangles of the skin up close and at 80 m |
| `keep` | How much the shading counts when triangles are taken away |
| `folds` | Lines that edges of triangles follow, so that highlights run straight: along the flank, or with a view and the name of a part, on that part |
| `lipfolds` | The same round the lips over the wheels: from where to where outside the opening |
| `soft` | Materials besides the paint that thin trim must not darken |
| `tuck` | From where below the belt the cabin stops growing wider, so that its foot does not show in the doors |

The rest, such as `lip`, `slant`, `crown` or `steep`, are explained where `any/field.py` reads them.

The shapes come from measured outlines only. No part of another artist's model is in them.

#!/bin/sh
# Makes src/sculpted.camry.js anew, in about a minute. See README.md for what it needs.
set -e
cd "$(dirname "$0")"
python=${PYTHON:-python3}
node measures.mjs
$python mesh.py          # the body as one fine skin
$python cutout.py 6170 .3 # windows, lamps, grilles and gaps cut out of it, and fewer triangles
$python details.py &     # everything on it, for up close
details=$!
$python far.py           # the two lighter looks
wait $details
$python pack.py
$python emit.py

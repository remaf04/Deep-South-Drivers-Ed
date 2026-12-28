#!/bin/sh
# Makes the bodies of the cars named, or of all ten, anew: about a minute each. See README.md for what it needs.
set -e
cd "$(dirname "$0")"
python=${PYTHON:-python3}
for CAR in ${@:-toyota-camry honda-civic honda-accord toyota-corolla toyota-rav4 honda-cr-v chevrolet-equinox ford-f150 chevrolet-silverado-1500 ram-1500}; do
  export CAR
  echo "== $CAR"
  case $CAR in toyota-camry) own=camry ;; *) own=any ;; esac
  export PYTHONPATH="$PWD/$own:$PWD"
  node measures.mjs "$CAR"
  $python mesh.py          # the body as one fine skin
  $python cutout.py        # windows, lamps, grilles and gaps cut out of it, and fewer triangles
  $python $own/details.py &     # everything on it, for up close
  details=$!
  $python $own/far.py           # the two lighter looks
  wait $details
  $python pack.py
  $python emit.py
done

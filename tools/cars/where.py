"""Which car is being made, and where its files are."""

import os

CAR = os.environ.get("CAR", "toyota-camry")
HERE = os.path.dirname(os.path.abspath(__file__)) + "/"
D = HERE + "made/" + CAR + "/"  # what is needed on the way; Git ignores it

"""Writes src/sculpted/<id>.js."""

import base64, json
from where import CAR, D, HERE

i = json.load(open(D + "index.json"))
q = lambda v: json.dumps(v).replace('"', "'")
rows = lambda o: "".join(f"    {k}: {q(v)},\n" for k, v in o.items())
data = base64.b64encode(open(D + "body.bin", "rb").read()).decode()
s = f"""// A sculpted body: numbers only, written by tools/cars, not by hand. ../sculpted.js says how to read them.
export const BODY = {{
  steps: {i["steps"]},
  cabin: {q(i["cabin"])},
  tones: {{
{rows(i["M"])}  }},
  /** Pieces in the data, for each of LOOKS: name, corners, triangles. */
  looks: {{
{rows(i["index"])}  }},
  data: '{data}',
}};
"""
open(HERE + f"../../src/sculpted/{CAR}.js", "w").write(s)
print(CAR, len(s), "bytes")

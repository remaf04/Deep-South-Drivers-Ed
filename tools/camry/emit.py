import json, base64

HERE = __file__.rsplit("/", 1)[0] + "/"
D = HERE + "made/"
i = json.load(open(D + "camry-index.json"))
b = base64.b64encode(open(D + "camry.bin", "rb").read()).decode()
q = lambda v: json.dumps(v).replace('"', "'")
s = (
    "// The sculpted Toyota Camry: numbers only, written by a tool, not by hand. sculpted.js says how to read them.\nexport const CAMRY = {\n  cabin: [-0.25, 1.45, 0.96],\n  tones: {\n"
    + "".join(f"    {k}: {q(v)},\n" for k, v in i["M"].items())
    + "  },\n  /** Pieces in the data, for each of LOOKS: name, corners, triangles. */\n  looks: {\n"
    + "".join(f"    {k}: {q(v)},\n" for k, v in i["index"].items())
    + "  },\n  data: '"
    + b
    + "',\n};\n"
)
open(HERE + "../../src/sculpted.camry.js", "w").write(s)
print(len(s))

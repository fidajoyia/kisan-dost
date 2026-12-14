import sys, json, numpy as np
from PIL import Image
from lw import *
onnx_path, lab_path = sys.argv[1], sys.argv[2]; L = json.load(open(lab_path, encoding="utf-8")); labels, guard = L["labels"], L.get("guard")
s = feature_session(onnx_path, "diag_feat.onnx")
for p in sys.argv[3:]:
    im = Image.open(p).convert("RGB"); r = run(s, views(im)); pr = r["probs"].mean(0); sim = float(r["sim"].max())
    top, cls = shares(pr, labels)
    print(p.split("\\")[-1].split("/")[-1], "| decision", decide(pr, sim, labels, guard), "| sim %.3f guard %s" % (sim, guard))
    print("   crops", [(c, round(float(v), 3)) for c, v in top]); print("   classes", cls)

# Shared helpers: the app's 3 views, the v7 feature extractor (backbone output), and the app's decision rule.
import json, numpy as np, onnx, onnxruntime as ort
from PIL import Image, ImageStat
MEAN, STD = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)
CROP_SURE, DISEASE_SURE = 0.3, 0.6

def tensor(im): return ((np.asarray(im, np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)
def centre(im):
    w, h = im.size; k = 256 / min(w, h); W, H = max(224, round(w * k)), max(224, round(h * k)); r = im.resize((W, H), Image.BILINEAR)
    x, y = (W - 224) // 2, (H - 224) // 2; return r.crop((x, y, x + 224, y + 224))
def fit(im):
    w, h = im.size; f = 224 / max(w, h); fw, fh = max(1, round(w * f)), max(1, round(h * f))
    bg = Image.new("RGB", (224, 224), tuple(int(c) for c in ImageStat.Stat(im).mean)); bg.paste(im.resize((fw, fh), Image.BILINEAR), ((224 - fw) // 2, (224 - fh) // 2)); return bg
def views(im):
    c = centre(im); return [c, fit(im), c.transpose(Image.FLIP_LEFT_RIGHT)]

def feature_session(onnx_path, out="feat.onnx"):
    m = onnx.load(onnx_path); vi = onnx.helper.make_tensor_value_info("/Concat_output_0", onnx.TensorProto.FLOAT, ["n", 768])
    m.graph.output.append(vi); onnx.save(m, out)
    so = ort.SessionOptions(); so.intra_op_num_threads = 8
    return ort.InferenceSession(out, so, providers=["CPUExecutionProvider"])

def run(sess, ims):
    names = [o.name for o in sess.get_outputs()]; res = {n: [] for n in names}
    for v in ims:
        for n, o in zip(names, sess.run(None, {"pixel_values": tensor(v)[None].astype(np.float32)})): res[n].append(o.reshape(-1))
    return {n: np.stack(v) for n, v in res.items()}

def decide(probs, sim, labels, guard):
    o = labels.index("other")
    if probs[o] >= 0.5 or (guard is not None and sim < guard): return ("notcrop", None, None, None)
    rest = 1 - probs[o]; cp = {}
    for i, l in enumerate(labels):
        if i != o: c = l.split("|")[0]; cp[c] = cp.get(c, 0) + probs[i] / rest
    crop = max(cp, key=cp.get)
    if cp[crop] < CROP_SURE: return ("retake", crop, cp[crop], None)
    mine = [i for i, l in enumerate(labels) if l.startswith(crop + "|")]; b = max(mine, key=lambda i: probs[i])
    return ("answer", crop, cp[crop], labels[b] if probs[b] / sum(probs[i] for i in mine) >= DISEASE_SURE or labels[b].endswith("_plant") else labels[b] + " (weak)")

def shares(probs, labels, k=5):
    o = labels.index("other"); cp = {}
    for i, l in enumerate(labels):
        c = l.split("|")[0] if i != o else "other"; cp[c] = cp.get(c, 0) + probs[i]
    top = sorted(cp.items(), key=lambda x: -x[1])[:k]; cls = sorted(range(len(labels)), key=lambda i: -probs[i])[:k]
    return top, [(labels[i], round(float(probs[i]), 3)) for i in cls]

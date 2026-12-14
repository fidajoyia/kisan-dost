# Featurize photos with the LIVE v7 model (exact phone backbone): per photo the app's 3 views (+A random field-style views).
# Saves feats [N,V,768], probs [N,V,180] (v7's own answer = teacher), sim [N,V].
#   python featurize.py out.npz A manifest1.json [manifest2.json ...]
import sys, os, json, math, io, random, numpy as np, multiprocessing as mp
from PIL import Image, ImageEnhance, ImageFilter

def augment(im, rng):
    if rng.random() < 0.5: im = im.rotate(rng.uniform(-25, 25), resample=Image.BILINEAR, fillcolor=tuple(int(c) for c in np.asarray(im).reshape(-1, 3).mean(0)))
    w, h = im.size
    for _ in range(10):
        a = rng.uniform(0.35, 1.0) * w * h; r = math.exp(rng.uniform(math.log(3 / 4), math.log(4 / 3)))
        cw, ch = int(round(math.sqrt(a * r))), int(round(math.sqrt(a / r)))
        if cw <= w and ch <= h: x0, y0 = rng.randint(0, w - cw), rng.randint(0, h - ch); im = im.crop((x0, y0, x0 + cw, y0 + ch)); break
    im = im.resize((224, 224), Image.BILINEAR)
    if rng.random() < 0.5: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    im = ImageEnhance.Brightness(im).enhance(rng.uniform(0.7, 1.3)); im = ImageEnhance.Contrast(im).enhance(rng.uniform(0.75, 1.25)); im = ImageEnhance.Color(im).enhance(rng.uniform(0.75, 1.25))
    if rng.random() < 0.2: im = im.filter(ImageFilter.GaussianBlur(rng.uniform(0.3, 1.2)))
    if rng.random() < 0.3:
        b = io.BytesIO(); im.save(b, "JPEG", quality=rng.randint(40, 90)); im = Image.open(io.BytesIO(b.getvalue())).convert("RGB")
    return im

S = None
def init():
    global S
    import onnxruntime as ort
    so = ort.SessionOptions(); so.intra_op_num_threads = 2; so.inter_op_num_threads = 1
    S = ort.InferenceSession("feat_v7.onnx", so, providers=["CPUExecutionProvider"])

def work(job):
    from lw import views, tensor
    path, A, seed = job
    try: im = Image.open(path).convert("RGB")
    except Exception: return None
    rng = random.Random(seed); vs = views(im) + [augment(im, rng) for _ in range(A)]
    F, P, M = [], [], []
    for v in vs:
        p, s, f = S.run(["probs", "sim", "/Concat_output_0"], {"pixel_values": tensor(v)[None].astype(np.float32)})
        F.append(f.reshape(-1)); P.append(p.reshape(-1)); M.append(float(np.asarray(s).reshape(-1)[0]))
    return path, np.array(F, np.float16), np.array(P, np.float32), np.array(M, np.float32)

if __name__ == "__main__":
    out, A = sys.argv[1], int(sys.argv[2]); man = []
    for f in sys.argv[3:]: man += json.load(open(f))
    if not os.path.exists("feat_v7.onnx"):
        from lw import feature_session; feature_session("kisan-leaf-v7.onnx", "feat_v7.onnx")
    seen = set(); man = [m for m in man if not (m["path"] in seen or seen.add(m["path"])) and os.path.exists(m["path"])]
    lab = {m["path"]: m["label"] for m in man}; ds = {m["path"]: m.get("ds", "") for m in man}
    jobs = [(m["path"], A, i) for i, m in enumerate(man)]; R = []
    with mp.Pool(6, initializer=init) as pool:
        for k, r in enumerate(pool.imap(work, jobs, chunksize=4)):
            if r: R.append(r)
            if k % 500 == 0: print(out, k, len(jobs), flush=True)
    P = [r[0] for r in R]
    np.savez(out, paths=np.array(P), labels=np.array([lab[p] for p in P]), ds=np.array([ds[p] for p in P]),
             feats=np.stack([r[1] for r in R]), probs=np.stack([r[2] for r in R]), sim=np.stack([r[3] for r in R]))
    print("DONE", out, len(P), flush=True)

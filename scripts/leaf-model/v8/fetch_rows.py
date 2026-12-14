# Fetch rows of Hugging Face image datasets through the datasets-server /rows API (no whole parquet download).
# usage: python fetch_rows.py spec.json manifest.json   (resumable; images shrunk to 256 px short side)
import io, json, os, sys, time, random, urllib.request, urllib.parse, concurrent.futures as cf, collections
from PIL import Image
UA = {"User-Agent": "agrismart-train"}

def get(url, timeout=120, tries=5):
    for a in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()
        except Exception:
            if a == tries - 1: raise
            time.sleep(3 + 5 * a)

def save(job):
    url, dst = job
    if os.path.exists(dst): return 1
    try:
        im = Image.open(io.BytesIO(get(url, 180, 3))).convert("RGB"); w, h = im.size; k = 256 / min(w, h)
        if k < 1: im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.BILINEAR)
        im.save(dst, quality=90); return 1
    except Exception as e:
        print("   img fail", str(e)[:60], flush=True); return 0

SPEC = json.load(open(sys.argv[1], encoding="utf-8")); MAN = sys.argv[2]
man = json.load(open(MAN)) if os.path.exists(MAN) else []
have = collections.Counter((m["ds"], m["label"]) for m in man)
for sp in SPEC:
    ds, cfg, split, total, mp, cap, folder = sp["ds"], sp["cfg"], sp.get("split", "train"), sp["n"], sp["map"], sp.get("cap", 10**9), sp.get("folder", "data")
    want = {v for v in mp.values() if v}
    offs = list(range(0, total, 100)); random.Random(7).shuffle(offs); t0 = time.time()
    for off in offs:
        if all(have[(ds, v)] >= cap for v in want): break
        q = urllib.parse.urlencode({"dataset": ds, "config": cfg, "split": split, "offset": off, "length": 100})
        try: r = json.loads(get(f"https://datasets-server.huggingface.co/rows?{q}"))
        except Exception as e: print("  rows fail", ds, off, str(e)[:60], flush=True); continue
        lf = sp.get("label_field", "label")
        names = next(f for f in r["features"] if f["name"] == lf)["type"]["names"]
        jobs = []
        for x in r["rows"]:
            row = x["row"]; our = mp.get(names[row[lf]])
            if not our or have[(ds, our)] >= cap: continue
            d = os.path.join(folder, our.replace("|", "__")); os.makedirs(d, exist_ok=True)
            p = os.path.join(d, f"{ds.split('/')[-1][:12]}_{split}_{x['row_idx']}.jpg").replace("\\", "/")
            jobs.append((row[sp.get("image_field", "image")]["src"], p)); man.append({"path": p, "label": our, "ds": ds, "split": split}); have[(ds, our)] += 1
        with cf.ThreadPoolExecutor(12) as ex: ok = list(ex.map(save, jobs))
        bad = {p for (u, p), k in zip(jobs, ok) if not k}
        if bad:
            for m in [m for m in man if m["path"] in bad]: have[(m["ds"], m["label"])] -= 1
            man = [m for m in man if m["path"] not in bad]
        json.dump(man, open(MAN, "w"))
    print(f"{ds} {split}: {sorted((v, have[(ds, v)]) for v in want)}  {time.time() - t0:.0f}s", flush=True)
print("DONE", len(man), flush=True)

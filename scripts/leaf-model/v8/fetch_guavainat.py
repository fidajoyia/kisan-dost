# Extra real-world cotton photos (iNaturalist, CC licences, South Asia + world, newest first) -> guava_inat/, label cotton|_plant
import json, os, time, io, urllib.request, urllib.parse, concurrent.futures as cf
from PIL import Image
UA = {"User-Agent": "agrismart-train (student project)"}
def api(params):
    for a in range(5):
        try: return json.load(urllib.request.urlopen(urllib.request.Request("https://api.inaturalist.org/v2/observations?" + urllib.parse.urlencode(params) + "&fields=(id:!t,photos:(url:!t))", headers=UA), timeout=60))
        except Exception: time.sleep(5 + 10 * a)
    return {"results": []}
def save(job):
    u, p = job
    if os.path.exists(p): return 1
    try:
        im = Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read())).convert("RGB"); w, h = im.size; k = 256 / min(w, h)
        if k < 1: im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.BILINEAR)
        im.save(p, quality=90); return 1
    except Exception: return 0
os.makedirs("guava_inat", exist_ok=True); jobs = []; seen = set(json.load(open("manifest_wild.json")) and [])
wild = {m["path"].split("/")[-1] for m in json.load(open("manifest_wild.json"))} if os.path.exists("manifest_wild.json") else set()
for extra in [{"place_id": 6681}, {"place_id": 7155}, {}]:
    for page in range(1, 5):
        r = api({"taxon_name": "Psidium guajava", "quality_grade": "research", "photos": "true", "photo_license": "cc0,cc-by,cc-by-nc,cc-by-sa,cc-by-nc-sa", "per_page": 200, "page": page, "order_by": "created_at", **extra})["results"]
        time.sleep(1.1)
        for o in r:
            f = f"{o['id']}.jpg"
            if f in wild or o["id"] in seen or not o.get("photos"): continue
            seen.add(o["id"]); jobs.append((o["photos"][0]["url"].replace("square", "medium"), f"guava_inat/{f}"))
        if len(jobs) >= 500 or not r: break
    if len(jobs) >= 500: break
jobs = jobs[:500]
with cf.ThreadPoolExecutor(16) as ex: ok = list(ex.map(save, jobs))
man = [{"path": p, "label": "guava|_plant", "ds": "inat:guava2", "split": "wild2"} for (u, p), k in zip(jobs, ok) if k]
json.dump(man, open("manifest_guavainat.json", "w")); print("DONE", len(man))

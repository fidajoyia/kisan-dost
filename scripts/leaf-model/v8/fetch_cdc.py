# Download the 3 parquet files of Project-AgML/cotton_disease_classification (132 very large field photos) and save shrunk JPGs.
import io, json, os, urllib.request, pyarrow.parquet as pq
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
B = "https://huggingface.co/datasets/Project-AgML/cotton_disease_classification/resolve/main/data/"
MAP = {"Alternaria": "cotton|Alternaria", "Bacterial Blight": "cotton|Bacterial Blight", "Cercospora": "cotton|Cercospora", "Grey Mildew": "cotton|Powdery Mildew", "Healthy": "cotton|Healthy"}
NAMES = ["Alternaria", "Bacterial Blight", "Cercospora", "Grey Mildew", "Healthy"]
man = []
for k in range(3):
    f = f"cdc_{k}.parquet"
    if not os.path.exists(f):
        urllib.request.urlretrieve(B + f"train-0000{k}-of-00003.parquet", f + ".part"); os.replace(f + ".part", f)
    t = pq.read_table(f).to_pylist()
    for i, r in enumerate(t):
        lab = MAP[NAMES[r["label"]]]; d = os.path.join("cot", lab.replace("|", "__")); os.makedirs(d, exist_ok=True)
        p = f"{d}/cdc_{k}_{i}.jpg".replace("\\", "/")
        if not os.path.exists(p):
            im = Image.open(io.BytesIO(r["image"]["bytes"])).convert("RGB"); w, h = im.size; s = 256 / min(w, h)
            if s < 1: im = im.resize((round(w * s), round(h * s)), Image.BILINEAR)
            im.save(p, quality=90)
        man.append({"path": p, "label": lab, "ds": "Project-AgML/cotton_disease_classification", "split": "train"})
    print(f, len(t), flush=True)
json.dump(man, open("manifest_cdc.json", "w")); print("DONE", len(man))

# v8 = v7 backbone (unchanged, same int8 weights the phone runs) + a re-trained classifier head.
# The head starts from v7's own head. It learns new in-field cotton photos (incl. new classes) with normal labels,
# and on every other photo it is trained to give v7's answer (distillation), so the rest of the model does not drift.
#   python train_head.py            -> head_v8.npz + labels_v8.json + report printed
import json, sys, random, collections, numpy as np, onnx, torch
from onnx import numpy_helper
from lw import decide, CROP_SURE
torch.manual_seed(0); random.seed(0); np.random.seed(0)
L7 = json.load(open("kisan-leaf-v7-labels.json", encoding="utf-8")); lab7, guard = L7["labels"], L7["guard"]

def old_head():
    I = {t.name: numpy_helper.to_array(t) for t in onnx.load("kisan-leaf-v7.onnx").graph.initializer}
    def deq(n): return (I[n + "_quantized"].astype(np.float32) - I[n + "_zero_point"].astype(np.float32)) * I[n + "_scale"].astype(np.float32)
    C = deq("C")  # [768, 179] class centres (normalised), quantised in v7
    return deq("net.l1.weight_Transposed"), I["net.l1.bias"], deq("net.l2.weight_Transposed"), I["net.l2.bias"], C

def load(f):
    z = np.load(f); return {k: z[k] for k in z.files}

def merge(*zs): return {k: np.concatenate([z[k] for z in zs]) for k in zs[0]}
import os
COT = merge(*[load(f) for f in ["feats_cot_a.npz", "feats_cdc.npz", "feats_guava.npz", "feats_gleaf.npz"] if os.path.exists(f)]); REP = [load(f) for f in sys.argv[1:] or ["feats_rep.npz", "feats_inat.npz"]]
cnt = collections.Counter(COT["labels"])
NEW = sorted(l for l in cnt if l not in lab7 and cnt[l] >= 30)
print("cotton photos per class", dict(sorted(cnt.items())), "\nnew classes", NEW)
labels = lab7 + NEW; K = len(labels); idx = {l: i for i, l in enumerate(labels)}

# cotton: 80/20 split per class by photo (all views of one photo stay together), fixed seed
rs = random.Random(42); by = collections.defaultdict(list)
for i, l in enumerate(COT["labels"]):
    if l in idx: by[l].append(i)
ctr, cte = [], []
for l, ii in by.items(): rs.shuffle(ii); k = max(1, round(len(ii) * 0.2)); cte += ii[:k]; ctr += ii[k:]
# replay: 85/15 by photo
R = {k: np.concatenate([r[k] for r in REP]) for k in ["feats", "probs", "sim", "labels", "paths"]}
ri = list(range(len(R["labels"]))); rs.shuffle(ri); k = len(ri) * 15 // 100; rte, rtr = ri[:k], ri[k:]
print(f"cotton train {len(ctr)} test {len(cte)} | replay train {len(rtr)} test {len(rte)}")

W1, b1, W2, b2, C = old_head()
dev = "cuda"
class Head(torch.nn.Module):
    def __init__(s):
        super().__init__(); s.l1 = torch.nn.Linear(768, 1024); s.l2 = torch.nn.Linear(1024, K); s.drop = torch.nn.Dropout(0.1)
        with torch.no_grad():
            s.l1.weight.copy_(torch.tensor(W1.T)); s.l1.bias.copy_(torch.tensor(b1))
            w2 = torch.zeros(K, 1024); w2[:len(lab7)] = torch.tensor(W2.T); w2[len(lab7):] = torch.randn(len(NEW), 1024) * 0.01
            bb = torch.full((K,), float(b2.mean())); bb[:len(lab7)] = torch.tensor(b2); s.l2.weight.copy_(w2); s.l2.bias.copy_(bb)
    def forward(s, x): return s.l2(s.drop(torch.relu(s.l1(x))))
net = Head().to(dev); ref = [p.detach().clone() for p in net.parameters()]

Xc = torch.tensor(COT["feats"][ctr].reshape(-1, 768), dtype=torch.float32); V = COT["feats"].shape[1]
Yc = torch.tensor(np.repeat([idx[l] for l in COT["labels"][ctr]], V))
Xr = torch.tensor(R["feats"][rtr].reshape(-1, 768), dtype=torch.float32); Vr = R["feats"].shape[1]
Pr = torch.zeros(len(Xr), K); Pr[:, :len(lab7)] = torch.tensor(R["probs"][rtr].reshape(-1, len(lab7)))
# class-balanced sampling for cotton
cw = collections.Counter(Yc.tolist()); wc = torch.tensor([cw[y] ** -0.5 for y in Yc.tolist()], dtype=torch.double)
opt = torch.optim.AdamW(net.parameters(), lr=3e-4, weight_decay=0.0); EP = 30; B = 256
lossf = torch.nn.CrossEntropyLoss(label_smoothing=0.05)
for ep in range(EP):
    net.train(); steps = max(len(Xr) // B, 50); ci = torch.multinomial(wc, steps * 64, replacement=True); tot = 0
    perm = torch.randperm(len(Xr))
    for s in range(steps):
        xb = Xc[ci[s * 64:(s + 1) * 64]].to(dev); yb = Yc[ci[s * 64:(s + 1) * 64]].to(dev)
        rb = perm[(s * B) % len(Xr):(s * B) % len(Xr) + B]; xr = Xr[rb].to(dev); pr = Pr[rb].to(dev)
        lc = lossf(net(xb), yb)
        lr_ = -(pr * torch.log_softmax(net(xr), -1)).sum(-1).mean() + (pr * torch.log(pr.clamp_min(1e-8))).sum(-1).mean()
        sp = sum(((p - q) ** 2).sum() for p, q in zip(net.parameters(), ref))
        loss = lc + 2.0 * lr_ + 1e-3 * sp
        opt.zero_grad(); loss.backward(); opt.step(); tot += loss.item()
    if ep % 5 == 4 or ep == EP - 1: print(f"epoch {ep} loss {tot / steps:.3f}", flush=True)

# ---- evaluation with the app's exact rule (mean of the 3 app views) ----
net.eval()
def probs_of(F):  # F [N,V,768] -> mean probs over the first 3 views (the app's views)
    with torch.no_grad(): return torch.softmax(net(torch.tensor(F[:, :3].reshape(-1, 768), dtype=torch.float32).to(dev)), -1).cpu().numpy().reshape(len(F), 3, K).mean(1)
def rep(name, ii, F, P7, S, Y):
    p8 = probs_of(F[ii]); p7 = P7[ii][:, :3].mean(1); s = S[ii][:, :3].max(1); n = len(ii)
    d7 = [decide(p7[j], s[j], lab7, guard) for j in range(n)]; d8 = [decide(p8[j], s[j], labels, guard) for j in range(n)]
    crop = [y.split("|")[0] for y in Y[ii]]
    def stat(d): return dict(answered=np.mean([x[0] == "answer" for x in d]) * 100, right_crop=np.mean([x[0] == "answer" and x[1] == c for x, c in zip(d, crop)]) * 100,
                             wrong_crop=np.mean([x[0] == "answer" and x[1] != c for x, c in zip(d, crop)]) * 100,
                             right_class=np.mean([x[0] == "answer" and x[3] == y for x, y in zip(d, Y[ii])]) * 100)
    same = np.mean([a[:2] == b[:2] for a, b in zip(d7, d8)]) * 100
    print(f"{name:28s} n={n:5d}  v7 {fmt(stat(d7))} | v8 {fmt(stat(d8))} | same decision {same:.1f}%")
def fmt(s): return " ".join(f"{k} {v:5.1f}" for k, v in s.items())
rte = np.array(rte); cte = np.array(cte)
rep("NEW DATA test (20%)", cte, COT["feats"], COT["probs"], COT["sim"], COT["labels"])
isw = np.array([str(p).startswith("wild/") for p in R["paths"][rte]])
rep("REPLAY datasets test", rte[~isw], R["feats"], R["probs"], R["sim"], R["labels"])
rw = rte[isw]; rw = rw[np.array([not str(l).startswith("other") for l in R["labels"][rw]])]
rep("REPLAY iNaturalist crops", rw, R["feats"], R["probs"], R["sim"], R["labels"])
ro = rte[isw]; ro = ro[np.array([str(l).startswith("other") for l in R["labels"][ro]])]
p8 = probs_of(R["feats"][ro]); s = R["sim"][ro][:, :3].max(1)
print("OTHER plants refused: v7 %.1f%%  v8 %.1f%%  (n=%d)" % (np.mean([decide(R["probs"][j][:3].mean(0), s[k], lab7, guard)[0] != "answer" for k, j in enumerate(ro)]) * 100,
      np.mean([decide(p8[k], s[k], labels, guard)[0] != "answer" for k in range(len(ro))]) * 100, len(ro)))
# per cotton class on the test split
p8 = probs_of(COT["feats"][cte]); d8 = [decide(p8[j], COT["sim"][cte][j, :3].max(), labels, guard) for j in range(len(cte))]
for l in sorted(set(COT["labels"][cte])):
    m = [j for j in range(len(cte)) if COT["labels"][cte][j] == l]
    c = l.split("|")[0]
    if c == "other": print(f"   {l:32s} n={len(m):3d} refused {np.mean([d8[j][0] != 'answer' for j in m]) * 100:5.1f}%"); continue
    print(f"   {l:32s} n={len(m):3d} crop named {np.mean([d8[j][1] == c and d8[j][0] == 'answer' for j in m]) * 100:5.1f}%  class right {np.mean([d8[j][3] == l for j in m]) * 100:5.1f}%")

# new class centres for the 'is this one of our plants' check
Fn = torch.nn.functional.normalize(torch.tensor(COT["feats"][ctr][:, :3].reshape(-1, 768), dtype=torch.float32), dim=-1).numpy()
Yn = np.repeat(COT["labels"][ctr], 3); Cn = [Fn[Yn == l].mean(0) for l in NEW]; Cn = [c / np.linalg.norm(c) for c in Cn]
Cnew = np.concatenate([C, np.stack(Cn, 1)], 1) if NEW else C
sd = {k: v.detach().cpu().numpy() for k, v in net.state_dict().items()}
np.savez("head_v8.npz", W1=sd["l1.weight"].T, b1=sd["l1.bias"], W2=sd["l2.weight"].T, b2=sd["l2.bias"], C=Cnew.astype(np.float32))
json.dump({"labels": labels, "guard": guard}, open("labels_v8.json", "w", encoding="utf-8"), ensure_ascii=False)
print("saved head_v8.npz, labels", K)

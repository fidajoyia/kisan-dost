# Build kisan-leaf-v8.onnx: v7 graph up to the backbone features (unchanged int8), then the new head in fp32.
import onnx, numpy as np, json
from onnx import helper, numpy_helper, TensorProto
m = onnx.load("kisan-leaf-v7.onnx"); g = m.graph; H = np.load("head_v8.npz"); K = H["W2"].shape[1]
FEAT, NORM = "/Concat_output_0", "/Div_output_0"
# drop every node that belongs to the old head or the old class-centre check
drop_out_prefix = ("/l1/", "/l2/", "/Relu", "/Softmax", "/MatMul", "/ReduceMax")
keep = []
for n in g.node:
    o = n.output[0]
    if o.startswith(drop_out_prefix) or o in ("probs", "sim") or n.name in ("/Concat_output_0_QuantizeLinear", "/Div_output_0_QuantizeLinear"):
        continue
    keep.append(n)
del g.node[:]; g.node.extend(keep)
used = {i for n in g.node for i in n.input}
inits = [t for t in g.initializer if t.name in used]; del g.initializer[:]; g.initializer.extend(inits)
for name, arr in [("h_W1", H["W1"]), ("h_b1", H["b1"]), ("h_W2", H["W2"]), ("h_b2", H["b2"]), ("h_C", H["C"])]:
    g.initializer.append(numpy_helper.from_array(arr.astype(np.float32), name))
g.node.extend([
    helper.make_node("MatMul", [FEAT, "h_W1"], ["h1m"]), helper.make_node("Add", ["h1m", "h_b1"], ["h1"]), helper.make_node("Relu", ["h1"], ["h1r"]),
    helper.make_node("MatMul", ["h1r", "h_W2"], ["h2m"]), helper.make_node("Add", ["h2m", "h_b2"], ["logits"]), helper.make_node("Softmax", ["logits"], ["probs"], axis=-1),
    helper.make_node("MatMul", [NORM, "h_C"], ["simall"]), helper.make_node("ReduceMax", ["simall"], ["sim"], keepdims=0, axes=[-1]) if m.opset_import[0].version < 18
    else helper.make_node("ReduceMax", ["simall", "rm_axes"], ["sim"], keepdims=0)])
if m.opset_import[0].version >= 18: g.initializer.append(numpy_helper.from_array(np.array([-1], np.int64), "rm_axes"))
del g.output[:]
g.output.extend([helper.make_tensor_value_info("probs", TensorProto.FLOAT, ["n", K]), helper.make_tensor_value_info("sim", TensorProto.FLOAT, ["n"])])
del g.value_info[:]
onnx.checker.check_model(m); onnx.save(m, "kisan-leaf-v8.onnx")
import onnxruntime as ort, os
s = ort.InferenceSession("kisan-leaf-v8.onnx", providers=["CPUExecutionProvider"])
o = s.run(None, {"pixel_values": np.random.randn(1, 3, 224, 224).astype(np.float32)})
print("ok", [x.shape for x in o], round(os.path.getsize("kisan-leaf-v8.onnx") / 1e6, 1), "MB", "opset", m.opset_import[0].version)

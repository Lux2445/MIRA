"""Export a trained model; optional dependencies: pip install onnx onnxruntime."""

import argparse
import json

import torch
from architectures import TemporalModel
from preprocessing import FEATURES, MODELS

p = argparse.ArgumentParser()
p.add_argument("model_id")
a = p.parse_args()
if not a.model_id.replace("-", "").replace("_", "").isalnum():
    raise ValueError("Invalid model id")
folder = MODELS / a.model_id
c = json.loads((folder / "config.json").read_text(encoding="utf-8"))
if c["architecture"] == "ensemble":
    raise ValueError(
        "Export the member models individually. Ensemble requires each member feature schema and the probability blend specified in config.json; a single-feature ONNX export is not supported."
    )
weights = torch.load(folder / "weights.pt", map_location="cpu", weights_only=True)
model = TemporalModel(len(c["classes"]), c["architecture"])
model.load_state_dict(weights["state_dict"])
model.eval()
torch.onnx.export(
    model,
    torch.zeros(1, 32, FEATURES),
    folder / "model.onnx",
    input_names=["features"],
    output_names=["logits"],
    dynamic_axes={"features": {0: "batch"}, "logits": {0: "batch"}},
    opset_version=17,
)
import numpy as np
import onnxruntime as ort

session = ort.InferenceSession(str(folder / "model.onnx"), providers=["CPUExecutionProvider"])
x = np.random.default_rng(42).normal(size=(1, 32, FEATURES)).astype(np.float32)
with torch.inference_mode():
    expected = model(torch.from_numpy(x)).numpy()
actual = session.run(None, {"features": x})[0]
np.testing.assert_allclose(actual, expected, rtol=1e-4, atol=1e-5)
print("ONNX export verified against PyTorch. Apply saved mean/std before calling this graph.")

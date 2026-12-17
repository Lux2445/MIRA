"""Preserve global hand trajectories without changing any sample or signer split."""

import json

import numpy as np
from preprocessing import ROOT, sequence

root = ROOT / "datasets/slovo-509"
d = np.load(root / "processed.npz")
x = []
for i, key in enumerate(d["ids"]):
    frames = json.loads((root / f"{key}.json").read_text(encoding="utf-8"))["frames"]
    x.append(sequence(frames, version=4))
    if i % 1000 == 0:
        print("Motion features", i, "/", len(d["ids"]), flush=True)
np.savez_compressed(
    root / "processed-v4.npz", **{k: np.asarray(x) if k == "x" else d[k] for k in d.files}
)
print("Motion dataset ready", len(x), flush=True)

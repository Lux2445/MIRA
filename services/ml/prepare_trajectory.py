"""Add camera-relative wrist trajectories to the large vocabulary without resplitting."""

import json
import math

import numpy as np
from preprocessing import ROOT, STEPS

root = ROOT / "datasets/slovo-509"
d = np.load(root / "processed.npz")
x = d["x"].copy()
for index, key in enumerate(d["ids"]):
    frames = json.loads((root / f"{key}.json").read_text(encoding="utf-8"))["frames"]
    sampled = np.rint(np.linspace(0, len(frames) - 1, STEPS)).astype(int)
    for t, frame_index in enumerate(sampled):
        frame = frames[frame_index]
        aspect = float(frame.get("aspectRatio", 1.0))
        hands = [frame[k] for k in ["leftHand", "rightHand"] if len(frame.get(k, [])) == 21]
        hands.sort(key=lambda h: h[0]["x"])
        for h, points in enumerate(hands):
            wrist, palm = points[0], points[9]
            offset = h * 82
            x[index, t, offset + 63 : offset + 66] = [
                wrist["x"] * aspect - aspect / 2,
                wrist["y"] - 0.5,
                max(math.hypot((palm["x"] - wrist["x"]) * aspect, palm["y"] - wrist["y"]), 0.025),
            ]
    x[index, :, 164:] = np.diff(x[index, :, :164], axis=0, prepend=x[index, :1, :164])
    if index % 1000 == 0:
        print("Added wrist trajectories", index, "/", len(x), flush=True)
np.savez_compressed(root / "processed-v3.npz", **{k: x if k == "x" else d[k] for k in d.files})
print("Trajectory dataset ready", flush=True)

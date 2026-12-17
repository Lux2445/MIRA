"""Use original hand features and independently extracted body anchors, no resplit."""

import json

import numpy as np
from preprocessing import ROOT, body_reference

base = ROOT / "datasets/slovo-509"
body_root = ROOT / "datasets/slovo-body"
d = np.load(base / "processed-v3.npz")
x = d["x"].copy()
missing = 0
total = 0
for index, key in enumerate(d["ids"]):
    raw = json.loads((base / f"{key}.json").read_text(encoding="utf-8"))["frames"]
    anchors = json.loads((body_root / f"{key}.json").read_text(encoding="utf-8"))["anchors"]
    sampled = np.rint(np.linspace(0, len(raw) - 1, 32)).astype(int)
    for t, frame_index in enumerate(sampled):
        frame = raw[frame_index]
        fraction = frame_index / max(1, len(raw) - 1)
        pose = next((a["pose"] for a in reversed(anchors) if a["fraction"] <= fraction), [])
        ref = body_reference({**frame, "pose": pose})
        aspect = frame.get("aspectRatio", 1.0)
        missing += int(ref is None)
        total += 1
        for offset in (0, 82):
            if not x[index, t, offset + 66]:
                continue
            if ref:
                wrist = x[index, t, offset + 63 : offset + 65] + np.array(
                    [aspect / 2, 0.5], dtype=np.float32
                )
                x[index, t, offset + 63 : offset + 65] = (wrist - ref[0]) / ref[1]
                x[index, t, offset + 65] /= ref[1]
            else:
                x[index, t, offset + 65] = 0
    x[index, :, 164:] = np.diff(x[index, :, :164], axis=0, prepend=x[index, :1, :164])
    if index % 1000 == 0:
        print("Body features", index, flush=True)
np.savez_compressed(base / "processed-v5.npz", **{k: x if k == "x" else d[k] for k in d.files})
report = {
    "samples": len(x),
    "bodyCoverage": 1 - missing / total,
    "featureVersion": 5,
    "split": "unchanged",
}
(body_root / "quality.json").write_text(json.dumps(report), encoding="utf-8")
print(report, flush=True)

"""Compare frozen models on validation only, then report the fixed test result."""

import itertools
import json
import shutil
import sys
import time

import numpy as np
import torch
from app import load_model
from preprocessing import MODELS, ROOT, mirror_sequence
from sklearn.metrics import accuracy_score, precision_recall_fscore_support

torch.set_num_threads(4)
with_body = "--with-body" in sys.argv
target = MODELS / ("slovo-509-body-ensemble" if with_body else "slovo-509-motion-ensemble")
if (target / "config.json").exists():
    raise ValueError("Use a new version for a new experiment")
members = [
    "slovo-509-gru",
    "slovo-509-trajectory-gru",
    "slovo-509-motion-gru",
    "slovo-509-motion-tcn",
]
if with_body:
    members.append("slovo-509-body-tcn")
outputs = []
data_root = ROOT / "datasets/slovo-509"
mirror_weight = 0.25
reference = np.load(data_root / "processed.npz")
y = reference["y"]
splits = reference["splits"]
labels = json.loads((data_root / "classes.json").read_text(encoding="utf-8"))
groups = [set(reference["users"][splits == part]) for part in ["train", "validation", "test"]]
assert not (groups[0] & groups[1] or groups[0] & groups[2] or groups[1] & groups[2])
for member in members:
    config, model, mean, std = load_model(member)
    assert labels == config["classes"]
    version = config["featureVersion"]
    data = np.load(data_root / ("processed.npz" if version == 2 else f"processed-v{version}.npz"))
    for field in ("ids", "y", "users", "splits"):
        assert np.array_equal(data[field], reference[field])
    x = data["x"]
    out = []
    with torch.inference_mode():
        for start in range(0, len(x), 128):
            raw = x[start : start + 128]
            views = np.concatenate([raw, np.asarray([mirror_sequence(f) for f in raw])])
            p = model(torch.from_numpy(((views - mean) / std).clip(-10, 10))).softmax(-1).numpy()
            out.append(0.75 * p[: len(raw)] + 0.25 * p[len(raw) :])
    outputs.append(np.concatenate(out))
    print("Evaluated", member, flush=True)
baseline = 0.7 * outputs[0] + 0.3 * outputs[1]
va = splits == "validation"
te = splits == "test"
trials = []
pools = [baseline, *outputs[2:]]
for parts in itertools.product(range(11), repeat=len(pools) - 1):
    if sum(parts) > 10:
        continue
    weights = [i / 10 for i in (*parts, 10 - sum(parts))]
    p = sum(w * pool[va] for w, pool in zip(weights, pools))
    trials.append(
        {
            "weights": weights,
            "accuracy": float(accuracy_score(y[va], p.argmax(1))),
            "loss": float(-np.log(p[np.arange(len(p)), y[va]].clip(1e-9)).mean()),
        }
    )
best = max(trials, key=lambda r: (r["accuracy"], -r["loss"]))
a, *rest = best["weights"]
weights = [0.7 * a, 0.3 * a, *rest]
p = sum(w * out[te] for w, out in zip(weights, outputs))
pred = p.argmax(1)
precision, recall, f1, _ = precision_recall_fscore_support(
    y[te], pred, average="macro", zero_division=0
)
metrics = {
    "accuracy": float(accuracy_score(y[te], pred)),
    "precision": float(precision),
    "recall": float(recall),
    "macroF1": float(f1),
    "testSamples": int(te.sum()),
    "trainSamples": int((splits == "train").sum()),
    "validationSamples": int(va.sum()),
    "signerDisjoint": True,
    "evaluation": "Fixed previously used test signers; isolated signs, not webcam accuracy or a new untouched acceptance set",
}
report = {
    "selection": "Maximum validation accuracy, then minimum validation cross entropy; test not used for selection",
    "members": members,
    "weights": weights,
    "mirrorWeight": mirror_weight,
    "validation": best,
    "test": metrics,
    "targetMetOnFixedTest": metrics["accuracy"] > 0.8,
    "trials": trials,
}
(ROOT / "docs" / ("body-evaluation.json" if with_body else "motion-evaluation.json")).write_text(
    json.dumps(report, indent=2), encoding="utf-8"
)
if a == 1.0:
    print("Existing ensemble retained by validation selection", flush=True)
else:
    target.mkdir(exist_ok=True)
    base = json.loads((MODELS / members[0] / "config.json").read_text(encoding="utf-8"))
    active_members = [m for m, w in zip(members, weights) if w > 0]
    config = {
        **base,
        "id": target.name,
        "name": f'Slovo {"body" if with_body else "motion"} ensemble · 509 жестов',
        "architecture": "ensemble",
        "members": active_members,
        "memberWeights": [w for w in weights if w > 0],
        "mirrorWeight": mirror_weight,
        "featureVersion": 5 if with_body else 4,
        "features": "Blend of hand shape, wrist trajectory and optional torso-relative models",
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "metrics": metrics,
        "history": [],
        "validation": best,
        "selection": report["selection"],
        "limitations": base["limitations"] + ["No combined ONNX export"],
    }
    if with_body:
        config["limitations"] = [
            "Isolated-word research model",
            "Shoulder anchors used; facial expression not modeled",
            "No verified open-set rejection",
            "No sentence translation",
            "No combined ONNX export",
        ]
    for field in ("durationSeconds", "trainingViews"):
        config.pop(field, None)
    (target / "config.json").write_text(
        json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    shutil.copyfile(MODELS / members[0] / "split.json", target / "split.json")
print(json.dumps({k: v for k, v in report.items() if k != "trials"}), flush=True)

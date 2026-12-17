"""Choose a frozen-model blend on validation signers; evaluate test only afterwards."""

import json
import shutil
import time

import numpy as np
import torch
from app import load_model
from preprocessing import MODELS, ROOT, mirror_sequence
from sklearn.metrics import accuracy_score, f1_score

torch.set_num_threads(4)
folder = MODELS / "slovo-509-ensemble-v1"
if (folder / "config.json").exists():
    raise ValueError("Ensemble already exists; use a new version for a new experiment")
members = ["slovo-509-gru", "slovo-509-trajectory-gru"]
probabilities = []
mirrored = []
for member in members:
    config, model, mean, std = load_model(member)
    if probabilities:
        assert labels == config["classes"]
    labels = config["classes"]
    filename = "processed-v3.npz" if config["featureVersion"] == 3 else "processed.npz"
    data = np.load(ROOT / "datasets/slovo-509" / filename)
    if probabilities:
        assert (
            np.array_equal(ids, data["ids"])
            and np.array_equal(y, data["y"])
            and np.array_equal(splits, data["splits"])
        )
    ids, y, splits = data["ids"], data["y"], data["splits"]
    x = data["x"]
    out = []
    mirror_out = []
    with torch.inference_mode():
        for start in range(0, len(x), 128):
            batch = ((x[start : start + 128] - mean) / std).clip(-10, 10)
            out.append(model(torch.from_numpy(batch)).softmax(-1).numpy())
            mirror = np.asarray([mirror_sequence(features) for features in x[start : start + 128]])
            mirror_out.append(
                model(torch.from_numpy(((mirror - mean) / std).clip(-10, 10))).softmax(-1).numpy()
            )
    probabilities.append(np.concatenate(out))
    mirrored.append(np.concatenate(mirror_out))
    print("Evaluated", member, flush=True)
validation = splits == "validation"
test = splits == "test"
groups = [set(data["users"][splits == part]) for part in ["train", "validation", "test"]]
assert not (groups[0] & groups[1] or groups[0] & groups[2] or groups[1] & groups[2])
trials = []
for mirror_weight in [0.0, 0.25, 0.5]:
    for weight in np.linspace(0, 1, 21):
        blended = [
            (1 - mirror_weight) * p + mirror_weight * m for p, m in zip(probabilities, mirrored)
        ]
        p = weight * blended[0][validation] + (1 - weight) * blended[1][validation]
        trials.append(
            {
                "weight": float(weight),
                "mirrorWeight": mirror_weight,
                "accuracy": float(accuracy_score(y[validation], p.argmax(1))),
                "loss": float(-np.log(p[np.arange(len(p)), y[validation]].clip(1e-9)).mean()),
            }
        )
best = max(trials, key=lambda row: (row["accuracy"], -row["loss"]))
weight = best["weight"]
mirror_weight = best["mirrorWeight"]
blended = [(1 - mirror_weight) * p + mirror_weight * m for p, m in zip(probabilities, mirrored)]
p = weight * blended[0][test] + (1 - weight) * blended[1][test]
report = {
    "selection": "Validation accuracy, then validation cross entropy; fixed signer split unchanged",
    "members": members,
    "weights": [weight, 1 - weight],
    "mirrorWeight": mirror_weight,
    "validation": best,
    "trials": trials,
    "test": {
        "accuracy": float(accuracy_score(y[test], p.argmax(1))),
        "macroF1": float(f1_score(y[test], p.argmax(1), average="macro")),
        "testSamples": int(test.sum()),
    },
}
(ROOT / "docs/ensemble-evaluation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps({k: v for k, v in report.items() if k != "trials"}), flush=True)
folder.mkdir(exist_ok=True)
base = json.loads((MODELS / members[0] / "config.json").read_text(encoding="utf-8"))
config = {
    **base,
    "id": folder.name,
    "name": "Slovo ensemble · 509 жестов",
    "architecture": "ensemble",
    "members": members,
    "memberWeights": report["weights"],
    "mirrorWeight": mirror_weight,
    "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "history": [],
    "selection": report["selection"],
    "validation": best,
    "metrics": {
        **report["test"],
        "trainSamples": int((splits == "train").sum()),
        "validationSamples": int(validation.sum()),
        "signerDisjoint": True,
        "evaluation": "Isolated signs; unchanged held-out signers; not webcam accuracy",
    },
    "features": "Probability blend of feature versions 2 and 3, with mirrored views",
    "limitations": base["limitations"]
    + ["90% accuracy target not achieved", "No combined ONNX export"],
}
(folder / "config.json").write_text(
    json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8"
)
shutil.copyfile(MODELS / members[0] / "split.json", folder / "split.json")

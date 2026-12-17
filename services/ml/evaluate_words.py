"""Report every class on the fixed held-out performers, without filtering errors."""

import argparse
import json

import numpy as np
import torch
from app import load_model
from preprocessing import ROOT


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="slovo-509-body-refit")
    p.add_argument("--dataset", choices=["slovo-509", "slovo-camera-509"])
    a = p.parse_args()
    config, model, mean, std = load_model(a.model)
    if model is None:
        raise ValueError("This evaluator expects a single network")
    data = np.load(
        ROOT / "datasets" / config["dataset"] / f"processed-v{config['featureVersion']}.npz"
    )
    if a.dataset and a.dataset != config["dataset"]:
        other = np.load(
            ROOT / "datasets" / a.dataset / f"processed-v{config['featureVersion']}.npz"
        )
        for field in ("ids", "y", "users", "official", "splits"):
            assert np.array_equal(data[field], other[field]), f"Detector comparison changed {field}"
        assert (
            json.loads((ROOT / "datasets" / a.dataset / "classes.json").read_text(encoding="utf-8"))
            == config["classes"]
        )
        data = other
    split = json.loads((ROOT / "models" / a.model / "split.json").read_text())
    mask = np.isin(data["ids"], split["test"])
    x = data["x"][mask]
    y = data["y"][mask]
    assert not set(split["train"]) & set(split["test"])
    outputs = []
    with torch.inference_mode():
        for start in range(0, len(x), 128):
            outputs.append(
                model(torch.from_numpy(((x[start : start + 128] - mean) / std).clip(-10, 10)))
                .argmax(1)
                .numpy()
            )
    pred = np.concatenate(outputs)
    no_hands = x[:, :, [66, 148]].sum((1, 2)) == 0
    pred[no_hands] = -1
    rows = []
    for index, label in enumerate(config["classes"]):
        selected = y == index
        n = int(selected.sum())
        correct = int((pred[selected] == index).sum())
        predicted_count = int((pred == index).sum())
        errors, counts = np.unique(pred[selected & (pred != y)], return_counts=True)
        # Wilson interval prevents a perfect result on four/five clips becoming a reliability claim.
        observed = correct / n if n else 0.0
        z = 1.96
        radius = (
            z * np.sqrt(observed * (1 - observed) / n + z * z / (4 * n * n)) / (1 + z * z / n)
            if n
            else 0.0
        )
        center = (observed + z * z / (2 * n)) / (1 + z * z / n) if n else 0.0
        rows.append(
            {
                "word": label,
                "correct": correct,
                "samples": n,
                "accuracy": correct / n if n else None,
                "predictedCount": predicted_count,
                "falsePositives": predicted_count - correct,
                "precision": correct / predicted_count if predicted_count else None,
                "wilson95": (
                    {
                        "lower": max(0.0, float(center - radius)),
                        "upper": min(1.0, float(center + radius)),
                    }
                    if n
                    else None
                ),
                "confusedWith": [
                    {
                        "word": config["classes"][int(j)] if j >= 0 else "Руки не обнаружены",
                        "count": int(c),
                    }
                    for j, c in sorted(zip(errors, counts), key=lambda v: -v[1])[:3]
                ],
            }
        )
    report = {
        "model": a.model,
        "testSamples": len(y),
        "accuracy": float((pred == y).mean()),
        "wordsAtLeast80": sum(r["accuracy"] is not None and r["accuracy"] >= 0.8 for r in rows),
        "totalWords": len(rows),
        "allWordsAtLeast80": all(r["accuracy"] is not None and r["accuracy"] >= 0.8 for r in rows),
        "caveat": "Previously used fixed test; few samples per word. Per-word observed accuracy is not a guarantee for new people or live camera.",
        "words": rows,
    }
    report.update(
        wordsAbove80=sum(r["accuracy"] is not None and r["accuracy"] > 0.8 for r in rows),
        allWordsAbove80=all(r["accuracy"] is not None and r["accuracy"] > 0.8 for r in rows),
        minimumWordAccuracy=min(r["accuracy"] for r in rows if r["accuracy"] is not None),
    )
    report["wordsWithWilsonLowerBoundAbove80"] = sum(
        r["wilson95"] is not None and r["wilson95"]["lower"] > 0.8 for r in rows
    )
    report["noHandsTestSamples"] = int(no_hands.sum())
    report["macroAccuracy"] = float(
        np.mean([r["accuracy"] for r in rows if r["accuracy"] is not None])
    )
    report["wordsAtLeast90"] = sum(r["accuracy"] is not None and r["accuracy"] >= 0.9 for r in rows)
    report["targetMeanAccuracy90Reached"] = (
        report["accuracy"] >= 0.9 and report["macroAccuracy"] >= 0.9
    )
    report["dataset"] = a.dataset or config["dataset"]
    suffix = f"-on-{a.dataset}" if a.dataset and a.dataset != config["dataset"] else ""
    dest = ROOT / "docs" / f"{a.model}{suffix}-words.json"
    dest.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        json.dumps({k: v for k, v in report.items() if k != "words"}, ensure_ascii=False),
        flush=True,
    )


if __name__ == "__main__":
    main()

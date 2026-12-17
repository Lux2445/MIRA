import json

import numpy as np
from preprocessing import DATA, ROOT, sequence


def load_dataset(dataset="slovo", feature_version=None):
    data = ROOT / "datasets" / dataset
    d = np.load(
        data
        / (f"processed-v{feature_version}.npz" if feature_version in (3, 4, 5) else "processed.npz")
    )
    labels = json.loads((data / "classes.json").read_text(encoding="utf-8"))
    x = list(d["x"])
    y = list(d["y"])
    users = list(d["users"])
    official = list(d["official"])
    ids = list(d["ids"])
    splits = list(d["splits"]) if "splits" in d else None
    version = feature_version or (2 if dataset in ("live-v2", "slovo-509") else 1)
    custom = [
        json.loads(p.read_text(encoding="utf-8")) for p in (ROOT / "datasets/custom").glob("*.json")
    ]
    custom_users = sorted({c["performerId"] for c in custom})
    np.random.default_rng(42).shuffle(custom_users)
    test_users = set(custom_users[: max(1, len(custom_users) // 5)]) if custom_users else set()
    for c in custom:
        if version >= 2 and c.get("featureVersion") != 2:
            continue
        if c["label"] not in labels:
            labels.append(c["label"])
        x.append(sequence(c["frames"], version=version))
        y.append(labels.index(c["label"]))
        users.append("custom:" + c["performerId"])
        official.append(c["performerId"] not in test_users)
        ids.append("custom:" + c["id"])
        if splits is not None:
            splits.append(
                "test"
                if c["performerId"] in test_users
                else (
                    "validation"
                    if custom_users.index(c["performerId"]) < max(2, len(custom_users) * 2 // 5)
                    else "train"
                )
            )
    result = {
        "x": np.asarray(x, dtype=np.float32),
        "y": np.asarray(y),
        "users": np.asarray(users),
        "official": np.asarray(official),
        "ids": np.asarray(ids),
    }
    if splits is not None:
        result["splits"] = np.asarray(splits)
    return result, labels


def split_signers(d, classes):
    users, y, official = d["users"], d["y"], d["official"]
    if "splits" in d:
        masks = tuple(d["splits"] == part for part in ["train", "validation", "test"])
        groups = [set(users[m]) for m in masks]
        if groups[0] & groups[1] or groups[0] & groups[2] or groups[1] & groups[2]:
            raise ValueError("Signer leakage in saved split")
        if not all(len(set(y[m])) == classes for m in masks):
            raise ValueError("Every class needs independent train, validation and test performers")
        return masks
    test_users = set(users[~official])
    train_users = sorted(set(users[official]) - test_users)
    rng = np.random.default_rng(42)
    for _ in range(200):
        rng.shuffle(train_users)
        val_users = set(train_users[: max(1, len(train_users) // 5)])
        tr = np.array([u not in test_users and u not in val_users for u in users])
        va = np.array([u in val_users for u in users])
        te = np.array([u in test_users for u in users])
        if all(mask.sum() > 0 and len(set(y[mask])) == classes for mask in [tr, va, te]):
            return tr, va, te
    raise ValueError(
        "Every class needs samples from separate train, validation and test performers. Add more independently identified performers, then prepare again; no split leakage is allowed."
    )

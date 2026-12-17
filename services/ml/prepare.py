import csv
import json

import ijson
import numpy as np
from preprocessing import DATA, sequence

LABELS = [
    "привет",
    "спасибо",
    "да",
    "нет",
    "дом",
    "мама",
    "папа",
    "вода",
    "работать",
    "любить",
    "помогать",
    "хороший",
    "плохой",
    "друг",
    "семья",
]


def prepare():
    rows = list(csv.DictReader((DATA / "annotations.csv").open(encoding="utf-8"), delimiter="\t"))
    available = {r["text"] for r in rows}
    labels = sorted(set(LABELS) & available)
    print("Selected", labels, flush=True)
    selected = {r["attachment_id"]: r for r in rows if r["text"] in labels}
    xs = []
    ys = []
    users = []
    official = []
    ids = []
    raw = {}
    with (DATA / "landmarks.json").open("rb") as f:
        for key, frames in ijson.kvitems(f, "", use_float=True):
            if key not in selected:
                continue
            if len(frames) < 8:
                continue
            r = selected[key]
            xs.append(sequence(frames))
            ys.append(labels.index(r["text"]))
            users.append(r["user_id"])
            official.append(r["train"] == "True")
            ids.append(key)
            raw[key] = frames
    np.savez_compressed(
        DATA / "processed.npz",
        x=np.stack(xs),
        y=np.array(ys),
        users=np.array(users),
        official=np.array(official),
        ids=np.array(ids),
    )
    (DATA / "classes.json").write_text(json.dumps(labels, ensure_ascii=False), encoding="utf-8")
    (DATA / "selected-landmarks.json").write_text(json.dumps(raw), encoding="utf-8")
    print("Prepared", len(xs), "sequences", len(labels), "classes", flush=True)


if __name__ == "__main__":
    prepare()

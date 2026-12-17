"""Add Slovo's first-person pronoun ('меня'), never the alphabet letter 'Я'."""

import concurrent.futures
import csv
import json

import numpy as np
import prepare_body
import prepare_live
from preprocessing import DATA, ROOT, sequence

TARGET = ROOT / "datasets/slovo-510"


def main():
    TARGET.mkdir(exist_ok=True)
    base = np.load(ROOT / "datasets/slovo-509/processed-v5.npz")
    labels = json.loads((ROOT / "datasets/slovo-509/classes.json").read_text(encoding="utf-8"))
    if "я" in labels:
        raise ValueError("Pronoun already present")
    rows = [
        r
        for r in csv.DictReader((DATA / "annotations.csv").open(encoding="utf-8"), delimiter="\t")
        if r["text"] == "меня"
    ]
    if not rows:
        raise ValueError("No pronoun annotations")
    prepare_live.TARGET = prepare_body.TARGET
    entries = list(prepare_live.entries({r["attachment_id"] for r in rows}))
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(prepare_live.fetch, entries))
    prepare_body.init_worker()
    prepare_live.TARGET = TARGET
    (TARGET / "videos").mkdir(exist_ok=True)
    import shutil

    user_splits = dict(zip(base["users"].tolist(), base["splits"].tolist()))
    extra = {field: [] for field in base.files}
    references = []
    for row in rows:
        key = row["attachment_id"]
        prepare_body.extract(key)
        shutil.copyfile(
            prepare_body.TARGET / "videos" / f"{key}.mp4", TARGET / "videos" / f"{key}.mp4"
        )
        sample = prepare_live.extract(row)
        anchors = json.loads((prepare_body.TARGET / f"{key}.json").read_text())["anchors"]
        frames = sample["frames"]
        for index, frame in enumerate(frames):
            fraction = index / max(1, len(frames) - 1)
            frame["pose"] = next(
                (a["pose"] for a in reversed(anchors) if a["fraction"] <= fraction), []
            )
        part = user_splits.get(row["user_id"], "test" if row["train"] == "False" else "train")
        payload = {**sample, "frames": frames, "split": part, "label": "я", "sourceLabel": "меня"}
        (TARGET / f"{key}.json").write_text(
            json.dumps(payload, ensure_ascii=False), encoding="utf-8"
        )
        values = {
            "x": sequence(frames, version=5),
            "y": len(labels),
            "users": row["user_id"],
            "official": row["train"] == "True",
            "ids": key,
            "splits": part,
        }
        for field in extra:
            extra[field].append(values[field])
        if part == "train" and not references:
            references.append(
                {
                    "label": "я",
                    "filePath": f"videos/{key}.mp4",
                    "source": "Slovo, source label «меня»; first-person pronoun displayed as «я»",
                    "license": "Slovo custom attribution-sharealike; datasets/slovo/license.pdf",
                }
            )
        print(key, part, flush=True)
    merged = {
        field: np.concatenate([base[field], np.asarray(extra[field], dtype=base[field].dtype)])
        for field in base.files
    }
    from dataset import split_signers

    split_signers(merged, len(labels) + 1)
    np.savez_compressed(TARGET / "processed-v5.npz", **merged)
    (TARGET / "classes.json").write_text(
        json.dumps(labels + ["я"], ensure_ascii=False), encoding="utf-8"
    )
    (TARGET / "reference-manifest.json").write_text(
        json.dumps(references, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        "Prepared pronoun",
        {part: extra["splits"].count(part) for part in ("train", "validation", "test")},
        flush=True,
    )


if __name__ == "__main__":
    main()

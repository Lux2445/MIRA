"""Build a reproducible 509-word vocabulary from real Slovo landmark sequences."""

import collections
import concurrent.futures
import copy
import csv
import hashlib
import json
import re
import sys

import ijson
import numpy as np
import prepare_live
from preprocessing import DATA, ROOT, sequence

TARGET = ROOT / "datasets/slovo-509"
TARGET.mkdir(exist_ok=True, parents=True)
OLD = json.loads((ROOT / "datasets/live-v2/classes.json").read_text(encoding="utf-8"))


def main():
    rows = list(csv.DictReader((DATA / "annotations.csv").open(encoding="utf-8"), delimiter="\t"))
    groups = collections.defaultdict(list)
    for r in rows:
        if re.fullmatch("[А-Яа-яЁё]{2,}[!]?", r["text"]):
            groups[r["text"]].append(r)
    # Disjoint people, fixed before extraction and training. Never select using test predictions.
    test_users = {r["user_id"] for r in rows if r["train"] == "False"}
    users = sorted({r["user_id"] for r in rows if r["train"] == "True"} - test_users)
    rng = np.random.default_rng(42)
    best = None
    for _ in range(1000):
        rng.shuffle(users)
        val = set(users[: max(1, len(users) // 5)])
        eligible = []
        for label, items in groups.items():
            counts = collections.Counter(
                (
                    "test"
                    if r["user_id"] in test_users
                    else "validation" if r["user_id"] in val else "train"
                )
                for r in items
            )
            if counts["train"] >= 7 and counts["validation"] >= 2 and counts["test"] >= 3:
                eligible.append(label)
        if set(OLD) <= set(eligible) and (best is None or len(eligible) > len(best[0])):
            best = (eligible, val.copy())
        if best and len(best[0]) >= 650:
            break
    if not best or len(best[0]) < 509:
        raise ValueError("Insufficient classes with independently held-out performers")
    eligible, val = best
    # Distribute additional words deterministically rather than taking one alphabet segment.
    priority = set(
        "Привет! спасибо нет мама папа брат сестра бабушка дедушка человек ребенок ребёнок я ты он она мы вы они мой твой кто что где когда почему как сколько хорошо плохо Плохо Пока еда хлеб молоко чай кофе сахар Соль мясо рыба суп яблоко книга школа учитель ученик работа врач больница машина автобус город улица магазин деньги время сегодня завтра вчера утро день вечер ночь год месяц неделя понедельник вторник среда четверг пятница суббота воскресенье весна лето осень зима красный синий зеленый белый черный большой маленький новый старый добрый злой красивый счастливый грустный идти бежать сидеть стоять спать пить есть говорить читать писать смотреть слушать понимать знать хотеть можно нельзя помогать".split()
    )
    extra = sorted(
        set(eligible) - set(OLD),
        key=lambda s: (s not in priority, hashlib.sha256(s.encode()).hexdigest()),
    )
    # Keep spare candidates in case landmark quality gates remove some classes.
    candidates = OLD + extra[:600]
    selected = {r["attachment_id"]: r for label in candidates for r in groups[label]}
    (TARGET / "selection.json").write_text(
        json.dumps(
            {
                "candidates": candidates,
                "validationUsers": sorted(val),
                "testUsers": sorted(test_users),
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    collected = collections.defaultdict(list)
    n = 0

    def records():
        if "--cached" in sys.argv:
            for path in TARGET.glob("*.json"):
                payload = json.loads(path.read_text(encoding="utf-8"))
                if "frames" in payload:
                    yield path.stem, payload["frames"]
        else:
            with (DATA / "landmarks.json").open("rb") as stream:
                yield from ijson.kvitems(stream, "", use_float=True)

    for key, raw in records():
        if key not in selected:
            continue
        row = selected[key]
        cache = ROOT / "datasets/live-v2" / f"{key}.json"
        if "--cached" in sys.argv:
            frames = raw
            source = "browser-hand-task" if cache.exists() else "official Slovo MediaPipe landmarks"
        elif cache.exists():
            frames = json.loads(cache.read_text(encoding="utf-8"))["frames"]
            source = "browser-hand-task"
        else:
            frames = [
                {
                    "leftHand": f.get("hand 1", []),
                    "rightHand": f.get("hand 2", []),
                    "aspectRatio": float(row["width"]) / float(row["height"]),
                }
                for f in raw
            ]
            source = "official Slovo MediaPipe landmarks"
        if (
            len(frames) < 8
            or sum(bool(f["leftHand"] or f["rightHand"]) for f in frames) < len(frames) * 0.5
        ):
            continue
        part = (
            "test"
            if row["user_id"] in test_users
            else "validation" if row["user_id"] in val else "train"
        )
        payload = {"row": row, "frames": frames, "source": source, "split": part}
        (TARGET / f"{key}.json").write_text(
            json.dumps(payload, ensure_ascii=False), encoding="utf-8"
        )
        collected[row["text"]].append((key, row, part))
        n += 1
        if n % 500 == 0:
            print("Accepted landmark sequences", n, flush=True)
    good = []
    for label in candidates:
        counts = collections.Counter(p for _, _, p in collected[label])
        if counts["train"] >= 5 and counts["validation"] >= 1 and counts["test"] >= 2:
            good.append(label)
    if not set(OLD) <= set(good) or len(good) < 509:
        raise ValueError("Quality gate leaves fewer than 509 classes")
    labels = OLD + [label for label in good if label not in OLD][:500]
    xs = []
    ys = []
    people = []
    official = []
    ids = []
    splits = []
    references = []
    for index, label in enumerate(labels):
        items = collected[label]
        for key, row, part in items:
            frames = json.loads((TARGET / f"{key}.json").read_text(encoding="utf-8"))["frames"]
            xs.append(sequence(frames, version=2))
            ys.append(index)
            people.append(row["user_id"])
            official.append(row["train"] == "True")
            ids.append(key)
            splits.append(part)
        # Reference chosen from training, so browser fixture tests are explicitly not held-out metrics.
        key, row, _ = next(item for item in items if item[2] == "train")
        references.append(
            {
                "label": label,
                "sourceId": key,
                "userId": row["user_id"],
                "filePath": f"videos/{key}.mp4",
                "source": prepare_live.URL,
                "license": "Slovo custom attribution-sharealike; datasets/slovo/license.pdf",
            }
        )
        if index % 50 == 0:
            print("Prepared classes", index + 1, "/509", flush=True)
    np.savez_compressed(
        TARGET / "processed.npz",
        x=np.stack(xs),
        y=np.array(ys),
        users=np.array(people),
        official=np.array(official),
        ids=np.array(ids),
        splits=np.array(splits),
    )
    (TARGET / "classes.json").write_text(json.dumps(labels, ensure_ascii=False), encoding="utf-8")
    (TARGET / "reference-manifest.json").write_text(
        json.dumps(references, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (TARGET / "metadata.json").write_text(
        json.dumps(
            {
                "featureVersion": 2,
                "classes": len(labels),
                "newClasses": 500,
                "samples": len(xs),
                "splits": dict(collections.Counter(splits)),
                "source": "Official Slovo MediaPipe hand landmarks; previous nine classes use re-extracted browser hand task where available",
                "selection": "metadata and coverage only; no model test predictions used",
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print("Dataset ready", len(labels), len(xs), flush=True)
    prepare_live.TARGET = TARGET
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for i, key in enumerate(
            pool.map(prepare_live.fetch, prepare_live.entries({r["sourceId"] for r in references}))
        ):
            if i % 50 == 0:
                print("Reference videos", i + 1, "/509", flush=True)
    print("DONE: dataset and 509 CRC-verified reference videos", flush=True)


if __name__ == "__main__":
    main()

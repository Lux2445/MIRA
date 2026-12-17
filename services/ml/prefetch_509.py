"""Fetch references while feature preparation runs; the main pipeline rechecks CRC."""

import collections
import concurrent.futures
import csv
import json

import prepare_live
from preprocessing import DATA, ROOT

target = ROOT / "datasets/slovo-509"
plan = json.loads((target / "selection.json").read_text(encoding="utf-8"))
rows = {
    r["attachment_id"]: r
    for r in csv.DictReader((DATA / "annotations.csv").open(encoding="utf-8"), delimiter="\t")
}
val = set(plan["validationUsers"])
test = set(plan["testUsers"])
groups = collections.defaultdict(list)
for path in target.glob("*.json"):
    if path.stem not in rows:
        continue
    row = rows[path.stem]
    part = "test" if row["user_id"] in test else "validation" if row["user_id"] in val else "train"
    groups[row["text"]].append((path.stem, part))
good = []
for label in plan["candidates"]:
    counts = collections.Counter(part for _, part in groups[label])
    if counts["train"] >= 5 and counts["validation"] >= 1 and counts["test"] >= 2:
        good.append(label)
old = json.loads((ROOT / "datasets/live-v2/classes.json").read_text(encoding="utf-8"))
labels = old + [label for label in good if label not in old][:500]
ids = {next(key for key, part in groups[label] if part == "train") for label in labels}
prepare_live.TARGET = target
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    for index, key in enumerate(pool.map(prepare_live.fetch, prepare_live.entries(ids))):
        if index % 50 == 0:
            print("Prefetched", index + 1, "/", len(ids), flush=True)
print("Reference prefetch complete", flush=True)

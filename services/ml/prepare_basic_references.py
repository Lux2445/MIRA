"""Import actual annotated samples for conversational words, without claiming training."""

import csv
import json

import prepare_live
from preprocessing import DATA, ROOT

target = ROOT / "datasets/basic-conversation"
target.mkdir(exist_ok=True)
prepare_live.TARGET = target
labels = ["делать"]
rows = list(csv.DictReader((DATA / "annotations.csv").open(encoding="utf-8"), delimiter="\t"))
selected = [
    next(r for r in rows if r["text"] == label and r["train"] == "True") for label in labels
]
for entry in prepare_live.entries({r["attachment_id"] for r in selected}):
    prepare_live.fetch(entry)
manifest = [
    {
        "label": r["text"],
        "filePath": f"videos/{r['attachment_id']}.mp4",
        "source": prepare_live.URL,
        "sourceId": r["attachment_id"],
        "license": "Slovo custom attribution-sharealike; datasets/slovo/license.pdf",
    }
    for r in selected
]
(target / "reference-manifest.json").write_text(
    json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
)
print("Prepared", len(manifest), "references; recognition model unchanged")

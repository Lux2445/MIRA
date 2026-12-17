"""Fetch only annotated reference clips, with ZIP64 HTTP Range and CRC validation."""

import binascii
import csv
import json
import pathlib
import struct
import urllib.request
import zlib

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
root = pathlib.Path(__file__).resolve().parents[2] / "datasets" / "slovo"
url = "https://rndml-team-cv.obs.ru-moscow-1.hc.sbercloud.ru/datasets/slovo/slovo.zip"
rows = list(csv.DictReader((root / "annotations.csv").open(encoding="utf-8"), delimiter="\t"))
chosen = {}
for r in rows:
    if r["text"] in LABELS and r["text"] not in chosen:
        chosen[r["text"]] = r
ids = {r["attachment_id"]: r for r in chosen.values()}
data = (root / "zip-tail.bin").read_bytes()
p = 0
manifest = []
(root / "references").mkdir(exist_ok=True)
while True:
    p = data.find(b"PK\x01\x02", p)
    if p < 0:
        break
    h = struct.unpack_from("<4s6H3I5H2I", data, p)
    name = data[p + 46 : p + 46 + h[10]].decode()
    extra = data[p + 46 + h[10] : p + 46 + h[10] + h[11]]
    p += 46 + h[10] + h[11] + h[12]
    key = pathlib.Path(name).stem
    if key not in ids:
        continue
    off = h[-1]
    size = h[8]
    q = 0
    while q < len(extra):
        tag, n = struct.unpack_from("<HH", extra, q)
        if tag == 1:
            off = struct.unpack_from("<Q", extra, q + 4)[0]
        q += 4 + n
    req = urllib.request.Request(url, headers={"Range": f"bytes={off}-{off+size+4096}"})
    b = urllib.request.urlopen(req, timeout=90).read()
    local = struct.unpack_from("<4s5H3I2H", b)
    start = 30 + local[-2] + local[-1]
    raw = b[start : start + size]
    if h[4] == 8:
        raw = zlib.decompress(raw, -15)
    assert binascii.crc32(raw) & 0xFFFFFFFF == h[7], name
    path = root / "references" / pathlib.Path(name).name
    path.write_bytes(raw)
    r = ids[key]
    manifest.append(
        {
            "label": r["text"],
            "filePath": str(path.relative_to(root)),
            "source": url,
            "sourceId": key,
            "userId": r["user_id"],
            "license": "Slovo custom attribution-sharealike; datasets/slovo/license.pdf",
            "description": "Slovo dataset annotated isolated sign; not individually linguist-verified",
        }
    )
    print(r["text"], len(raw), flush=True)
(root / "reference-manifest.json").write_text(
    json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
)

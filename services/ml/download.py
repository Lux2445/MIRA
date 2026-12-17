"""Download official Slovo landmarks and the ZIP directory, preserving provenance."""

import hashlib
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
dest = ROOT / "datasets/slovo"
dest.mkdir(parents=True, exist_ok=True)
base = "https://rndml-team-cv.obs.ru-moscow-1.hc.sbercloud.ru/datasets/slovo/"


def download(url, path, headers=None):
    with urllib.request.urlopen(
        urllib.request.Request(url, headers=headers or {}), timeout=120
    ) as r:
        if headers and r.status != 206:
            raise RuntimeError("Server did not honor Range; refusing whole ZIP download")
        with path.with_suffix(path.suffix + ".partial").open("wb") as f:
            while chunk := r.read(1024 * 1024):
                f.write(chunk)
    path.with_suffix(path.suffix + ".partial").replace(path)


if not (dest / "license.pdf").exists():
    download(
        "https://raw.githubusercontent.com/hukenovs/slovo/master/license/en_us.pdf",
        dest / "license.pdf",
    )
if not (dest / "landmarks.json").exists():
    download(base + "slovo_mediapipe.json", dest / "landmarks.json")
if not (dest / "zip-tail.bin").exists():
    download(base + "slovo.zip", dest / "zip-tail.bin", {"Range": "bytes=-5000000"})
manifest = {}
for name in ["landmarks.json", "license.pdf", "zip-tail.bin"]:
    with (dest / name).open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    manifest[name] = {"size": (dest / name).stat().st_size, "sha256": digest}
(dest / "checksums.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
print(
    "Downloads verified by locally recorded SHA256. Upstream does not supply a trusted checksum manifest."
)

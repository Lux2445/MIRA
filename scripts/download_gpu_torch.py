"""Download the official pinned wheel in validated ranges, then verify index SHA256."""

import concurrent.futures
import hashlib
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parents[1] / ".runtime/wheels"
root.mkdir(exist_ok=True)
name = "torch-2.5.1+cu124-cp312-cp312-win_amd64.whl"
index = (
    urllib.request.urlopen("https://download.pytorch.org/whl/cu124/torch/", timeout=30)
    .read()
    .decode()
)
link = next(
    link for link in re.findall(r'href="([^"]+)"', index) if name in urllib.parse.unquote(link)
)
digest = link.split("#sha256=")[1]
url = "https://download.pytorch.org/whl/cu124/" + urllib.parse.quote(name)
with urllib.request.urlopen(
    urllib.request.Request(url, headers={"Range": "bytes=0-0"}), timeout=30
) as response:
    total = int(response.headers["Content-Range"].split("/")[-1])
chunk = 8 * 1024 * 1024
path = root / name
partial = path.with_suffix(".partial")
marker = path.with_suffix(".chunks.json")
completed = set(json.loads(marker.read_text())) if marker.exists() and partial.exists() else set()


def get(start):
    end = min(total - 1, start + chunk - 1)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(
                urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}"}), timeout=60
            ) as response:
                if (
                    response.status != 206
                    or response.headers.get("Content-Range") != f"bytes {start}-{end}/{total}"
                ):
                    raise ValueError("Incorrect range")
                data = response.read()
            if len(data) != end - start + 1:
                raise ValueError("Truncated range")
            return start, data
        except Exception:
            if attempt == 3:
                raise
    return None


with (
    partial.open("r+b" if partial.exists() else "w+b") as output,
    concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool,
):
    output.truncate(total)
    jobs = [pool.submit(get, start) for start in range(0, total, chunk) if start not in completed]
    for future in concurrent.futures.as_completed(jobs):
        start, data = future.result()
        output.seek(start)
        output.write(data)
        output.flush()
        completed.add(start)
        marker.write_text(json.dumps(sorted(completed)))
        if len(completed) % 20 == 0:
            print(
                "Downloaded",
                round(min(total, len(completed) * chunk) / total * 100, 1),
                "%",
                flush=True,
            )
with partial.open("rb") as stream:
    actual = hashlib.file_digest(stream, "sha256").hexdigest()
if actual != digest:
    raise ValueError("Official SHA256 mismatch")
partial.replace(path)
print("Official wheel SHA256 verified", path, flush=True)

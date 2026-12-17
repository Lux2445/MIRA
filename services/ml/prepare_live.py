"""Re-extract actual Slovo videos with the exact hand task used by the browser."""

import binascii
import concurrent.futures
import csv
import json
import struct
import time
import urllib.request
import zlib
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from preprocessing import DATA, ROOT, sequence

TARGET = ROOT / "datasets/live-v2"
TARGET.mkdir(exist_ok=True, parents=True)
URL = "https://rndml-team-cv.obs.ru-moscow-1.hc.sbercloud.ru/datasets/slovo/slovo.zip"


def entries(ids):
    data = (DATA / "zip-tail.bin").read_bytes()
    p = 0
    while True:
        p = data.find(b"PK\x01\x02", p)
        if p < 0:
            return
        h = struct.unpack_from("<4s6H3I5H2I", data, p)
        name = data[p + 46 : p + 46 + h[10]].decode()
        extra = data[p + 46 + h[10] : p + 46 + h[10] + h[11]]
        p += 46 + h[10] + h[11] + h[12]
        key = Path(name).stem
        if key not in ids:
            continue
        off = h[-1]
        q = 0
        while q < len(extra):
            tag, n = struct.unpack_from("<HH", extra, q)
            if tag == 1:
                off = struct.unpack_from("<Q", extra, q + 4)[0]
            q += 4 + n
        yield key, off, h[8], h[4], h[7]


def fetch(entry):
    key, off, size, method, crc = entry
    folder = TARGET / "videos"
    folder.mkdir(exist_ok=True)
    path = folder / (key + ".mp4")
    if path.exists() and binascii.crc32(path.read_bytes()) & 0xFFFFFFFF == crc:
        return key
    reference = DATA / "references" / (key + ".mp4")
    if reference.exists():
        raw = reference.read_bytes()
    else:
        for attempt in range(4):
            try:
                req = urllib.request.Request(URL, headers={"Range": f"bytes={off}-{off+size+4096}"})
                with urllib.request.urlopen(req, timeout=45) as r:
                    if r.status != 206:
                        raise ValueError("Range ignored")
                    b = r.read()
                local = struct.unpack_from("<4s5H3I2H", b)
                start = 30 + local[-2] + local[-1]
                raw = b[start : start + size]
                if method == 8:
                    raw = zlib.decompress(raw, -15)
                break
            except Exception:
                if attempt == 3:
                    raise
    if binascii.crc32(raw) & 0xFFFFFFFF != crc:
        raise ValueError("CRC mismatch " + key)
    path.write_bytes(raw)
    return key


def extract(row):
    key = row["attachment_id"]
    cache = TARGET / (key + ".json")
    if cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    cap = cv2.VideoCapture(str(TARGET / "videos" / (key + ".mp4")))
    fps = cap.get(cv2.CAP_PROP_FPS)
    frames = []
    i = 0
    if not cap.isOpened() or fps <= 0:
        raise ValueError("Invalid video " + key)
    options = mp.tasks.vision.HandLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(
            model_asset_path=str(ROOT / "apps/web/public/vision/hand.task")
        ),
        running_mode=mp.tasks.vision.RunningMode.VIDEO,
        num_hands=2,
    )
    with mp.tasks.vision.HandLandmarker.create_from_options(options) as detector:
        while True:
            ok, image = cap.read()
            if not ok:
                break
            timestamp = round(i / fps * 1000)
            i += 1
            if (i - 1) % max(1, round(fps / 12)):
                continue
            height, width = image.shape[:2]
            image = cv2.resize(image, (640, round(height * 640 / width)))
            result = detector.detect_for_video(
                mp.Image(
                    image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
                ),
                timestamp,
            )
            frame = {"leftHand": [], "rightHand": [], "aspectRatio": width / height}
            for points, hand in zip(result.hand_landmarks, result.handedness):
                frame["leftHand" if hand[0].category_name == "Left" else "rightHand"] = [
                    {"x": p.x, "y": p.y, "z": p.z} for p in points
                ]
            frames.append(frame)
    cap.release()
    payload = {"row": row, "frames": frames}
    cache.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return payload


def main():
    labels = json.loads((DATA / "classes.json").read_text(encoding="utf-8"))
    rows = [
        r
        for r in csv.DictReader((DATA / "annotations.csv").open(encoding="utf-8"), delimiter="\t")
        if r["text"] in labels
    ]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for i, key in enumerate(pool.map(fetch, entries({r["attachment_id"] for r in rows}))):
            if i % 20 == 0:
                print("Downloaded", i + 1, "/", len(rows), flush=True)
    xs = []
    ys = []
    users = []
    official = []
    ids = []
    rejected = []
    # Single extractor keeps RAM bounded; camera and API can remain running.
    for i, row in enumerate(rows):
        sample = extract(row)
        frames = sample["frames"]
        coverage = sum(bool(f["leftHand"] or f["rightHand"]) for f in frames) / max(1, len(frames))
        if len(frames) < 8 or coverage < 0.5:
            rejected.append(row["attachment_id"])
            continue
        xs.append(sequence(frames, version=2))
        ys.append(labels.index(row["text"]))
        users.append(row["user_id"])
        official.append(row["train"] == "True")
        ids.append(row["attachment_id"])
        if i % 20 == 0:
            print("Extracted", i + 1, "/", len(rows), flush=True)
    np.savez_compressed(
        TARGET / "processed.npz",
        x=np.stack(xs),
        y=np.array(ys),
        users=np.array(users),
        official=np.array(official),
        ids=np.array(ids),
    )
    (TARGET / "classes.json").write_text(json.dumps(labels, ensure_ascii=False), encoding="utf-8")
    (TARGET / "quality.json").write_text(
        json.dumps({"accepted": len(xs), "rejected": rejected}), encoding="utf-8"
    )
    print("Prepared live-v2", len(xs), "real clips", flush=True)


if __name__ == "__main__":
    main()

"""Extract torso anchors from original clips; keep the existing 509-class split."""

import concurrent.futures
import json
import os
import shutil
import time
from pathlib import Path

import numpy as np
import prepare_live
from preprocessing import ROOT

TARGET = ROOT / "datasets/slovo-body"
BASE = ROOT / "datasets/slovo-509"
detector = None


def init_worker():
    global detector
    import cv2
    import mediapipe as mp

    cv2.setNumThreads(1)
    options = mp.tasks.vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(
            model_asset_path=str(ROOT / "apps/web/public/vision/pose.task")
        ),
        running_mode=mp.tasks.vision.RunningMode.IMAGE,
        num_poses=1,
    )
    detector = mp.tasks.vision.PoseLandmarker.create_from_options(options)


def download(entry):
    key = entry[0]
    dest = TARGET / "videos" / f"{key}.mp4"
    if not dest.exists():
        for folder in [BASE / "videos", ROOT / "datasets/live-v2/videos"]:
            source = folder / f"{key}.mp4"
            if source.exists():
                shutil.copyfile(source, dest)
                break
    prepare_live.TARGET = TARGET
    return prepare_live.fetch(entry)


def extract(key):
    import cv2
    import mediapipe as mp

    path = TARGET / f"{key}.json"
    if path.exists():
        return key
    cap = cv2.VideoCapture(str(TARGET / "videos" / f"{key}.mp4"))
    fps = cap.get(cv2.CAP_PROP_FPS)
    count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
    if fps <= 0 or count < 1:
        raise ValueError("Invalid clip " + key)
    anchors = []
    try:
        for index in range(0, int(count), max(1, round(fps))):
            cap.set(cv2.CAP_PROP_POS_FRAMES, index)
            ok, image = cap.read()
            if not ok:
                raise ValueError("Cannot decode " + key)
            h, w = image.shape[:2]
            image = cv2.resize(image, (640, round(h * 640 / w)))
            result = detector.detect(
                mp.Image(
                    image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
                )
            )
            pose = (
                [{"x": p.x, "y": p.y, "z": p.z} for p in result.pose_landmarks[0]]
                if result.pose_landmarks
                else []
            )
            anchors.append({"fraction": index / max(1, count - 1), "pose": pose})
    finally:
        cap.release()
    temporary = path.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(
            {
                "id": key,
                "anchors": anchors,
                "source": "Slovo original video; pose.task; 640px; one sample per second",
            }
        ),
        encoding="utf-8",
    )
    temporary.replace(path)
    return key


def main():
    TARGET.mkdir(exist_ok=True)
    (TARGET / "videos").mkdir(exist_ok=True)
    data = np.load(BASE / "processed.npz")
    ids = data["ids"].tolist()
    entries = list(prepare_live.entries(set(ids)))
    if len(entries) != len(ids):
        raise ValueError("Missing archive entries")
    started = time.time()
    completed = 0
    with (
        concurrent.futures.ProcessPoolExecutor(
            max_workers=4, initializer=init_worker
        ) as extractors,
        concurrent.futures.ThreadPoolExecutor(max_workers=24) as downloads,
    ):
        pending = {}
        downloaded = 0
        # One slow remote request must not block replenishing all the other connections.
        for future in concurrent.futures.as_completed(
            [downloads.submit(download, entry) for entry in entries]
        ):
            key = future.result()
            pending[extractors.submit(extract, key)] = key
            downloaded += 1
            # Bounded queue keeps downloads and extraction overlapped without unbounded RAM.
            while len(pending) > 480:
                done, _ = concurrent.futures.wait(
                    pending, return_when=concurrent.futures.FIRST_COMPLETED
                )
                for future in done:
                    future.result()
                    del pending[future]
                    completed += 1
            if downloaded % 100 == 0:
                report = {
                    "completed": completed,
                    "downloadedOrQueued": downloaded,
                    "total": len(ids),
                    "elapsedSeconds": round(time.time() - started),
                }
                (TARGET / "status.json").write_text(json.dumps(report), encoding="utf-8")
                print(json.dumps(report), flush=True)
        for future in concurrent.futures.as_completed(pending):
            future.result()
            completed += 1
    report = {
        "completed": completed,
        "total": len(ids),
        "status": "completed",
        "elapsedSeconds": round(time.time() - started),
    }
    (TARGET / "status.json").write_text(json.dumps(report), encoding="utf-8")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()

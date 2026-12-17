"""Re-extract 509-word clips using the browser hand task at 12 fps, preserving splits."""

import argparse
import concurrent.futures
import json
import time

import numpy as np
from preprocessing import ROOT, sequence

TARGET = ROOT / "datasets/slovo-camera-509"
BASE = ROOT / "datasets/slovo-509"


def extract(key):
    import cv2
    import mediapipe as mp

    cv2.setNumThreads(1)
    path = TARGET / f"{key}.json"
    if path.exists():
        return key
    source = json.loads((BASE / f"{key}.json").read_text(encoding="utf-8"))
    anchors = json.loads((ROOT / "datasets/slovo-body" / f"{key}.json").read_text())["anchors"]
    cap = cv2.VideoCapture(str(ROOT / "datasets/slovo-body/videos" / f"{key}.mp4"))
    fps = cap.get(cv2.CAP_PROP_FPS)
    count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
    if fps <= 0 or count < 1:
        raise ValueError("Invalid video " + key)
    options = mp.tasks.vision.HandLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(
            model_asset_path=str(ROOT / "apps/web/public/vision/hand.task")
        ),
        running_mode=mp.tasks.vision.RunningMode.VIDEO,
        num_hands=2,
    )
    frames = []
    i = 0
    try:
        with mp.tasks.vision.HandLandmarker.create_from_options(options) as detector:
            while True:
                ok, img = cap.read()
                if not ok:
                    break
                index = i
                i += 1
                if index % max(1, round(fps / 12)):
                    continue
                h, w = img.shape[:2]
                img = cv2.resize(img, (640, round(h * 640 / w)))
                result = detector.detect_for_video(
                    mp.Image(
                        image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
                    ),
                    round(index / fps * 1000),
                )
                pose = next(
                    (
                        a["pose"]
                        for a in reversed(anchors)
                        if a["fraction"] <= index / max(1, count - 1)
                    ),
                    [],
                )
                frame = {"leftHand": [], "rightHand": [], "pose": pose, "aspectRatio": w / h}
                for points, hand in zip(result.hand_landmarks, result.handedness):
                    frame["leftHand" if hand[0].category_name == "Left" else "rightHand"] = [
                        {"x": p.x, "y": p.y, "z": p.z} for p in points
                    ]
                frames.append(frame)
    finally:
        cap.release()
    if not frames:
        raise ValueError("Empty video " + key)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(
            {
                **source,
                "frames": frames,
                "source": "Browser hand.task; 640px; 12fps; cached shoulder anchors",
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    temporary.replace(path)
    return key


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--limit", type=int)
    p.add_argument("--workers", type=int, default=4)
    a = p.parse_args()
    TARGET.mkdir(exist_ok=True)
    d = np.load(BASE / "processed-v5.npz")
    ids = d["ids"].tolist()
    selected = ids[: a.limit] if a.limit else ids
    started = time.time()
    pending = [key for key in selected if not (TARGET / f"{key}.json").exists()]
    completed = len(selected) - len(pending)
    with concurrent.futures.ProcessPoolExecutor(max_workers=a.workers) as pool:
        for future in concurrent.futures.as_completed(
            [pool.submit(extract, key) for key in pending]
        ):
            future.result()
            completed += 1
            if completed % 50 == 0:
                report = {
                    "completed": completed,
                    "total": len(selected),
                    "elapsedSeconds": round(time.time() - started),
                    "status": "extracting",
                }
                (TARGET / "status.json").write_text(json.dumps(report))
                print(json.dumps(report), flush=True)
    if not a.limit:
        features = []
        for index, key in enumerate(ids):
            features.append(
                sequence(
                    json.loads((TARGET / f"{key}.json").read_text(encoding="utf-8"))["frames"],
                    version=5,
                )
            )
            if (index + 1) % 1000 == 0:
                report = {
                    "completed": len(ids),
                    "total": len(ids),
                    "featuresPrepared": index + 1,
                    "elapsedSeconds": round(time.time() - started),
                    "status": "building-features",
                }
                (TARGET / "status.json").write_text(json.dumps(report))
                print(json.dumps(report), flush=True)
        x = np.asarray(features, dtype=np.float32)
        np.savez_compressed(
            TARGET / "processed-v5.npz", **{k: x if k == "x" else d[k] for k in d.files}
        )
        (TARGET / "classes.json").write_bytes((BASE / "classes.json").read_bytes())
    report = {
        "completed": completed,
        "total": len(selected),
        "elapsedSeconds": round(time.time() - started),
        "status": "benchmark-completed" if a.limit else "completed",
    }
    (TARGET / "status.json").write_text(json.dumps(report))
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()

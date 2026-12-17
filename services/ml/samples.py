"""Quality-gated extraction from consented, reviewed local training videos."""

import json
import os
import threading
from pathlib import Path

from preprocessing import ROOT, sequence

extract_lock = threading.Lock()


def prepare_sample(sample, output_dir=None):
    import cv2
    import mediapipe as mp
    import numpy as np

    path = Path(sample.filePath).resolve()
    allowed = Path(os.environ.get("UPLOAD_DIR", ROOT / "datasets/uploads")).resolve()
    if not path.is_relative_to(allowed) or path.suffix.lower() not in [".mp4", ".webm"]:
        raise ValueError("Only reviewed video files inside the upload directory are accepted")
    cap = cv2.VideoCapture(str(path))
    frames = []
    decoded = 0
    tracked = 0
    if not cap.isOpened():
        raise ValueError("Video cannot be decoded")
    try:
        fps = cap.get(cv2.CAP_PROP_FPS)
        if not 1 <= fps <= 240:
            raise ValueError("Invalid video frame rate")
        if cap.get(cv2.CAP_PROP_FRAME_COUNT) / fps > 60:
            raise ValueError("Video must be at most 60 seconds")
        options = mp.tasks.vision.HandLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(
                model_asset_path=str(ROOT / "apps/web/public/vision/hand.task")
            ),
            running_mode=mp.tasks.vision.RunningMode.VIDEO,
            num_hands=2,
        )
        pose_options = mp.tasks.vision.PoseLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(
                model_asset_path=str(ROOT / "apps/web/public/vision/pose.task")
            ),
            running_mode=mp.tasks.vision.RunningMode.IMAGE,
            num_poses=1,
        )
        with (
            extract_lock,
            mp.tasks.vision.HandLandmarker.create_from_options(options) as detector,
            mp.tasks.vision.PoseLandmarker.create_from_options(pose_options) as pose_detector,
        ):
            last_pose = -1.0
            pose = []
            while decoded < 1800:
                ok, image = cap.read()
                if not ok:
                    break
                decoded += 1
                if decoded / fps > 60:
                    raise ValueError("Video must be at most 60 seconds")
                if (decoded - 1) % max(1, round(fps / 12)):
                    continue
                height, width = image.shape[:2]
                image = cv2.resize(image, (640, round(height * 640 / width)))
                mp_image = mp.Image(
                    image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
                )
                result = detector.detect_for_video(mp_image, round((decoded - 1) / fps * 1000))
                if (decoded - 1) / fps - last_pose >= 1:
                    pose_result = pose_detector.detect(mp_image)
                    last_pose = (decoded - 1) / fps
                    pose = (
                        [{"x": p.x, "y": p.y, "z": p.z} for p in pose_result.pose_landmarks[0]]
                        if pose_result.pose_landmarks
                        else []
                    )
                frame = {
                    "leftHand": [],
                    "rightHand": [],
                    "pose": pose,
                    "face": [],
                    "aspectRatio": width / height,
                }
                for points, hand in zip(result.hand_landmarks, result.handedness):
                    frame["leftHand" if hand[0].category_name == "Left" else "rightHand"] = [
                        {"x": p.x, "y": p.y, "z": p.z} for p in points
                    ]
                tracked += bool(frame["leftHand"] or frame["rightHand"])
                frames.append(frame)
    finally:
        cap.release()
    if len(frames) < 8 or tracked / len(frames) < 0.5:
        raise ValueError("Insufficient tracked hands: need >=8 frames and hands in >=50% of frames")
    features = sequence(frames, version=2)
    if not np.isfinite(features).all():
        raise ValueError("Non-finite features")
    dest = Path(output_dir) if output_dir is not None else ROOT / "datasets/custom"
    dest.mkdir(parents=True, exist_ok=True)
    payload = {
        "id": sample.id,
        "label": sample.label,
        "performerId": sample.performerId,
        "frames": frames,
        "featureVersion": 2,
        "source": str(path),
        "quality": {
            "decodedFrames": decoded,
            "sampledFrames": len(frames),
            "handCoverage": tracked / len(frames),
        },
    }
    temporary = dest / (sample.id + ".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    temporary.replace(dest / (sample.id + ".json"))
    return {"id": sample.id, "status": "prepared", "quality": payload["quality"]}

"""Extract motion for MIRA's local 3D dictionary from Slovo reference clips."""

import json
import math
from pathlib import Path

import cv2
import mediapipe as mp

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "datasets/slovo-509"
OUT = ROOT / "apps/api/avatar"
POSE_POINTS = (0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24)
FPS = 20


def model_options(name):
    return dict(
        base_options=mp.tasks.BaseOptions(
            model_asset_path=str(ROOT / f"apps/web/public/vision/{name}.task")
        ),
        running_mode=mp.tasks.vision.RunningMode.VIDEO,
    )


def motion(path):
    capture = cv2.VideoCapture(str(path))
    fps = capture.get(cv2.CAP_PROP_FPS)
    if not math.isfinite(fps) or fps <= 0:
        capture.release()
        raise ValueError(f"Cannot open {path}")
    frames = []
    try:
        with (
            mp.tasks.vision.PoseLandmarker.create_from_options(
                mp.tasks.vision.PoseLandmarkerOptions(**model_options("pose"))
            ) as pose_model,
            mp.tasks.vision.HandLandmarker.create_from_options(
                mp.tasks.vision.HandLandmarkerOptions(**model_options("hand"), num_hands=2)
            ) as hand_model,
        ):
            for index in range(math.ceil(capture.get(cv2.CAP_PROP_FRAME_COUNT) * FPS / fps)):
                capture.set(cv2.CAP_PROP_POS_FRAMES, round(index * fps / FPS))
                ok, image = capture.read()
                if not ok:
                    break
                h, w = image.shape[:2]
                image = cv2.resize(image, (640, round(h * 640 / w)))
                rgb = mp.Image(
                    image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
                )
                timestamp = round(index * 1000 / FPS)
                pose_result = pose_model.detect_for_video(rgb, timestamp)
                hand_result = hand_model.detect_for_video(rgb, timestamp)
                if not pose_result.pose_landmarks:
                    frames.append(None)
                    continue
                pose = pose_result.pose_landmarks[0]
                aspect = w / h
                left, right = pose[11], pose[12]
                center = [(left.x + right.x) / 2, (left.y + right.y) / 2, (left.z + right.z) / 2]
                span = math.hypot((left.x - right.x) * aspect, left.y - right.y)
                if span < 0.025:
                    frames.append(None)
                    continue

                def project(p, depth):
                    return [
                        round((p.x - center[0]) * aspect / span, 3),
                        round((center[1] - p.y) / span, 3),
                        round((center[2] - depth) * aspect / span * 0.68, 3),
                    ]

                points = [project(pose[i], pose[i].z) for i in POSE_POINTS]
                # Match image-space wrists jointly. Handedness can flip under occlusion.
                candidates = sorted(
                    (
                        math.hypot((hand[0].x - pose[wrist].x) * aspect,
                                   hand[0].y - pose[wrist].y) / span,
                        side,
                        hand_index,
                    )
                    for side, wrist in enumerate((15, 16))
                    for hand_index, hand in enumerate(hand_result.hand_landmarks)
                )
                hands = [None, None]
                used = set()
                for distance, side, hand_index in candidates:
                    if distance > 0.48 or hands[side] is not None or hand_index in used:
                        continue
                    hand = hand_result.hand_landmarks[hand_index]
                    wrist_depth = pose[15 + side].z
                    hands[side] = [project(p, wrist_depth + p.z - hand[0].z) for p in hand]
                    used.add(hand_index)
                frames.append([points, *hands])
    finally:
        capture.release()
    if not frames or sum(frame is not None for frame in frames) < len(frames) * 0.8:
        raise ValueError(f"Insufficient pose tracking for {path}")
    if not any(any(frame[1:]) for frame in frames if frame):
        raise ValueError(f"No tracked hands in {path}")
    return frames


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    references = json.loads((DATA / "reference-manifest.json").read_text(encoding="utf-8"))
    picks = {"да": "yes", "привет": "hello", "мир": "world", "добрый": "kind"}
    catalog = {}
    for ref in references:
        label = ref["label"].lower().rstrip("!")
        if label not in picks:
            continue
        clip_id = picks[label]
        frames = motion(DATA / ref["filePath"])
        (OUT / f"{clip_id}.json").write_text(
            json.dumps({"fps": FPS, "frames": frames}, separators=(",", ":")), encoding="utf-8"
        )
        catalog[label] = {"id": clip_id, "sourceId": ref["sourceId"]}
        print(label, len(frames), sum(bool(frame and any(frame[1:])) for frame in frames), flush=True)
    if catalog.keys() != picks.keys():
        raise ValueError("Missing Slovo reference clips")
    (OUT / "catalog.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()

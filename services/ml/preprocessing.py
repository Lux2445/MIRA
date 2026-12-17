from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "datasets" / "slovo"
MODELS = ROOT / "models"
STEPS = 32
FEATURES = 328
JOINTS = np.array(
    [
        (0, 1, 2),
        (1, 2, 3),
        (2, 3, 4),
        (0, 5, 6),
        (5, 6, 7),
        (6, 7, 8),
        (0, 9, 10),
        (9, 10, 11),
        (10, 11, 12),
        (0, 13, 14),
        (13, 14, 15),
        (14, 15, 16),
        (0, 17, 18),
        (17, 18, 19),
        (18, 19, 20),
    ]
)


def body_reference(frame):
    pose = frame.get("pose", [])
    if len(pose) < 13:
        return None
    shoulders = np.array(
        [[pose[i]["x"] * float(frame.get("aspectRatio", 1.0)), pose[i]["y"]] for i in (11, 12)],
        dtype=np.float32,
    )
    scale = float(np.linalg.norm(shoulders[0] - shoulders[1]))
    return (shoulders.mean(0), scale) if scale >= 0.05 else None


def mirror_sequence(features):
    positions = features[:, :164].copy().reshape(STEPS, 2, 82)
    positions[:, :, :63:3] *= -1
    positions[:, :, 63] *= -1
    both = (positions[:, 0, 66] > 0) & (positions[:, 1, 66] > 0)
    positions[both] = positions[both, ::-1, :]
    positions = positions.reshape(STEPS, 164)
    return np.concatenate([positions, np.diff(positions, axis=0, prepend=positions[:1])], axis=1)


def sequence(frames, version=1):
    """Image-x ordering avoids undocumented Slovo hand IDs. No handedness assumptions."""
    out = []
    if len(frames) > STEPS:
        frames = [frames[i] for i in np.rint(np.linspace(0, len(frames) - 1, STEPS)).astype(int)]
    global_center = np.zeros(2, dtype=np.float32)
    global_scale = 1.0
    if version == 4:
        wrists = []
        scales = []
        for frame in frames:
            for key in ("hand 1", "hand 2", "leftHand", "rightHand"):
                if len(frame.get(key, [])) != 21:
                    continue
                h = np.array([[p["x"], p["y"]] for p in frame[key]], dtype=np.float32)
                h[:, 0] *= float(frame.get("aspectRatio", 1.0))
                wrists.append(h[0])
                scales.append(np.linalg.norm(h[9] - h[0]))
        if wrists:
            global_center = np.mean(wrists, axis=0)
            global_scale = max(float(np.median(scales)), 0.025)
    for frame in frames:
        hands = [
            np.array([[float(p[k]) for k in ("x", "y", "z")] for p in value], dtype=np.float32)
            for key, value in frame.items()
            if key in ("hand 1", "hand 2", "leftHand", "rightHand") and len(value) == 21
        ]
        hands.sort(key=lambda h: float(h[0, 0]))
        if version >= 2:
            for h in hands:
                h[:, [0, 2]] *= float(frame.get("aspectRatio", 1.0))
        center = np.mean([h[0, :2] for h in hands], axis=0) if hands else np.zeros(2)
        common = (
            max(float(np.mean([np.linalg.norm(h[9, :2] - h[0, :2]) for h in hands])), 0.025)
            if hands
            else 0.025
        )
        row = []
        for h in hands[:2]:
            wrist = h[0].copy()
            scale = max(float(np.linalg.norm(h[9, :2] - h[0, :2])), 0.025)
            local = (h - wrist) / scale
            angles = []
            joints = local if version >= 2 else h
            u = joints[JOINTS[:, 0]] - joints[JOINTS[:, 1]]
            v = joints[JOINTS[:, 2]] - joints[JOINTS[:, 1]]
            angles = (
                np.sum(u * v, axis=1)
                / (np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1) + 1e-6)
            ).tolist()
            position = (wrist[:2] - center) / common if version == 2 else wrist[:2]
            size = scale / common if version == 2 else scale
            if version == 3:
                position = wrist[:2] - np.array(
                    [float(frame.get("aspectRatio", 1.0)) / 2, 0.5], dtype=np.float32
                )
            if version == 4:
                position = (wrist[:2] - global_center) / global_scale
                size = scale / global_scale
            if version == 5:
                body = body_reference(frame)
                if body:
                    position = (wrist[:2] - body[0]) / body[1]
                    size = scale / body[1]
                else:
                    position = wrist[:2] - np.array(
                        [float(frame.get("aspectRatio", 1.0)) / 2, 0.5], dtype=np.float32
                    )
                    size = 0.0
            row.extend(np.r_[local.flatten(), position, size, 1, angles].tolist())
        row += [0.0] * (164 - len(row))
        out.append(row)
    arr = np.asarray(out, dtype=np.float32)
    if len(arr) < 1:
        raise ValueError("Empty sequence")
    # 82 per hand: local xyz63 + wrist2 + scale + presence + 15 joint cosines.
    arr = arr[np.rint(np.linspace(0, len(arr) - 1, STEPS)).astype(int)]
    velocity = np.diff(arr, axis=0, prepend=arr[:1])
    return np.concatenate([arr, velocity], axis=1)

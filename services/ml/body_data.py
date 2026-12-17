"""Attach cached per-second body anchors to the corresponding original hand frames."""

import json

from preprocessing import ROOT


def attach_body(frames, key):
    anchors = json.loads(
        (ROOT / "datasets/slovo-body" / f"{key}.json").read_text(encoding="utf-8")
    )["anchors"]
    result = []
    for index, frame in enumerate(frames):
        fraction = index / max(1, len(frames) - 1)
        pose = next(
            (anchor["pose"] for anchor in reversed(anchors) if anchor["fraction"] <= fraction), []
        )
        result.append({**frame, "pose": pose})
    return result

import json

import numpy as np
import pytest
from app import app
from dataset import load_dataset, split_signers
from fastapi.testclient import TestClient
from preprocessing import DATA, FEATURES, MODELS, ROOT, mirror_sequence, sequence


def test_activation_failure_preserves_previous_model(tmp_path, monkeypatch):
    import app as service
    from fastapi import HTTPException
    marker = tmp_path / 'active.json'
    marker.write_text('{"id":"previous"}', encoding='utf-8')
    monkeypatch.setattr(service, 'MODELS', tmp_path)
    monkeypatch.setattr(service, 'catalog', lambda: [{'id': 'broken'}])
    def fail(_):
        raise HTTPException(503, 'Invalid weights')
    monkeypatch.setattr(service, 'load_model', fail)
    with pytest.raises(HTTPException):
        service.activate(service.Activation(id='broken'))
    assert json.loads(marker.read_text())['id'] == 'previous'


def test_model_loader_rejects_path_traversal():
    from app import load_model
    from fastapi import HTTPException
    with pytest.raises(HTTPException):
        load_model('../outside')


@pytest.mark.parametrize(
    "model_id", ["slovo-509-ensemble-v1", "slovo-509-motion-ensemble", "slovo-509-body-ensemble"]
)
def test_ensemble_matches_offline_blend_and_preserves_class_order(model_id):
    if not (MODELS / model_id / "config.json").exists():
        pytest.skip("Ensemble unavailable")
    import torch
    from app import load_model, probabilities

    current = load_model(model_id)
    config = current[0]
    ids = json.loads((MODELS / config["id"] / "split.json").read_text(encoding="utf-8"))["train"]
    frames = json.loads(
        (ROOT / "datasets/slovo-509" / f"{ids[0]}.json").read_text(encoding="utf-8")
    )["frames"]
    if config.get("featureVersion") == 5:
        from body_data import attach_body

        frames = attach_body(frames, ids[0])
    expected = np.zeros(len(config["classes"]), dtype=np.float32)
    for member, weight in zip(config["members"], config["memberWeights"]):
        child, model, mean, std = load_model(member)
        assert child["classes"] == config["classes"]
        features = sequence(frames, version=child["featureVersion"])
        views = np.asarray([features, mirror_sequence(features)])
        with torch.inference_mode():
            p = model(torch.from_numpy(((views - mean) / std).clip(-10, 10))).softmax(-1).numpy()
        expected += weight * ((1 - config["mirrorWeight"]) * p[0] + config["mirrorWeight"] * p[1])
    actual = probabilities(current, frames)
    np.testing.assert_allclose(actual, expected, rtol=1e-5, atol=1e-7)
    assert np.isclose(actual.sum(), 1) and np.all(actual >= 0)


def test_no_hands_features_are_finite_and_zero():
    x = sequence([{}] * 8)
    assert x.shape == (32, FEATURES)
    assert np.isfinite(x).all() and not x.any()


def test_empty_sequence_is_rejected():
    with pytest.raises(ValueError):
        sequence([])


def test_motion_features_keep_single_hand_trajectory_without_camera_offset():
    import copy

    hand = [{"x": 0.3 + i * 0.004, "y": 0.4 + i * 0.006, "z": 0.0} for i in range(21)]
    frames = [{"leftHand": [{**p, "x": p["x"] + t * 0.01} for p in hand]} for t in range(12)]
    x = sequence(frames, version=4)
    assert x[-1, 63] - x[0, 63] > 1
    shifted = copy.deepcopy(frames)
    for frame in shifted:
        for p in frame["leftHand"]:
            p["x"] += 0.2
            p["y"] -= 0.1
    np.testing.assert_allclose(x, sequence(shifted, version=4), atol=2e-5)
    reflected = copy.deepcopy(frames)
    for frame in reflected:
        for p in frame["leftHand"]:
            p["x"] = 1 - p["x"]
    np.testing.assert_allclose(mirror_sequence(x), sequence(reflected, version=4), atol=2e-5)


def test_residual_temporal_model_handles_motion_features():
    import torch
    from architectures import TemporalModel

    model = TemporalModel(509, "res-tcn").eval()
    with torch.inference_mode():
        output = model(torch.zeros(2, 32, 328))
    assert output.shape == (2, 509) and torch.isfinite(output).all()


def test_body_features_preserve_sign_location_and_ignore_camera_translation():
    import copy

    pose = [{"x": 0.5, "y": 0.4, "z": 0.0} for _ in range(33)]
    pose[11]["x"] = 0.35
    pose[12]["x"] = 0.65
    hand = [{"x": 0.3 + i * 0.004, "y": 0.2 + i * 0.006, "z": 0.0} for i in range(21)]
    frames = [{"leftHand": hand, "pose": pose, "aspectRatio": 1.5}] * 12
    x = sequence(frames, version=5)
    moved = copy.deepcopy(frames)
    # The repeated static frame shares its points; translate them once.
    for points in (moved[0]["leftHand"], moved[0]["pose"]):
        for point in points:
            point["x"] += 0.1
            point["y"] += 0.1
    np.testing.assert_allclose(sequence(moved, version=5), x, atol=1e-5)
    lower = copy.deepcopy(frames)
    for point in lower[0]["leftHand"]:
        point["y"] += 0.2
    assert sequence(lower, version=5)[0, 64] > x[0, 64] + 0.4
    reflected = copy.deepcopy(frames)
    for points in (reflected[0]["leftHand"], reflected[0]["pose"]):
        for point in points:
            point["x"] = 1 - point["x"]
    np.testing.assert_allclose(sequence(reflected, version=5), mirror_sequence(x), atol=1e-5)


def test_live_features_ignore_camera_translation_and_scale():
    hand = [{"x": 0.3 + i * 0.004, "y": 0.4 + i * 0.009, "z": i * 0.002} for i in range(21)]
    moved = [{"x": p["x"] * 1.2 + 0.1, "y": p["y"] * 1.2 - 0.1, "z": p["z"] * 1.2} for p in hand]
    a = sequence([{"leftHand": hand, "aspectRatio": 16 / 9}] * 8, version=2)
    b = sequence([{"leftHand": moved, "aspectRatio": 16 / 9}] * 8, version=2)
    np.testing.assert_allclose(a, b, atol=0.001)


def test_fast_mirror_matches_reflected_raw_hands():
    import copy

    frame = {
        "leftHand": [
            {"x": 0.2 + i * 0.004, "y": 0.4 + i * 0.009, "z": i * 0.002} for i in range(21)
        ],
        "rightHand": [
            {"x": 0.7 - i * 0.006, "y": 0.3 + i * 0.008, "z": i * 0.003} for i in range(21)
        ],
        "aspectRatio": 16 / 9,
    }
    reflected = copy.deepcopy(frame)
    for key in ["leftHand", "rightHand"]:
        for p in reflected[key]:
            p["x"] = 1 - p["x"]
    np.testing.assert_allclose(
        mirror_sequence(sequence([frame] * 8, version=2)),
        sequence([reflected] * 8, version=2),
        atol=0.0001,
    )
    np.testing.assert_allclose(
        mirror_sequence(sequence([frame] * 8, version=3)),
        sequence([reflected] * 8, version=3),
        atol=0.0001,
    )
    np.testing.assert_allclose(
        mirror_sequence(sequence([frame] * 8, version=4)),
        sequence([reflected] * 8, version=4),
        atol=0.0001,
    )


def test_trajectory_features_preserve_wrist_movement():
    frames = [
        {
            "leftHand": [
                {"x": 0.2 + i * 0.004 + t * 0.001, "y": 0.4 + i * 0.009, "z": i * 0.002}
                for i in range(21)
            ],
            "aspectRatio": 1.5,
        }
        for t in range(32)
    ]
    features = sequence(frames, version=3)
    assert features[-1, 63] > features[0, 63]
    assert features[1:, 164 + 63].min() > 0


@pytest.mark.skipif(
    not (ROOT / "datasets/slovo-509/processed.npz").exists(), reason="Expanded dataset not prepared"
)
def test_expanded_dataset_has_500_new_classes_without_signer_leakage():
    d, labels = load_dataset("slovo-509")
    masks = split_signers(d, len(labels))
    old = json.loads((ROOT / "datasets/live-v2/classes.json").read_text(encoding="utf-8"))
    assert len(set(labels) - set(old)) >= 500 and set(old) <= set(labels)
    assert all(len(set(d["y"][m])) == len(labels) for m in masks)


@pytest.mark.parametrize("version", [3, 4, 5])
def test_cached_trajectory_features_match_live_preprocessing(version):
    path = ROOT / f"datasets/slovo-509/processed-v{version}.npz"
    if not path.exists():
        pytest.skip("Trajectory dataset not prepared")
    d = np.load(path)
    x = d["x"]
    for i in [0, len(d["ids"]) // 2, len(d["ids"]) - 1]:
        frames = json.loads(
            (ROOT / "datasets/slovo-509" / f"{d['ids'][i]}.json").read_text(encoding="utf-8")
        )["frames"]
        if version == 5:
            from body_data import attach_body

            frames = attach_body(frames, d["ids"][i])
        np.testing.assert_allclose(x[i], sequence(frames, version=version), atol=0.0001)


def test_one_and_two_hands_have_consistent_shapes():
    hand = [{"x": i * 0.01, "y": i * 0.02, "z": 0.0} for i in range(21)]
    for frame in [{"leftHand": hand}, {"leftHand": hand, "rightHand": hand}]:
        x = sequence([frame] * 12)
        assert x.shape == (32, FEATURES)
        assert np.isfinite(x).all()


def test_api_rejects_invalid_point_and_empty_sequence():
    c = TestClient(app)
    assert c.post("/predict", json={"frames": []}).status_code == 422
    assert (
        c.post(
            "/predict", json={"frames": [{"leftHand": [{"x": 99, "y": 0, "z": 0}]}] * 8}
        ).status_code
        == 422
    )
    assert c.post("/predict", json={"frames": [{}] * 8, "modelId": "../../bad"}).status_code == 422


@pytest.mark.skipif(
    not (MODELS / "live-v2-gru-aug/config.json").exists(), reason="Basic model unavailable"
)
def test_basic_prediction_does_not_change_global_active_model():
    c = TestClient(app)
    before = c.get("/models/active").json()["id"]
    response = c.post("/predict", json={"frames": [{}] * 8, "modelId": "live-v2-gru-aug"})
    assert response.status_code == 200 and response.json()["modelId"] == "live-v2-gru-aug"
    assert c.get("/models/active").json()["id"] == before


@pytest.mark.skipif(
    not (DATA / "processed.npz").exists(), reason="Real dataset has not been prepared"
)
def test_actual_split_is_signer_disjoint_and_covers_all_classes():
    data, labels = load_dataset()
    a, b, c = split_signers(data, len(labels))
    sets = [set(data["users"][m]) for m in [a, b, c]]
    assert not (sets[0] & sets[1] or sets[0] & sets[2] or sets[1] & sets[2])
    assert all(len(set(data["y"][m])) == len(labels) for m in [a, b, c])


@pytest.mark.skipif(not (MODELS / "active.json").exists(), reason="No trained active model")
def test_real_inference_absent_hands_and_strict_threshold():
    c = TestClient(app)
    r = c.post("/predict", json={"frames": [{}] * 16})
    assert r.status_code == 200
    assert r.json()["label"] is None and r.json()["status"] == "no_hands"
    raw = json.loads((DATA / "selected-landmarks.json").read_text(encoding="utf-8"))
    frames = next(iter(raw.values()))
    frames = [
        {"leftHand": f.get("hand 1", []), "rightHand": f.get("hand 2", [])} for f in frames[:120]
    ]
    r = c.post("/predict", json={"frames": frames, "threshold": 1})
    assert r.status_code == 200
    assert r.json()["label"] is None
    assert 0 <= r.json()["confidence"] <= 1
    assert r.json()["candidate"] in c.get("/models/active").json()["classes"]

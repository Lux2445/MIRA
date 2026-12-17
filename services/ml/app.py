import json
import os
import re
import subprocess
import sys
import threading
import time
import uuid
from functools import lru_cache
from typing import Literal

import numpy as np
import torch
from architectures import TemporalModel
from fastapi import FastAPI, HTTPException
from preprocessing import DATA, MODELS, ROOT, mirror_sequence, sequence
from pydantic import BaseModel, ConfigDict, Field, model_validator

app = FastAPI(title="РЖЯ ML · isolated sign recognition", version="1.0.0")
torch.set_num_threads(2)
lock = threading.RLock()
loaded = None


class Point(BaseModel):
    x: float = Field(ge=-10, le=10, allow_inf_nan=False)
    y: float = Field(ge=-10, le=10, allow_inf_nan=False)
    z: float = Field(ge=-10, le=10, allow_inf_nan=False)


class Frame(BaseModel):
    aspectRatio: float = Field(default=1.0, ge=0.2, le=5, allow_inf_nan=False)
    leftHand: list[Point] = Field(default_factory=list, max_length=21)
    rightHand: list[Point] = Field(default_factory=list, max_length=21)
    pose: list[Point] = Field(default_factory=list, max_length=33)
    face: list[Point] = Field(default_factory=list, max_length=478)

    @model_validator(mode="after")
    def shape(self):
        if len(self.leftHand) not in [0, 21] or len(self.rightHand) not in [0, 21]:
            raise ValueError("Hand must contain 0 or 21 landmarks")
        return self


class Prediction(BaseModel):
    modelId: Literal["live-v2-gru-aug"] | None = None
    frames: list[Frame] = Field(min_length=8, max_length=120)
    threshold: float = Field(default=0.75, ge=0.5, le=1)


class Training(BaseModel):
    architecture: Literal["gru", "lstm", "tcn"] = "gru"
    epochs: int = Field(default=60, ge=1, le=200)
    batchSize: int = Field(default=32, ge=1, le=64)


class Activation(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,100}$")


class Sample(Activation):
    filePath: str = Field(max_length=2000)
    label: str = Field(min_length=1, max_length=100)
    performerId: str = Field(min_length=1, max_length=100)


@app.post("/prepare-sample")
def prepare_reviewed(body: Sample):
    from samples import prepare_sample

    try:
        return prepare_sample(body)
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.post("/invalidate-sample")
def invalidate(body: Activation):
    (ROOT / "datasets/custom" / f"{body.id}.json").unlink(missing_ok=True)
    return {"id": body.id, "status": "invalidated"}


def catalog():
    result = []
    marker = MODELS / "active.json"
    active_id = json.loads(marker.read_text(encoding="utf-8"))["id"] if marker.exists() else None
    for path in MODELS.glob("*/config.json"):
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
            value["active"] = value["id"] == active_id
            result.append(value)
        except (ValueError, OSError):
            pass
    return result


@lru_cache(maxsize=8)
def load_model(model_id):
    if not isinstance(model_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', model_id):
        raise HTTPException(400, 'Invalid model ID')
    with lock:
        path = MODELS / model_id
        if not (path / "config.json").exists():
            raise HTTPException(404, "Model not available")
        config = json.loads((path / "config.json").read_text(encoding="utf-8"))
        if config["architecture"] == "ensemble":
            members = config["members"]
            weights = config["memberWeights"]
            if len(members) != len(weights) or not np.isclose(sum(weights), 1) or min(weights) < 0:
                raise ValueError("Invalid ensemble weights")
            for member in members:
                child = load_model(member)[0]
                if child["architecture"] == "ensemble" or child["classes"] != config["classes"]:
                    raise ValueError("Incompatible ensemble member")
            return config, None, None, None
        weights = torch.load(path / "weights.pt", map_location="cpu", weights_only=True)
        model = TemporalModel(len(config["classes"]), config["architecture"])
        model.load_state_dict(weights["state_dict"])
        model.eval()
        return config, model, weights["mean"].numpy(), weights["std"].numpy()


def active():
    marker = MODELS / "active.json"
    if not marker.exists():
        return None
    return load_model(json.loads(marker.read_text(encoding="utf-8"))["id"])


def probabilities(current, frames, mirror_weight=0.0):
    config, model, mean, std = current
    if config["architecture"] == "ensemble":
        return sum(
            weight * probabilities(load_model(member), frames, config.get("mirrorWeight", 0.0))
            for member, weight in zip(config["members"], config["memberWeights"])
        )
    features = sequence(frames, version=config.get("featureVersion", 1))
    views = [features]
    if mirror_weight:
        views.append(mirror_sequence(features))
    x = ((np.asarray(views) - mean) / std).clip(-10, 10)
    with torch.inference_mode():
        p = model(torch.from_numpy(x)).softmax(-1).numpy()
    return (1 - mirror_weight) * p[0] + mirror_weight * p[1] if mirror_weight else p[0]


@app.get("/health")
def health():
    current = active()
    return {
        "status": "ok",
        "modelLoaded": bool(current),
        "activeModel": current[0]["id"] if current else None,
        "device": "cpu",
        "cudaAvailable": torch.cuda.is_available(),
        "featureSchema": f"hands42-v{current[0].get('featureVersion',1) if current else 1}",
    }


@app.get("/models")
def models():
    return catalog()


@app.get("/models/active")
def active_model():
    current = active()
    return current[0] if current else None


@app.post("/activate")
@app.post("/models/activate")
def activate(body: Activation):
    if not any(m["id"] == body.id for m in catalog()):
        raise HTTPException(404, "Model not found")
    with lock:
        result = load_model(body.id)
        marker = MODELS / ("active-" + uuid.uuid4().hex + ".tmp")
        marker.write_text(json.dumps({"id": body.id}), encoding="utf-8")
        os.replace(marker, MODELS / "active.json")
    return result[0]


@app.post("/predict")
def predict(body: Prediction):
    start = time.perf_counter()
    current = load_model(body.modelId) if body.modelId else active()
    if not current:
        raise HTTPException(503, "No trained model activated")
    config, model, mean, std = current
    frames = [f.model_dump() for f in body.frames]
    presence = sum(bool(f["leftHand"] or f["rightHand"]) for f in frames)
    result = {
        "label": None,
        "candidate": None,
        "confidence": 0.0,
        "modelId": config["id"],
        "latencyMs": 0.0,
        "status": "no_hands",
    }
    if presence >= max(4, len(frames) * 0.35):
        p = probabilities(current, frames)
        idx = int(p.argmax())
        confidence = float(p[idx])
        result.update(
            confidence=confidence,
            status="recognized" if confidence >= body.threshold else "unknown",
            candidate=config["classes"][idx],
            label=config["classes"][idx] if confidence >= body.threshold else None,
        )
    result["latencyMs"] = (time.perf_counter() - start) * 1000
    return result


@app.post("/train")
def launch(body: Training):
    dataset = (
        "slovo-509"
        if (ROOT / "datasets/slovo-509/processed.npz").exists()
        else "live-v2" if (ROOT / "datasets/live-v2/processed.npz").exists() else "slovo"
    )
    current = active()
    version = (
        current[0].get("featureVersion", 2)
        if current and current[0].get("dataset") == dataset
        else 3 if (ROOT / "datasets/slovo-509/processed-v3.npz").exists() else 2
    )
    features = ["--feature-version", str(version)] if dataset == "slovo-509" else []
    if not (ROOT / 'datasets' / dataset / 'processed.npz').exists():
        raise HTTPException(409, "Prepare dataset first: python services/ml/prepare.py")
    with lock:
        for p in MODELS.glob("*/status.json"):
            if json.loads(p.read_text(encoding="utf-8")).get("status") in ("queued", "running"):
                raise HTTPException(409, "A training job is already running")
        job = "slovo-" + body.architecture + "-" + uuid.uuid4().hex[:8]
        folder = MODELS / job
        folder.mkdir(parents=True)
        status = {"id": job, "status": "queued", "progress": 0, "history": []}
        (folder / "status.json").write_text(json.dumps(status), encoding="utf-8")
        with (folder / "training.log").open("w", encoding="utf-8") as log:
            process = subprocess.Popen(
                [
                    sys.executable,
                    str(ROOT / "services/ml/training.py"),
                    "--architecture",
                    body.architecture,
                    "--epochs",
                    str(body.epochs),
                    "--batch-size",
                    str(body.batchSize),
                    "--job-id",
                    job,
                    "--dataset",
                    dataset,
                    *features,
                ],
                stdout=log,
                stderr=subprocess.STDOUT,
                env={**os.environ, "PYTHONUTF8": "1"},
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )

        def monitor():
            code = process.wait()
            if code:
                current = json.loads((folder / "status.json").read_text(encoding="utf-8"))
                if current.get("status") != "failed":
                    (folder / "status.json").write_text(
                        json.dumps(
                            {
                                **current,
                                "status": "failed",
                                "error": f"Training process exited with code {code}; see logs",
                            }
                        ),
                        encoding="utf-8",
                    )

        threading.Thread(target=monitor, daemon=True).start()
    return status


@app.get("/training/{job_id}")
def status(job_id: str):
    if not job_id.replace("-", "").replace("_", "").isalnum():
        raise HTTPException(400, "Invalid ID")
    p = MODELS / job_id / "status.json"
    if not p.exists():
        raise HTTPException(404, "Training job not found")
    result = json.loads(p.read_text(encoding="utf-8"))
    log = p.parent / "training.log"
    if log.exists():
        result["logs"] = log.read_text(encoding="utf-8", errors="replace")[-20000:]
    return result

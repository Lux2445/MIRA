import argparse
import copy
import json
import os
import platform
import shutil
import time
import uuid

import numpy as np
import torch
from architectures import TemporalModel
from dataset import load_dataset, split_signers
from preprocessing import DATA, MODELS, ROOT, mirror_sequence, sequence
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
    top_k_accuracy_score,
)
from torch.utils.data import DataLoader, TensorDataset


def expanded_initial_state(model, state, source_labels, labels):
    """Preserve existing class rows; initialize only genuinely appended labels."""
    if labels[: len(source_labels)] != source_labels:
        raise ValueError("Initialization class order changed")
    target = model.state_dict()
    for key, value in state.items():
        if target[key].shape == value.shape:
            target[key] = value
        elif (
            key.startswith("head.")
            and value.shape[0] == len(source_labels)
            and target[key].shape[0] == len(labels)
            and target[key].shape[1:] == value.shape[1:]
        ):
            target[key][: len(source_labels)] = value
        else:
            raise ValueError(f"Incompatible initialization tensor: {key}")
    return target


def paired_data(primary, labels, dataset, feature_version):
    paired, paired_labels = load_dataset(dataset, feature_version)
    if labels != paired_labels:
        raise ValueError("Paired class order differs")
    for field in ("ids", "y", "users", "official", "splits"):
        if (
            field not in primary
            or field not in paired
            or not np.array_equal(primary[field], paired[field])
        ):
            raise ValueError(f"Paired {field} differs")
    if primary["x"].shape != paired["x"].shape or not np.isfinite(paired["x"]).all():
        raise ValueError("Invalid paired features")
    return paired


def train(
    architecture="gru",
    epochs=60,
    batch_size=32,
    job_id=None,
    dataset="slovo",
    feature_version=None,
    selection="loss",
    initialize=None,
    refit_from=None,
    paired_dataset=None,
    focus_labels=None,
    learning_rate=0.001,
    mixup_alpha=0.0,
    auxiliary_dataset=None,
    weight_decay=0.01,
    temporal_warp=False,
    seed=42,
):
    if mixup_alpha < 0:
        raise ValueError("Mixup alpha must be nonnegative")
    torch.set_num_threads(4)
    development = None
    if refit_from:
        if not refit_from.replace("-", "").replace("_", "").isalnum():
            raise ValueError("Invalid development model ID")
        development = json.loads((MODELS / refit_from / "config.json").read_text(encoding="utf-8"))
        architecture = development["architecture"]
        feature_version = development["featureVersion"]
        dataset = development["dataset"]
        epochs = development["selectedEpoch"]
        initialize = development.get("initializedFrom")
        paired_dataset = development.get("pairedDataset")
        focus_labels = development.get("focusLabels")
        learning_rate = development.get("learningRate", 0.001)
        mixup_alpha = development.get("mixupAlpha", 0.0)
        auxiliary_dataset = development.get("auxiliaryDataset")
        weight_decay = development.get("weightDecay", 0.01)
        temporal_warp = development.get("temporalWarp", False)
        seed = development.get("seed", 42)
        if not isinstance(epochs, int) or epochs < 1:
            raise ValueError("Development must select a training duration first")
    torch.manual_seed(seed)
    np.random.seed(seed)
    job_id = job_id or f"slovo-{architecture}-{uuid.uuid4().hex[:8]}"
    folder = MODELS / job_id
    if (folder / "config.json").exists():
        raise ValueError("Model ID already exists; choose a new job ID")
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "status.json").write_text(
        json.dumps({"id": job_id, "status": "queued", "progress": 0, "history": []}),
        encoding="utf-8",
    )
    started_at = time.time()
    d, labels = load_dataset(dataset, feature_version)
    x, y, users, official = d["x"], d["y"], d["users"], d["official"]
    focus_indices = [labels.index(label) for label in (focus_labels or [])]
    if selection == "focus" and not focus_indices:
        raise ValueError("Focus selection requires explicit labels")
    # Official test people are excluded entirely from train/validation, even if metadata overlaps.
    tr, va, te = split_signers(d, len(labels))
    if not all(mask.sum() > 0 for mask in [tr, va, te]):
        raise ValueError("Need three disjoint signer groups")
    if len(set(y[tr])) != len(labels):
        raise ValueError("Signer split leaves missing training classes")
    development_samples = int(va.sum())
    if refit_from:
        if labels != development["classes"]:
            raise ValueError("Class order changed since development")
        tr = tr | va
        va = np.zeros_like(va)
        if set(users[tr]) & set(users[te]):
            raise ValueError("Final refit would leak test performers")
    train_x = list(x[tr])
    train_y = list(y[tr])
    auxiliary = None
    if auxiliary_dataset:
        if auxiliary_dataset != "pretrain-extra-20261110" or feature_version != 5:
            raise ValueError("Unsupported auxiliary dataset")
        extra_root = ROOT / "datasets" / auxiliary_dataset
        auxiliary = np.load(extra_root / "processed-v5.npz")
        auxiliary_labels = json.loads((extra_root / "classes.json").read_text(encoding="utf-8"))
        forbidden = set(users[te]) | (set(users[va]) if not refit_from else set())
        if set(auxiliary["users"]) & forbidden or set(auxiliary["ids"]) & set(d["ids"]):
            raise ValueError("Auxiliary data leaks held-out people or duplicates target IDs")
        if (
            auxiliary["x"].shape[1:] != x.shape[1:]
            or not len(auxiliary["x"])
            or any(len(auxiliary[field]) != len(auxiliary["x"]) for field in ("y", "ids", "users"))
            or len(set(auxiliary["ids"])) != len(auxiliary["ids"])
            or len(set(auxiliary_labels)) != len(auxiliary_labels)
            or set(auxiliary_labels) & set(labels)
            or not np.issubdtype(auxiliary["y"].dtype, np.integer)
            or auxiliary["y"].min() < 0
            or auxiliary["y"].max() >= len(auxiliary_labels)
        ):
            raise ValueError("Invalid auxiliary shapes, labels or IDs")
        if not np.isfinite(auxiliary["x"]).all():
            raise ValueError("Nonfinite auxiliary features")
        train_x.extend(auxiliary["x"])
        train_y.extend(auxiliary["y"] + len(labels))

    if paired_dataset:
        if paired_dataset == dataset:
            raise ValueError("Paired dataset must use a different detector")
        paired = paired_data(d, labels, paired_dataset, feature_version)
        train_x.extend(paired["x"][tr])
        train_y.extend(y[tr])
        del paired
    original_train = list(train_x)
    original_y = list(train_y)
    if dataset in ("slovo-509", "slovo-camera-509", "slovo-510"):
        rng = np.random.default_rng(seed)
        for features, label in zip(original_train, original_y):
            for variant in range(3):
                positions = (mirror_sequence(features) if variant % 2 == 0 else features)[
                    :, :164
                ].copy()
                if feature_version == 3:
                    hands = positions.reshape(32, 2, 82)
                    hands[:, :, 63:65] += rng.normal(0, 0.02, (1, 1, 2)) * hands[:, :, 66:67]
                if feature_version in (4, 5):
                    hands = positions.reshape(32, 2, 82)
                    hands[:, :, 63:65] *= rng.uniform(0.85, 1.15)
                    hands[:, :, 63:65] += rng.normal(0, 0.15, (1, 1, 2)) * hands[:, :, 66:67]
                start = int(rng.integers(0, 4))
                end = 32 - int(rng.integers(0, 4))
                sample_times = np.linspace(start, end - 1, 32)
                if temporal_warp:
                    increments = rng.uniform(0.5, 1.5, 31)
                    cumulative = np.r_[0, np.cumsum(increments)]
                    sample_times = start + cumulative / cumulative[-1] * (end - 1 - start)
                positions = positions[np.rint(sample_times).astype(int)].reshape(32, 164)
                if feature_version in (4, 5) and rng.random() < 0.3:
                    gap = int(rng.integers(0, 30))
                    positions[gap : gap + int(rng.integers(1, 4))] = 0
                train_x.append(
                    np.concatenate(
                        [positions, np.diff(positions, axis=0, prepend=positions[:1])], axis=1
                    )
                )
                train_y.append(label)
    elif dataset == "live-v2":
        # Only training people: opposite-hand performance, speed changes and partial boundaries.
        rng = np.random.default_rng(seed)
        for sample_index, (key, label) in enumerate(zip(d["ids"][tr], y[tr])):
            if sample_index % 500 == 0:
                print(f"Preparing training views {sample_index}/{int(tr.sum())}", flush=True)
            path = ROOT / "datasets" / dataset / f"{key}.json"
            if not path.exists():
                continue
            raw = json.loads(path.read_text(encoding="utf-8"))["frames"]
            for variant in range(3 if dataset == "slovo-509" else 5):
                frames = copy.deepcopy(raw)
                left = int(rng.uniform(0, 0.12) * len(frames))
                right = max(left + 8, len(frames) - int(rng.uniform(0, 0.12) * len(frames)))
                frames = frames[left:right]
                if variant % 2 == 0:
                    for frame in frames:
                        for hand in ["leftHand", "rightHand"]:
                            for point in frame[hand]:
                                point["x"] = 1 - point["x"]
                if variant == 3:
                    frames = frames[::2]
                train_x.append(sequence(frames, version=2))
                train_y.append(label)
    train_x = np.asarray(train_x)
    train_y = np.asarray(train_y)
    del original_train, original_y
    mean = train_x.mean((0, 1))
    std = train_x.std((0, 1)).clip(0.05)
    x = ((x - mean) / std).clip(-10, 10)
    train_x -= mean
    train_x /= std
    np.clip(train_x, -10, 10, out=train_x)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    output_classes = len(labels) + (len(auxiliary_labels) if auxiliary is not None else 0)
    model = TemporalModel(output_classes, architecture).to(device)
    loss_weights = torch.ones(output_classes, device=device)
    loss_weights[focus_indices] = 4.0
    if initialize:
        if not initialize.replace("-", "").replace("_", "").isalnum():
            raise ValueError("Invalid initialization ID")
        source = json.loads((MODELS / initialize / "config.json").read_text(encoding="utf-8"))
        if (
            source["architecture"] != architecture
            or labels[: len(source["classes"])] != source["classes"]
        ):
            raise ValueError("Incompatible initialization model")
        source_split = json.loads((MODELS / initialize / "split.json").read_text(encoding="utf-8"))
        if set(source_split["train"]) & set(d["ids"][te]):
            raise ValueError("Initialization model trained on test samples")
        if not refit_from and set(source_split["train"]) & set(d["ids"][va]):
            raise ValueError("Initialization model trained on validation samples")
        initial_checkpoint = torch.load(
            MODELS / initialize / "weights.pt", map_location=device, weights_only=True
        )
        initial = initial_checkpoint["state_dict"]
        model.load_state_dict(expanded_initial_state(model, initial, source["classes"], labels + (auxiliary_labels if auxiliary is not None else [])))
        # Preserve the initializer's raw-feature function when training statistics change.
        # The linear projection can absorb the affine normalization transform.
        source_mean = initial_checkpoint["mean"]
        source_std = initial_checkpoint["std"]
        with torch.no_grad():
            projection = model.project[0]
            previous_weight = projection.weight.clone()
            projection.weight.mul_(torch.as_tensor(std, device=device) / source_std)
            projection.bias.add_(previous_weight @ ((torch.as_tensor(mean, device=device) - source_mean) / source_std))
    if not 0 < learning_rate <= 0.1:
        raise ValueError("Learning rate must be in (0, 0.1]")
    optimizer = torch.optim.AdamW(model.parameters(), lr=learning_rate, weight_decay=weight_decay)
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, patience=5, factor=0.5)
    if refit_from:
        scheduler = torch.optim.lr_scheduler.MultiStepLR(
            optimizer, milestones=[max(1, epochs // 2), max(2, epochs * 4 // 5)], gamma=0.5
        )
    loader = DataLoader(
        TensorDataset(torch.from_numpy(train_x), torch.tensor(train_y, dtype=torch.long)),
        batch_size=min(batch_size, 64),
        shuffle=True,
    )
    vx = torch.tensor(x[va], device=device)
    vy = torch.tensor(y[va], dtype=torch.long, device=device)
    history = []
    best = 1e9
    best_accuracy = -1.0
    best_score = -1.0
    best_focus_f1 = None
    best_epoch = 0
    stale = 0
    best_state = None

    def save_status(status, **extra):
        tmp = folder / "status.tmp"
        tmp.write_text(
            json.dumps(
                {
                    "id": job_id,
                    "status": status,
                    "epoch": len(history),
                    "epochs": epochs,
                    "progress": len(history) / epochs,
                    "history": history,
                    **extra,
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        tmp.replace(folder / "status.json")

    for epoch in range(epochs):
        model.train()
        losses = []
        for bx, by in loader:
            bx, by = bx.to(device), by.to(device)
            bx = bx + torch.randn_like(bx) * 0.015
            optimizer.zero_grad()
            smoothing = 0.05 if architecture in ("res-tcn", "res-tcn-wide", "hybrid-tcn-gru") else 0.0
            if mixup_alpha:
                lam = float(np.random.beta(mixup_alpha, mixup_alpha))
                order = torch.randperm(len(bx), device=device)
                logits = model(lam * bx + (1 - lam) * bx[order])
                loss = lam * torch.nn.functional.cross_entropy(
                    logits, by, weight=loss_weights, label_smoothing=smoothing
                ) + (1 - lam) * torch.nn.functional.cross_entropy(
                    logits, by[order], weight=loss_weights, label_smoothing=smoothing
                )
            else:
                loss = torch.nn.functional.cross_entropy(
                    model(bx), by, weight=loss_weights, label_smoothing=smoothing
                )
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1)
            optimizer.step()
            losses.append(loss.item())
        model.eval()
        if refit_from:
            history.append({"epoch": epoch + 1, "trainLoss": float(np.mean(losses))})
            best_state = copy.deepcopy(model.state_dict())
            best_epoch = epoch + 1
            scheduler.step()
            save_status("running")
            print(json.dumps(history[-1]), flush=True)
            continue
        with torch.no_grad():
            logits = torch.cat([model(batch)[:, :len(labels)] for batch in vx.split(256)])
            vl = torch.nn.functional.cross_entropy(logits, vy).item()
            pred = logits.argmax(1).cpu().numpy()
        f1 = precision_recall_fscore_support(y[va], pred, average="macro", zero_division=0)[2]
        focus_f1 = (
            float(
                precision_recall_fscore_support(
                    y[va], pred, labels=focus_indices, average="macro", zero_division=0
                )[2]
            )
            if focus_indices
            else None
        )
        history.append(
            {
                "epoch": epoch + 1,
                "trainLoss": float(np.mean(losses)),
                "validationLoss": vl,
                "accuracy": float(accuracy_score(y[va], pred)),
                "f1": float(f1),
                "focusF1": focus_f1,
            }
        )
        scheduler.step(vl)
        save_status("running")
        print(json.dumps(history[-1]), flush=True)
        accuracy = float(accuracy_score(y[va], pred))
        class_counts = np.bincount(y[va], minlength=len(labels))
        class_correct = np.bincount(y[va][pred == y[va]], minlength=len(labels))
        coverage80 = float(np.mean(class_correct / np.maximum(class_counts, 1) >= 0.8))
        history[-1]["coverage80"] = coverage80
        score = (
            (focus_f1 if accuracy >= 0.60 else accuracy - 1.0) if selection == "focus" else accuracy
        )
        if selection == "coverage":
            # Coverage is primary; accuracy breaks ties without overtaking one class.
            score = coverage80 + accuracy / (2 * len(labels))
        improved = (
            vl < best
            if selection == "loss"
            else score > best_score or (score == best_score and vl < best)
        )
        if improved:
            best = vl
            best_accuracy = accuracy
            best_score = score
            best_focus_f1 = focus_f1
            best_epoch = epoch + 1
            best_state = copy.deepcopy(model.state_dict())
            stale = 0
            torch.save(
                {
                    "epoch": epoch + 1,
                    "state_dict": {k: v.cpu() for k, v in best_state.items()},
                    "validationLoss": vl,
                },
                folder / "checkpoint.pt",
            )
        else:
            stale += 1
        if stale >= 14:
            break
    model.load_state_dict(best_state)
    model.eval()
    tx = torch.tensor(x[te], device=device)
    with torch.no_grad():
        probs = torch.cat([model(batch)[:, :len(labels)].softmax(1) for batch in tx.split(256)]).cpu().numpy()
    pred = probs.argmax(1)
    p, r, f, _ = precision_recall_fscore_support(y[te], pred, average="macro", zero_division=0)
    lat = []
    for _ in range(30):
        t = time.perf_counter()
        with torch.no_grad():
            model(tx[:1])
        if device == "cuda":
            torch.cuda.synchronize()
        lat.append((time.perf_counter() - t) * 1000)
    metrics = {
        "accuracy": float(accuracy_score(y[te], pred)),
        "precision": float(p),
        "recall": float(r),
        "macroF1": float(f),
        "top3Accuracy": float(
            top_k_accuracy_score(
                y[te], probs, k=min(3, len(labels) - 1), labels=list(range(len(labels)))
            )
        ),
        "confusionMatrix": confusion_matrix(y[te], pred, labels=list(range(len(labels)))).tolist(),
        "latencyMs": float(np.median(lat)),
        "inferenceFps": 1000 / float(np.median(lat)),
        "testSamples": int(te.sum()),
        "trainSamples": int(tr.sum()),
        "validationSamples": int(va.sum()),
        "signerDisjoint": True,
        "evaluation": "isolated signs; official Slovo test people; no continuous speech or webcam accuracy claim",
    }
    config = {
        "id": job_id,
        "name": f"Slovo {architecture.upper()} · {len(labels)} жестов",
        "architecture": architecture,
        "classes": labels,
        "status": "trained",
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "metrics": metrics,
        "dataset": "Slovo landmarks 2024-08-20",
        "features": "hands sorted by image x; wrist-relative xyz, image wrist xy, palm scale, presence, 15 joint cosines per hand, velocity",
        "featureCount": 328,
        "sequenceLength": 32,
        "device": device,
        "durationSeconds": time.time() - started_at,
        "license": "Slovo custom attribution-sharealike (datasets/slovo/license.pdf)",
        "limitations": [
            "Isolated-word research baseline",
            "Hands only; face and body not used",
            "No verified open-set rejection",
            "No sentence translation",
        ],
        "history": history,
    }
    config.update(
        featureVersion=2 if dataset in ("live-v2", "slovo-509", "slovo-camera-509") else 1,
        dataset=dataset,
    )
    config.update(
        seed=seed,
        temporalWarp=temporal_warp,
        weightDecay=weight_decay,
        auxiliaryDataset=auxiliary_dataset,
        learningRate=learning_rate,
        mixupAlpha=mixup_alpha,
        validationSelection=selection,
        selectedEpoch=best_epoch,
        validation={"accuracy": best_accuracy, "loss": best, "focusF1": best_focus_f1},
        initializedFrom=initialize,
    )
    if paired_dataset:
        config["pairedDataset"] = paired_dataset
    if focus_labels:
        config["focusLabels"] = focus_labels
        config["focusLossWeight"] = 4.0
    if refit_from:
        config.update(
            validationSelection="fixed epochs selected before refit",
            validation=None,
            refitFrom=refit_from,
            developmentValidation=development["validation"],
        )
        config["metrics"].update(
            developmentValidationSamples=development_samples,
            evaluation="Final refit on development train+validation; original test performers excluded entirely. No independent validation score for refitted weights.",
        )
    if feature_version:
        config["featureVersion"] = feature_version
    config["trainingViews"] = len(train_x)
    if dataset in ("live-v2", "slovo-509"):
        config["features"] = (
            "Aspect-corrected palm-relative xyz; relative wrists and palm scales; joint cosines; velocity"
        )
    if dataset == "slovo-509":
        config["landmarkSource"] = (
            "Official Slovo MediaPipe hands; previous nine classes re-extracted with browser hand task where available"
        )
    if feature_version in (4, 5):
        config["features"] = (
            "Aspect-corrected hand shape; sequence-centered palm-normalized wrist trajectories; joint cosines; velocity"
        )
    if feature_version == 5:
        config["features"] = (
            "Aspect-corrected hand shape; shoulder-centered wrist positions and palm size; joint cosines; velocity"
        )
    if feature_version == 5:
        config["landmarkSource"] = (
            "Official Slovo hands plus shoulders extracted from CRC-verified original videos with local pose.task"
        )
    if feature_version == 5:
        config["limitations"] = [
            "Isolated-word research model",
            "Shoulder anchors used; facial expression not modeled",
            "No verified open-set rejection",
            "No sentence translation",
        ]
    if dataset == "slovo-camera-509":
        config["landmarkSource"] = (
            "Browser hand.task at 640px and 12fps plus cached shoulder anchors; original Slovo videos and unchanged performer split"
        )
    if paired_dataset:
        config["landmarkSource"] = (
            "Paired original and browser-detector training views of identical clips; validation/test excluded from both views; inference uses one detector view"
        )
    if feature_version == 3:
        config["features"] = (
            "Aspect-corrected local hand shape, camera-relative wrist trajectories and palm scale, joint cosines, velocity"
        )
    if auxiliary is not None:
        best_state = {k: (v[:len(labels)] if k.startswith("head.") and v.shape[0] == output_classes else v)
                      for k, v in best_state.items()}
    torch.save(
        {
            "state_dict": {k: v.cpu() for k, v in best_state.items()},
            "mean": torch.tensor(mean),
            "std": torch.tensor(std),
        },
        folder / "weights.pt",
    )
    (folder / "config.json").write_text(
        json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (folder / "split.json").write_text(
        json.dumps(
            {k: d["ids"][m].tolist() for k, m in [("train", tr), ("validation", va), ("test", te)]}
        ),
        encoding="utf-8",
    )
    save_status("completed", modelId=job_id, metrics=metrics)
    print(
        json.dumps(
            {
                "id": job_id,
                "status": "completed",
                "classes": len(labels),
                "metrics": {k: v for k, v in metrics.items() if k != "confusionMatrix"},
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
    return config


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--architecture", choices=["gru", "lstm", "tcn", "res-tcn", "res-tcn-wide", "hybrid-tcn-gru"], default="gru")
    p.add_argument("--epochs", type=int, default=60)
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--job-id")
    p.add_argument(
        "--dataset",
        choices=["slovo", "live-v2", "slovo-509", "slovo-camera-509", "slovo-510"],
        default="slovo",
    )
    p.add_argument("--feature-version", type=int, choices=[2, 3, 4, 5])
    p.add_argument("--selection", choices=["loss", "accuracy", "focus", "coverage"], default="loss")
    p.add_argument("--focus-labels", nargs="+")
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--temporal-warp", action="store_true")
    p.add_argument("--weight-decay", type=float, default=0.01)
    p.add_argument("--auxiliary-dataset", choices=["pretrain-extra-20261110"])
    p.add_argument("--mixup-alpha", type=float, default=0.0)
    p.add_argument("--learning-rate", type=float, default=0.001)
    p.add_argument("--initialize")
    p.add_argument("--refit-from")
    p.add_argument("--paired-dataset", choices=["slovo-509", "slovo-camera-509"])
    a = p.parse_args()
    try:
        train(
            a.architecture,
            a.epochs,
            a.batch_size,
            a.job_id,
            a.dataset,
            a.feature_version,
            a.selection,
            a.initialize,
            a.refit_from,
            a.paired_dataset,
            a.focus_labels,
            a.learning_rate,
            a.mixup_alpha,
            a.auxiliary_dataset,
            a.weight_decay,
            a.temporal_warp,
            a.seed,
        )
    except Exception as e:
        if a.job_id and not (MODELS / a.job_id / "config.json").exists():
            folder = MODELS / a.job_id
            folder.mkdir(exist_ok=True, parents=True)
            (folder / "status.json").write_text(
                json.dumps({"id": a.job_id, "status": "failed", "error": str(e)}), encoding="utf-8"
            )
        raise

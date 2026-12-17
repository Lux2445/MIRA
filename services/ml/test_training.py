import json

import numpy as np
import training


def test_extended_head_preserves_old_rows_and_rejects_reordering():
    old = training.TemporalModel(3, "res-tcn")
    new = training.TemporalModel(4, "res-tcn")
    initial_new_row = new.state_dict()["head.1.weight"][3].clone()
    state = training.expanded_initial_state(
        new, old.state_dict(), ["a", "b", "c"], ["a", "b", "c", "я"]
    )
    assert training.torch.equal(state["head.1.weight"][:3], old.state_dict()["head.1.weight"])
    assert training.torch.equal(state["head.1.weight"][3], initial_new_row)
    with pytest.raises(ValueError, match="class order"):
        training.expanded_initial_state(
            new, old.state_dict(), ["a", "b", "c"], ["b", "a", "c", "я"]
        )


import pytest


def test_initialization_rejects_validation_leakage(tmp_path, monkeypatch):
    labels = ["a", "b"]
    data = {
        "x": np.zeros((6, 32, 328), dtype=np.float32),
        "y": np.tile([0, 1], 3),
        "users": np.repeat(["train", "validation", "test"], 2),
        "official": np.array([True] * 4 + [False] * 2),
        "ids": np.array([f"id-{i}" for i in range(6)]),
        "splits": np.repeat(["train", "validation", "test"], 2),
    }
    source = tmp_path / "bad-initializer"
    source.mkdir()
    (source / "config.json").write_text(json.dumps({"classes": labels, "architecture": "gru"}))
    (source / "split.json").write_text(
        json.dumps({"train": ["id-0", "id-2"], "validation": [], "test": ["id-4", "id-5"]})
    )
    monkeypatch.setattr(training, "MODELS", tmp_path)
    monkeypatch.setattr(training, "load_dataset", lambda *args: (data, labels))
    monkeypatch.setattr(training.torch.cuda, "is_available", lambda: False)
    with pytest.raises(ValueError, match="validation samples"):
        training.train(
            dataset="slovo-camera-509",
            feature_version=5,
            job_id="rejected",
            initialize="bad-initializer",
        )


@pytest.mark.parametrize("paired_dataset", [None, "slovo-camera-509"])
def test_final_refit_uses_development_only_and_keeps_test_ids_held_out(
    tmp_path, monkeypatch, paired_dataset
):
    labels = ["a", "b", "c"]
    rng = np.random.default_rng(1)
    data = {
        "x": rng.normal(0, 0.1, (9, 32, 328)).astype(np.float32),
        "y": np.tile(np.arange(3), 3),
        "users": np.repeat(["train-person", "validation-person", "test-person"], 3),
        "official": np.array([True] * 6 + [False] * 3),
        "ids": np.array([f"sample-{i}" for i in range(9)]),
        "splits": np.repeat(["train", "validation", "test"], 3),
    }
    source = tmp_path / "development"
    source.mkdir()
    (source / "config.json").write_text(
        json.dumps(
            {
                "architecture": "tcn",
                "featureVersion": 5,
                "dataset": "slovo-509",
                "classes": labels,
                "selectedEpoch": 1,
                "validation": {"accuracy": 0.5, "loss": 1.0},
                "pairedDataset": paired_dataset,
            }
        )
    )
    monkeypatch.setattr(training, "MODELS", tmp_path)
    paired = {**data, "x": data["x"].copy()}
    paired["x"][6:] = 1000
    monkeypatch.setattr(
        training,
        "load_dataset",
        lambda dataset, *args: (paired if dataset == "slovo-camera-509" else data, labels),
    )
    monkeypatch.setattr(training.torch.cuda, "is_available", lambda: False)
    result = training.train(job_id="refit", refit_from="development", batch_size=8)
    split = json.loads((tmp_path / "refit/split.json").read_text())
    assert split["train"] == data["ids"][:6].tolist()
    assert split["test"] == data["ids"][6:].tolist() and split["validation"] == []
    assert result["metrics"]["trainSamples"] == 6 and result["metrics"]["testSamples"] == 3
    assert result["metrics"]["validationSamples"] == 0
    assert result["metrics"]["developmentValidationSamples"] == 3
    assert result["validation"] is None and result["selectedEpoch"] == 1
    assert len(result["history"]) == 1
    assert result["trainingViews"] == 6 * 4 * (2 if paired_dataset else 1)
    weights = training.torch.load(tmp_path / "refit/weights.pt", weights_only=True)
    assert weights["mean"].abs().max() < 1


def test_paired_views_reject_changed_split(monkeypatch):
    data = {
        "x": np.zeros((1, 32, 328)),
        "ids": np.array(["one"]),
        "y": np.array([0]),
        "users": np.array(["person"]),
        "official": np.array([True]),
        "splits": np.array(["train"]),
    }
    monkeypatch.setattr(
        training, "load_dataset", lambda *args: ({**data, "splits": np.array(["test"])}, ["a"])
    )
    with pytest.raises(ValueError, match="Paired splits differs"):
        training.paired_data(data, ["a"], "paired", 5)


def test_mixup_training_produces_finite_weights(tmp_path, monkeypatch):
    labels = ['a', 'b', 'c']
    rng = np.random.default_rng(7)
    data = dict(x=rng.normal(0, .1, (18,32,328)).astype(np.float32),
        y=np.tile([0,1,2],6), users=np.repeat(['train','validation','test'],6),
        official=np.array([True]*12+[False]*6), ids=np.array([f'mix-{i}' for i in range(18)]),
        splits=np.repeat(['train','validation','test'],6))
    monkeypatch.setattr(training, 'MODELS', tmp_path)
    monkeypatch.setattr(training, 'load_dataset', lambda *args: (data,labels))
    monkeypatch.setattr(training.torch.cuda, 'is_available', lambda: False)
    result=training.train(architecture='tcn',epochs=1,batch_size=4,job_id='mix',mixup_alpha=.2)
    assert result['mixupAlpha']==.2
    weights=training.torch.load(tmp_path/'mix'/'weights.pt',weights_only=True)
    assert all(training.torch.isfinite(v).all() for v in weights['state_dict'].values())


def test_auxiliary_training_exports_target_head_only(tmp_path, monkeypatch):
    labels=['a','b','c']; rng=np.random.default_rng(11)
    data=dict(x=rng.normal(0,.1,(18,32,328)).astype(np.float32),y=np.tile([0,1,2],6),
        users=np.repeat(['train','validation','test'],6),official=np.array([True]*12+[False]*6),
        ids=np.array([f'target-{i}' for i in range(18)]),splits=np.repeat(['train','validation','test'],6))
    extra=tmp_path/'datasets'/'pretrain-extra-20261110';extra.mkdir(parents=True)
    np.savez_compressed(extra/'processed-v5.npz',x=rng.normal(0,.1,(4,32,328)).astype(np.float32),
        y=np.array([0,1,0,1]),users=np.array(['train']*4),ids=np.array([f'extra-{i}' for i in range(4)]))
    (extra/'classes.json').write_text(json.dumps(['extra-a','extra-b']))
    monkeypatch.setattr(training,'ROOT',tmp_path)
    monkeypatch.setattr(training,'MODELS',tmp_path/'models')
    monkeypatch.setattr(training,'load_dataset',lambda *args:(data,labels))
    monkeypatch.setattr(training.torch.cuda,'is_available',lambda:False)
    result=training.train(architecture='tcn',epochs=1,batch_size=4,job_id='auxiliary-run',feature_version=5,
        auxiliary_dataset='pretrain-extra-20261110')
    weights=training.torch.load(tmp_path/'models'/'auxiliary-run'/'weights.pt',weights_only=True)
    model=training.TemporalModel(3,'tcn'); model.load_state_dict(weights['state_dict'])
    assert result['classes']==labels
    assert result['trainingViews']==10


@pytest.mark.parametrize("performer", ["validation", "test"])
def test_auxiliary_rejects_held_out_performers(tmp_path, monkeypatch, performer):
    labels = ["a", "b", "c"]
    data = dict(x=np.zeros((9,32,328),dtype=np.float32),y=np.tile([0,1,2],3),
        users=np.repeat(["train","validation","test"],3),official=np.array([True]*6+[False]*3),
        ids=np.array([f"id-{i}" for i in range(9)]),splits=np.repeat(["train","validation","test"],3))
    extra=tmp_path/"datasets"/"pretrain-extra-20261110";extra.mkdir(parents=True)
    np.savez_compressed(extra/"processed-v5.npz",x=np.zeros((1,32,328),dtype=np.float32),
        y=np.array([0]),users=np.array([performer]),ids=np.array(["extra-id"]))
    (extra/"classes.json").write_text(json.dumps(["extra"]))
    monkeypatch.setattr(training,"ROOT",tmp_path)
    monkeypatch.setattr(training,"MODELS",tmp_path/"models")
    monkeypatch.setattr(training,"load_dataset",lambda *args:(data,labels))
    with pytest.raises(ValueError,match="held-out people"):
        training.train(job_id="rejected-extra",feature_version=5,auxiliary_dataset="pretrain-extra-20261110")

"""Download the pinned MMS Tajik voice; run with services/ml/.venv Python."""
from pathlib import Path
from huggingface_hub import snapshot_download

root = Path(__file__).resolve().parents[1]
snapshot_download(
    "facebook/mms-tts-tgk",
    revision="df7cb4bd7ab732587045120cb502d5bda8d8c68c",
    local_dir=root / "models/speech/mms-tts-tgk",
    allow_patterns=["config.json", "tokenizer_config.json", "special_tokens_map.json", "vocab.json", "model.safetensors", "README.md"],
    max_workers=3,
)

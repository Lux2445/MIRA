"""Local Tajik speech, isolated from gesture inference (port 8001)."""
import io
import threading
from pathlib import Path

import numpy as np
import torch
from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, Field
from scipy.io.wavfile import write

app = FastAPI(title="MIRA Tajik speech")
model_path = Path(__file__).resolve().parents[2] / "models/speech/mms-tts-tgk"
lock = threading.Lock()
loaded = None
torch.set_num_threads(1)


class Speech(BaseModel):
    text: str = Field(min_length=1, max_length=500)


def load():
    global loaded
    if loaded is None:
        from transformers import AutoTokenizer, VitsModel
        tokenizer = AutoTokenizer.from_pretrained(model_path, local_files_only=True)
        model = VitsModel.from_pretrained(model_path, local_files_only=True).eval()
        loaded = tokenizer, model
    return loaded


@app.get("/health")
def health():
    return {"ready": (model_path / "config.json").exists(), "language": "tg-TJ"}


@app.post("/speech")
def speech(body: Speech):
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Введите текст для озвучивания.")
    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Озвучка занята. Повторите через несколько секунд.")
    try:
        tokenizer, model = load()
        inputs = tokenizer(text, return_tensors="pt")
        if inputs.input_ids.numel() == 0:
            raise HTTPException(422, "В тексте нет поддерживаемых букв.")
        with torch.inference_mode():
            samples = model(**inputs).waveform[0].numpy()
        buffer = io.BytesIO()
        write(buffer, model.config.sampling_rate, (np.clip(samples, -1, 1) * 32767).astype(np.int16))
        return Response(buffer.getvalue(), media_type="audio/wav", headers={"Cache-Control": "no-store"})
    except (OSError, ImportError) as error:
        raise HTTPException(503, "Таджикский голос ещё не установлен на сервере.") from error
    finally:
        lock.release()

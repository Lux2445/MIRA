import io
import wave
import pytest
from fastapi.testclient import TestClient
import speech


def test_speech_validation_and_busy_response():
    client = TestClient(speech.app)
    assert client.post('/speech', json={'text': ' '}).status_code == 422
    assert client.post('/speech', json={'text': 'a' * 501}).status_code == 422
    with speech.lock:
        assert client.post('/speech', json={'text': 'Салом'}).status_code == 429


@pytest.mark.skipif(not (speech.model_path / 'model.safetensors').exists(), reason='Voice weights unavailable')
def test_real_tajik_voice_returns_nonempty_pcm():
    response = TestClient(speech.app).post('/speech', json={'text': 'Салом, ман об мехоҳам.'})
    assert response.status_code == 200
    assert response.headers['content-type'] == 'audio/wav'
    with wave.open(io.BytesIO(response.content)) as audio:
        assert audio.getnchannels() == 1
        assert audio.getsampwidth() == 2
        assert audio.getnframes() > audio.getframerate() // 4

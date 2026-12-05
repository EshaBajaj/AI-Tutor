import io
import wave

import httpx

from app import stt


def wav_bytes(seconds: float) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(1)
        w.setframerate(1000)
        w.writeframes(b"\x80" * int(1000 * seconds))
    return buf.getvalue()


def post(client, data, mime="audio/webm"):
    return client.post("/api/stt", files={"audio": ("clip", data, mime)})


def test_audio_over_limit_rejected(client, monkeypatch):
    called = []

    async def sarvam(*a, **k):
        called.append(1)
        return "x"

    monkeypatch.setattr(stt, "sarvam_stt", sarvam)
    assert post(client, b"\0" * (2 * 1024 * 1024 + 1)).status_code == 413
    assert post(client, wav_bytes(31), "audio/wav").status_code == 413
    assert post(client, b"abc", "audio/mpeg").status_code == 415
    assert called == []


def test_sarvam_first(client, monkeypatch):
    async def sarvam(*a, **k):
        return "mid is four"

    monkeypatch.setattr(stt, "sarvam_stt", sarvam)
    assert post(client, b"abc").json() == {"transcript": "mid is four", "provider": "sarvam"}


def test_stt_falls_back_to_gemini_on_429(client, monkeypatch):
    async def sarvam(*a, **k):
        raise stt.SarvamQuotaError("429")

    async def gem(*a, **k):
        return "low is zero"

    monkeypatch.setattr(stt, "sarvam_stt", sarvam)
    monkeypatch.setattr(stt, "gemini_stt", gem)
    assert post(client, b"abc").json() == {"transcript": "low is zero", "provider": "gemini"}


def test_stt_falls_back_on_timeout(client, monkeypatch):
    async def sarvam(*a, **k):
        raise httpx.ReadTimeout("slow")

    async def gem(*a, **k):
        return "high is eight"

    monkeypatch.setattr(stt, "sarvam_stt", sarvam)
    monkeypatch.setattr(stt, "gemini_stt", gem)
    assert post(client, b"abc").json()["provider"] == "gemini"


def test_both_fail_returns_type_message(client, monkeypatch):
    async def sarvam(*a, **k):
        raise httpx.ConnectError("down")

    async def gem(*a, **k):
        raise RuntimeError("down")

    monkeypatch.setattr(stt, "sarvam_stt", sarvam)
    monkeypatch.setattr(stt, "gemini_stt", gem)
    assert post(client, b"abc").json() == {"transcript": "", "error": "voice_unavailable"}


def test_sarvam_request_asks_for_english(monkeypatch):
    """Transcribe in the language spoken, auto-detected (no fixed language_code)."""
    import asyncio

    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["key"] = request.headers.get("api-subscription-key")
        seen["body"] = request.read().decode("latin-1")
        return httpx.Response(200, json={"transcript": "mid is four", "language_code": "hi-IN"})

    real = httpx.AsyncClient
    monkeypatch.setattr(stt.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")

    assert asyncio.run(stt.sarvam_stt(b"RIFF....", "audio/wav")) == "mid is four"
    assert seen["url"] == stt.SARVAM_URL and seen["key"] == "test-key"
    assert 'name="mode"\r\n\r\ntranscribe' in seen["body"]
    assert f'name="model"\r\n\r\n{stt.SARVAM_MODEL}' in seen["body"]
    assert "language_code" not in seen["body"]

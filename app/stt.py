"""Speech to text: Sarvam first, Gemini fallback, then ask the learner to type."""
from __future__ import annotations

import io
import os
import wave

import httpx

SARVAM_URL = "https://api.sarvam.ai/speech-to-text"
SARVAM_MODEL = os.environ.get("SARVAM_STT_MODEL", "saaras:v3")


class SarvamQuotaError(Exception):
    pass


def wav_seconds(audio: bytes) -> float | None:
    try:
        with wave.open(io.BytesIO(audio)) as w:
            return w.getnframes() / float(w.getframerate())
    except Exception:
        return None


async def sarvam_stt(audio: bytes, mime: str, timeout: float = 10) -> str:
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not key:
        raise SarvamQuotaError("no key")
    ext = "wav" if "wav" in mime else "webm"
    async with httpx.AsyncClient(timeout=timeout) as client:
        r = await client.post(
            SARVAM_URL,
            headers={"api-subscription-key": key},
            files={"file": (f"clip.{ext}", audio, mime.split(";")[0])},
            data={"model": SARVAM_MODEL, "language_code": "unknown"},
        )
    if r.status_code in (402, 429):
        raise SarvamQuotaError(str(r.status_code))
    r.raise_for_status()
    return (r.json() or {}).get("transcript", "") or ""


async def gemini_stt(audio: bytes, mime: str) -> str:
    from google import genai
    from google.genai import types

    from app.ai.client import GEMINI_MODEL

    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        raise RuntimeError("no key")
    client = genai.Client(api_key=key)
    resp = await client.aio.models.generate_content(
        model=GEMINI_MODEL,
        contents=[types.Part.from_bytes(data=audio, mime_type=mime.split(";")[0]),
                  "Transcribe this audio exactly. Return only the words spoken."],
    )
    return (resp.text or "").strip()


async def transcribe(audio: bytes, mime: str) -> dict:
    try:
        text = await sarvam_stt(audio, mime, timeout=10)
        if text.strip():
            return {"transcript": text.strip(), "provider": "sarvam"}
    except (httpx.HTTPError, SarvamQuotaError, ValueError):
        pass
    try:
        text = await gemini_stt(audio, mime)
        if text:
            return {"transcript": text, "provider": "gemini"}
    except Exception:
        pass
    return {"transcript": "", "error": "voice_unavailable"}

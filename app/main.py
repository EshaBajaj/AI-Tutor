"""AI Tutor API: one FastAPI service serves the page and the API.

Every turn: guards -> classify (Gemini) -> check (code) -> decide (code) -> respond (Gemini) -> leak guard.
"""
from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app import checker, guards, state, stt
from app.ai import fallback
from app.ai.client import AIUnavailable, Tutor, build_tutor
from app.ai.schemas import Classification, TokenRequest, TurnRequest
from app.tutoring import compose, contract, note, reconcile

__all__ = ["app", "limiter", "reconcile"]  # reconcile is re-exported for tests and evals

WEB_DIR = Path(__file__).resolve().parent.parent / "public"  # React build (Vercel serves it from the CDN)
RATE = os.environ.get("RATE_LIMIT", "30/minute")

limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="AI Tutor", description="A Binary Search tutor that guides instead of answering.")
app.state.limiter = limiter
app.state.tutor = build_tutor()
OFFLINE = Tutor(None)  # labelled rule-based replies, no provider call


@app.exception_handler(RateLimitExceeded)
async def _rate_limited(request: Request, exc: RateLimitExceeded):
    return JSONResponse({"detail": "rate_limited"}, status_code=429)


# ---------- helpers ----------
def _load(token: str) -> state.RunState:
    if state.is_spent(token):
        raise HTTPException(409, "stale_token")
    try:
        s = state.verify(token)
    except state.BadToken:
        raise HTTPException(400, "bad_token") from None
    if s.status == state.COMPLETE or s.turn >= state.MAX_TURNS:
        raise HTTPException(409, "run_complete")
    return s


# ---------- routes ----------
@app.get("/api/health")
async def health(request: Request):
    # Booleans only: says whether config is loaded, never the values.
    return {"ok": True, "ai": request.app.state.tutor.online,
            "token_secret": bool(os.environ.get("TOKEN_SECRET", "").strip())}


@app.post("/api/run")
@limiter.limit(RATE)
async def new_run(request: Request):
    s = state.RunState()
    return {"state_token": state.sign(s), "meters": s.meters(), "status": s.status}


@app.post("/api/turn")
@limiter.limit(RATE)
async def turn(body: TurnRequest, request: Request):
    s = _load(body.state_token)
    tutor = request.app.state.tutor
    text, truncated = guards.clean(body.text)
    pipeline = ["guards"]
    pre = guards.prefilter(text)
    chk = None
    ai_down = False
    if pre:
        c = Classification(intent=pre)
        pipeline.append(f"prefilter:{pre}")
    else:
        try:
            c = await tutor.classify(text)
            # Any language in: the checker grades the faithful English rendering (numbers as digits).
            chk = checker.check(c.english_text or text)
            state.set_language(s, c.language)
            pipeline.append("classify")
        except AIUnavailable:
            chk = checker.check(text)
            c = fallback.classify(text, chk)
            ai_down = True
            pipeline.append("classify:fallback")
        pipeline.append("check")
        c = reconcile(c, chk, ai_down)
    action = state.advance(s, c)
    pipeline.append(f"decide:{action}")
    # If Gemini already failed this turn (quota, outage), answer with the labelled fallback straight away.
    out = await compose(action, s, c, chk, text, OFFLINE if ai_down else tutor)
    state.add_note(s, note(s, c, chk, action, out["message"]))
    out["fallback"] = out["fallback"] or ai_down
    pipeline.append("respond" + (":fallback" if out["fallback"] else "") if action != state.REDIRECT else "respond:template")
    state.mark_spent(body.state_token)
    return contract(s, action, out, {"classification": c.model_dump(), "checker": chk or {}, "pipeline": pipeline, "truncated": truncated})


@app.post("/api/solution")
@limiter.limit(RATE)
async def solution(body: TokenRequest, request: Request):
    s = _load(body.state_token)
    action = state.reveal_now(s)
    c = Classification(intent="solution_request")
    out = await compose(action, s, c, None, "", request.app.state.tutor)
    state.mark_spent(body.state_token)
    return contract(s, action, out, {"classification": c.model_dump(), "checker": {}, "pipeline": ["button", f"decide:{action}", "respond"]})


@app.post("/api/stt")
@limiter.limit(RATE)
async def speech_to_text(request: Request, audio: UploadFile = File(...)):
    mime = (audio.content_type or "").split(";")[0].strip().lower()
    if mime not in guards.AUDIO_MIME:
        raise HTTPException(415, "audio must be webm or wav")
    data = await audio.read(guards.MAX_AUDIO_BYTES + 1)
    if len(data) > guards.MAX_AUDIO_BYTES:
        raise HTTPException(413, "clip over 2 MB")
    secs = stt.wav_seconds(data) if "wav" in mime else None
    if secs is not None and secs > guards.MAX_AUDIO_SECONDS:
        raise HTTPException(413, "clip over 30 s")
    if not data:
        return {"transcript": "", "error": "voice_unavailable"}
    res = await stt.transcribe(data, mime)
    if res.get("transcript"):
        res["transcript"], _ = guards.clean(res["transcript"])
    return res


if WEB_DIR.is_dir():  # the React build; the API still runs without it
    app.mount("/", StaticFiles(directory=WEB_DIR, html=True), name="web")

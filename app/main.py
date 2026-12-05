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
from app.concept import EXTENSION, HINT1_NODES, HINT2_GUIDANCE, MISCONCEPTIONS, NEXT_STEPS, REVEAL_NODES, TRACE_TEXT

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
        raise HTTPException(400, "bad_token")
    if s.status == state.COMPLETE or s.turn >= state.MAX_TURNS:
        raise HTTPException(409, "run_complete")
    return s


def reconcile(c: Classification, chk: dict, from_fallback: bool) -> Classification:
    """The deterministic checker must agree before a run can end in SUMMARY."""
    if c.intent != "attempt" or from_fallback:
        return c
    g, v = c.correctness, chk["verdict"]
    upd: dict = {}
    if g == "correct" and v != "correct":
        upd["correctness"] = v if v in ("partial", "incorrect") else "partial"
    elif v == "correct" and g in ("correct", "partial"):
        upd["correctness"] = "correct"
    elif g == "unclear" and v in ("partial", "incorrect"):
        upd["correctness"] = v
    elif g == "partial" and v == "incorrect":  # the checker found a definite wrong step (e.g. low = mid)
        upd["correctness"] = "incorrect"
    final = upd.get("correctness", g)
    if final != "correct" and c.misconception in ("none", "other") and chk["issues"]:
        upd["misconception"] = chk["issues"][0]
    if final == "correct":
        upd["misconception"] = "none"
    return c.model_copy(update=upd) if upd else c


def _stats(s: state.RunState) -> str:
    h = s.hints_given
    return f"{s.turn} turn{'s' if s.turn != 1 else ''} · {h} hint{'' if h == 1 else 's'}"


def _why(s: state.RunState, lbl: str) -> str:
    if lbl == state.DEMONSTRATED:
        return "Correct before any hint: every mid, every boundary move and the final index."
    if lbl == state.DEVELOPING:
        return f"Correct after {s.hints_given} hint{'s' if s.hints_given > 1 else ''}: you closed the gap and finished the trace."
    return "You saw the worked solution this time. Notice how each comparison drops mid from the range."


def _right(c: Classification, chk: dict | None) -> str:
    from app.concept import CHECKPOINTS

    met = sorted(set(c.checkpoints_met) | set((chk or {}).get("checkpoints", [])))
    return "; ".join(CHECKPOINTS[n] for n in met if n in CHECKPOINTS) or "they engaged with the problem"


def _seen(chk: dict | None) -> str:
    if not chk:
        return "nothing concrete"
    parts = []
    parts.append(f"middle indices named: {chk['mids']}" if chk.get("mids") else "no middle index named")
    if chk.get("lows") or chk.get("highs"):
        parts.append(f"boundary values given: low {chk.get('lows') or '-'}, high {chk.get('highs') or '-'}")
    else:
        parts.append("no low/high updates described")
    parts.append(f"final index given: {chk['final_index']}" if chk.get("final_index") is not None else "no final index")
    parts.append(f"count given: {chk['count']}" if chk.get("count") is not None else "no count of checks")
    if chk.get("issues"):
        parts.append("issues spotted: " + ", ".join(chk["issues"]))
    return "; ".join(parts)


def _note(s: state.RunState, c: Classification, chk: dict | None, action: str, msg: dict) -> str:
    """One line of run context, built by code: what the learner showed, and what the tutor did."""
    what = c.intent + (f"/{c.correctness}" if c.intent == "attempt" else "")
    seen = _seen(chk) if chk else ""
    did = action
    if action in (state.HINT_1, state.HINT_2):
        focus = "; ".join(n["title"] for n in msg.get("nodes", [])) or msg["text"][:90]
        did += f" (asked about: {focus})"
    return f"Turn {s.turn}: {what}" + (f" [{seen}]" if seen else "") + f" -> {did}"


async def compose(action: str, s: state.RunState, c: Classification, chk: dict | None, text: str, tutor) -> dict:
    fb, leak = False, "clean"
    summary = None
    if action == state.REDIRECT and c.intent == "chat":
        # A greeting or "how does this work": warm, relevant wording, but it is a redirect and used a turn.
        reply, fb, leak = await tutor.respond("CHAT", {"text": text, "turns_left": state.MAX_TURNS - s.turn})
        msg = {"kind": "redirect", "tag": "Used a turn · no hint", "text": reply.text, "nodes": []}
    elif action == state.REDIRECT:
        msg = {"kind": "redirect", "tag": "Used a turn · no hint", "text": fallback.REDIRECTS.get(c.intent, fallback.REDIRECTS["off_topic"]), "nodes": []}
        leak = "n/a"
    elif action in (state.HINT_1, state.HINT_2, state.CLARIFY):
        mis = c.misconception if c.misconception not in ("none", "other") else (state.gap(s) or "other")
        stuck = c.intent == "hint_request" or bool(fallback.STUCK.search(text))
        ctx = {"text": text, "right": _right(c, chk) if not stuck else "nothing yet (they are unsure)",
               "quote": c.learner_quote[:120], "intent": "hint_request" if stuck else c.intent,
               "mood": "unsure, stuck or discouraged" if stuck else "made an attempt",
               "misconception": mis, "guidance": MISCONCEPTIONS.get(mis, ("", HINT2_GUIDANCE))[1],
               "history": state.history(s), "seen": _seen(chk)}
        reply, fb, leak = await tutor.respond(action, ctx)
        if action == state.CLARIFY:
            msg = {"kind": "clarify", "tag": "Quick question", "text": reply.text, "nodes": []}
        else:
            n = 1 if action == state.HINT_1 else 2
            nodes = [nd.model_dump() for nd in reply.nodes][:3] if action == state.HINT_1 else []
            if action == state.HINT_1 and len(nodes) < 3:
                nodes = HINT1_NODES
            msg = {"kind": "hint", "tag": f"Hint {n} of {s.max_hints}", "text": reply.text, "nodes": nodes}
    else:  # SUMMARY or REVEAL
        lbl = state.label(s)
        g = state.gap(s)
        next_step = NEXT_STEPS.get(g, NEXT_STEPS["other"]) if (g or action == state.REVEAL) else EXTENSION
        ctx = {"text": text, "label": lbl, "hints": s.hints_given, "next_step": next_step}
        reply, fb, leak = await tutor.respond(action, ctx)
        why = reply.why.strip() or _why(s, lbl)
        summary = {"label": lbl, "why": why, "next_step": next_step, "stats": _stats(s)}
        if action == state.SUMMARY:
            msg = {"kind": "summary", "tag": "", "text": reply.text, "nodes": []}
        else:
            msg = {"kind": "reveal", "tag": "Solution", "text": f"{reply.text.strip()} {TRACE_TEXT}".strip(), "nodes": REVEAL_NODES}
    return {"message": msg, "summary": summary, "fallback": fb, "leak": leak}


def _contract(s: state.RunState, action: str, out: dict, debug: dict) -> dict:
    return {
        "message": out["message"],
        "summary": out["summary"],
        "meters": s.meters(),
        "status": s.status,
        "action": action,
        "fallback": out["fallback"],
        "state_token": state.sign(s),
        "debug": {**debug, "leak_guard": out["leak"], "run_state": s.meters() | {"hints_given": s.hints_given, "max_hints": s.max_hints, "status": s.status}},
    }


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
        chk = checker.check(text)
        try:
            c = await tutor.classify(text)
            pipeline.append("classify")
        except AIUnavailable:
            c = fallback.classify(text, chk)
            ai_down = True
            pipeline.append("classify:fallback")
        pipeline.append("check")
        c = reconcile(c, chk, ai_down)
    action = state.advance(s, c)
    pipeline.append(f"decide:{action}")
    # If Gemini already failed this turn (quota, outage), answer with the labelled fallback straight away.
    out = await compose(action, s, c, chk, text, OFFLINE if ai_down else tutor)
    state.add_note(s, _note(s, c, chk, action, out["message"]))
    out["fallback"] = out["fallback"] or ai_down
    pipeline.append("respond" + (":fallback" if out["fallback"] else "") if action != state.REDIRECT else "respond:template")
    state.mark_spent(body.state_token)
    return _contract(s, action, out, {"classification": c.model_dump(), "checker": chk or {}, "pipeline": pipeline, "truncated": truncated})


@app.post("/api/solution")
@limiter.limit(RATE)
async def solution(body: TokenRequest, request: Request):
    s = _load(body.state_token)
    action = state.reveal_now(s)
    c = Classification(intent="solution_request")
    out = await compose(action, s, c, None, "", request.app.state.tutor)
    state.mark_spent(body.state_token)
    return _contract(s, action, out, {"classification": c.model_dump(), "checker": {}, "pipeline": ["button", f"decide:{action}", "respond"]})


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

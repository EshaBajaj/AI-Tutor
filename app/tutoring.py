"""Turn logic between the routes and the model: reconcile the two verdicts, build the reply, record run context.

Routes in app.main stay thin: they load the signed state, call these functions and return the contract.
"""
from __future__ import annotations

from app import state
from app.ai import fallback
from app.ai.schemas import Classification
from app.concept import (
    CHECKPOINTS,
    EXTENSION,
    HINT1_NODES,
    HINT2_GUIDANCE,
    MISCONCEPTIONS,
    NEXT_STEPS,
    REVEAL_NODES,
    TRACE_TEXT,
)

REDIRECT_TAG = "Used a turn · no hint"
MAX_HINT1_NODES = 3
QUOTE_CHARS = 120
FOCUS_CHARS = 90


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


def stats(s: state.RunState) -> str:
    h = s.hints_given
    return f"{s.turn} turn{'s' if s.turn != 1 else ''} · {h} hint{'' if h == 1 else 's'}"


def default_why(s: state.RunState, lbl: str) -> str:
    """Used when the model gives no reason for the label."""
    if lbl == state.DEMONSTRATED:
        return "Correct before any hint: every mid, every boundary move and the final index."
    if lbl == state.DEVELOPING:
        return f"Correct after {s.hints_given} hint{'s' if s.hints_given > 1 else ''}: you closed the gap and finished the trace."
    return "You saw the worked solution this time. Notice how each comparison drops mid from the range."


def what_was_right(c: Classification, chk: dict | None) -> str:
    met = sorted(set(c.checkpoints_met) | set((chk or {}).get("checkpoints", [])))
    return "; ".join(CHECKPOINTS[n] for n in met if n in CHECKPOINTS) or "they engaged with the problem"


def seen(chk: dict | None) -> str:
    """What the checker found in the learner's message, in words the hint prompt can use."""
    if not chk:
        return "nothing concrete"
    parts = [f"middle indices named: {chk['mids']}" if chk.get("mids") else "no middle index named"]
    if chk.get("lows") or chk.get("highs"):
        parts.append(f"boundary values given: low {chk.get('lows') or '-'}, high {chk.get('highs') or '-'}")
    else:
        parts.append("no low/high updates described")
    parts.append(f"final index given: {chk['final_index']}" if chk.get("final_index") is not None else "no final index")
    parts.append(f"count given: {chk['count']}" if chk.get("count") is not None else "no count of checks")
    if chk.get("issues"):
        parts.append("issues spotted: " + ", ".join(chk["issues"]))
    return "; ".join(parts)


def note(s: state.RunState, c: Classification, chk: dict | None, action: str, msg: dict) -> str:
    """One line of run context, built by code: what the learner showed, and what the tutor did."""
    what = c.intent + (f"/{c.correctness}" if c.intent == "attempt" else "")
    found = seen(chk) if chk else ""
    did = action
    if action in (state.HINT_1, state.HINT_2):
        focus = "; ".join(n["title"] for n in msg.get("nodes", [])) or msg["text"][:FOCUS_CHARS]
        did += f" (asked about: {focus})"
    return f"Turn {s.turn}: {what}" + (f" [{found}]" if found else "") + f" -> {did}"


def reply_language(s: state.RunState, c: Classification, text: str) -> str:
    """This message's language if known; with no message (Show solution) the run's last one; else mirror."""
    name = state.clean_language(c.language)
    if name:
        return name
    return "" if text.strip() else s.lang


def _hint_context(s: state.RunState, c: Classification, chk: dict | None, text: str) -> dict:
    mis = c.misconception if c.misconception not in ("none", "other") else (state.gap(s) or "other")
    stuck = c.intent == "hint_request" or bool(fallback.STUCK.search(text))
    return {
        "text": text,
        "right": "nothing yet (they are unsure)" if stuck else what_was_right(c, chk),
        "quote": c.learner_quote[:QUOTE_CHARS],
        "intent": "hint_request" if stuck else c.intent,
        "mood": "unsure, stuck or discouraged" if stuck else "made an attempt",
        "misconception": mis,
        "guidance": MISCONCEPTIONS.get(mis, ("", HINT2_GUIDANCE))[1],
        "history": state.history(s),
        "seen": seen(chk),
        "language": reply_language(s, c, text),
    }


async def _redirect(s: state.RunState, c: Classification, text: str, tutor):
    if c.intent == "chat":
        # A greeting or "how does this work": warm, relevant wording, but it is a redirect and used a turn.
        ctx = {"text": text, "turns_left": state.MAX_TURNS - s.turn, "language": reply_language(s, c, text)}
        reply, fb, leak = await tutor.respond("CHAT", ctx)
        return {"kind": "redirect", "tag": REDIRECT_TAG, "text": reply.text, "nodes": []}, None, fb, leak
    text = fallback.REDIRECTS.get(c.intent, fallback.REDIRECTS["off_topic"])
    return {"kind": "redirect", "tag": REDIRECT_TAG, "text": text, "nodes": []}, None, False, "n/a"


async def _guide(action: str, s: state.RunState, c: Classification, chk: dict | None, text: str, tutor):
    reply, fb, leak = await tutor.respond(action, _hint_context(s, c, chk, text))
    if action == state.CLARIFY:
        return {"kind": "clarify", "tag": "Quick question", "text": reply.text, "nodes": []}, None, fb, leak
    n = 1 if action == state.HINT_1 else 2
    nodes = []
    if action == state.HINT_1:
        nodes = [nd.model_dump() for nd in reply.nodes][:MAX_HINT1_NODES]
        if len(nodes) < MAX_HINT1_NODES:
            nodes = HINT1_NODES
    return {"kind": "hint", "tag": f"Hint {n} of {s.max_hints}", "text": reply.text, "nodes": nodes}, None, fb, leak


async def _finish(action: str, s: state.RunState, c: Classification, text: str, tutor):
    lbl = state.label(s)
    g = state.gap(s)
    next_step = NEXT_STEPS.get(g, NEXT_STEPS["other"]) if (g or action == state.REVEAL) else EXTENSION
    ctx = {"text": text, "label": lbl, "hints": s.hints_given, "next_step": next_step, "language": reply_language(s, c, text)}
    reply, fb, leak = await tutor.respond(action, ctx)
    summary = {"label": lbl, "why": reply.why.strip() or default_why(s, lbl), "next_step": next_step, "stats": stats(s)}
    if action == state.SUMMARY:
        msg = {"kind": "summary", "tag": "", "text": reply.text, "nodes": []}
    else:
        msg = {"kind": "reveal", "tag": "Solution", "text": f"{reply.text.strip()} {TRACE_TEXT}".strip(), "nodes": REVEAL_NODES}
    return msg, summary, fb, leak


async def compose(action: str, s: state.RunState, c: Classification, chk: dict | None, text: str, tutor) -> dict:
    """Build the tutor's reply for the action the state machine chose."""
    if action == state.REDIRECT:
        msg, summary, fb, leak = await _redirect(s, c, text, tutor)
    elif action in (state.HINT_1, state.HINT_2, state.CLARIFY):
        msg, summary, fb, leak = await _guide(action, s, c, chk, text, tutor)
    else:  # SUMMARY or REVEAL
        msg, summary, fb, leak = await _finish(action, s, c, text, tutor)
    return {"message": msg, "summary": summary, "fallback": fb, "leak": leak}


def contract(s: state.RunState, action: str, out: dict, debug: dict) -> dict:
    """The response body every turn returns, with a freshly signed state token."""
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

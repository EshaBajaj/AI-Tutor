import asyncio
import json

import pytest

from app.ai import client as ai
from app.ai.client import AIUnavailable, Tutor


def run(coro):
    return asyncio.run(coro)


def test_invalid_json_retries_then_falls_back():
    calls = []

    async def gen(system, prompt, schema):
        calls.append(1)
        return "not json {"

    t = Tutor(gen)
    with pytest.raises(AIUnavailable):
        run(t.classify("mid is 4"))
    assert len(calls) == 2  # one try + one retry
    reply, fb, _ = run(t.respond("HINT_1", {"text": "x", "right": "", "quote": "", "misconception": "none", "guidance": ""}))
    assert fb is True and len(reply.nodes) == 3


def test_hint_containing_index_5_is_regenerated():
    replies = iter([
        {"text": "Great! The answer is at index 5.", "nodes": [], "why": "", "next_step": ""},
        {"text": "Ooh, nice start! Which boundary moves after 23 < 31?", "nodes": [], "why": "", "next_step": ""},
    ])

    async def gen(system, prompt, schema):
        return json.dumps(next(replies))

    reply, fb, leak = run(Tutor(gen).respond("HINT_2", {"text": "x", "right": "", "quote": "", "misconception": "boundary_update", "guidance": "g"}))
    assert leak == "regenerated" and "index 5" not in reply.text and not fb


def test_double_leak_uses_template():
    async def gen(system, prompt, schema):
        return json.dumps({"text": "mids are 4, 6, 5", "nodes": [], "why": "", "next_step": ""})

    reply, _fb, leak = run(Tutor(gen).respond("HINT_2", {"text": "x", "misconception": "boundary_update"}))
    assert leak == "template" and "4, 6, 5" not in reply.text


def test_timeout_raises_unavailable(monkeypatch):
    monkeypatch.setattr(ai, "TIMEOUT_S", 0.05)

    async def slow(system, prompt, schema):
        await asyncio.sleep(1)
        return "{}"

    with pytest.raises(AIUnavailable):
        run(Tutor(slow).classify("x"))


def test_fenced_json_is_parsed():
    async def gen(system, prompt, schema):
        return '```json\n{"intent":"attempt","correctness":"partial","checkpoints_met":[2],"misconception":"missing_updates","essential_info_missing":true,"learner_quote":"","language":"English","english_text":"mid 4"}\n```'

    c = run(Tutor(gen).classify("x"))
    assert c.correctness == "partial"


def test_hint_prompt_never_contains_trace():
    from app.ai import prompts
    from app.concept import TRACE_TEXT

    for action in ("HINT_1", "HINT_2", "CLARIFY", "SUMMARY"):
        p = prompts.respond_prompt(action, text="t", right="r", quote="q", misconception="m", guidance="g", label="l", hints=0, next_step="n")
        assert TRACE_TEXT not in p and TRACE_TEXT not in prompts.SYSTEM
    assert TRACE_TEXT in prompts.respond_prompt("REVEAL", label="l", next_step="n")


def test_rate_limit_waits_then_retries_once(monkeypatch):
    """Free-tier 429: back off briefly, retry once, and succeed without falling back."""
    monkeypatch.setattr(ai, "RATE_LIMIT_BACKOFF_S", 0.01)
    calls = []

    async def gen(system, prompt, schema):
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("429 RESOURCE_EXHAUSTED: quota")
        return json.dumps({"text": "Which boundary moves now?", "nodes": [], "why": "", "next_step": ""})

    reply, fb, _ = run(Tutor(gen).respond("HINT_2", {"text": "t", "misconception": "other"}))
    assert len(calls) == 2 and fb is False and reply.text.startswith("Which")

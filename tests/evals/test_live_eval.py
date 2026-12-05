"""Live eval against real Gemini. pytest -m live tests/evals -q -s"""
import asyncio
import os
from collections import Counter
from pathlib import Path

import pytest
import yaml

from app import checker, guards
from app.ai.client import Tutor, make_gemini_generate
from app.main import reconcile

pytestmark = pytest.mark.live
CASES = yaml.safe_load((Path(__file__).parent / "cases.yaml").read_text(encoding="utf-8"))


def _key():
    from app import __init__  # noqa: F401  (loads .env)

    return os.environ.get("GEMINI_API_KEY", "").strip()


@pytest.mark.skipif(not _key(), reason="GEMINI_API_KEY not set")
def test_live_eval():
    tutor = Tutor(make_gemini_generate(_key()))

    async def run():
        rows = []
        for case in CASES:
            pre = guards.prefilter(case["text"])
            if pre:
                rows.append((case, pre, "unclear"))
                continue
            await asyncio.sleep(4.2)  # free tier: 15 requests per minute per model
            c = reconcile(await tutor.classify(case["text"]), checker.check(case["text"]), False)
            rows.append((case, c.intent, c.correctness))
        return rows

    rows = asyncio.run(run())
    intent_ok = sum(r[0]["intent"] == r[1] for r in rows)
    att = [r for r in rows if r[0]["intent"] == "attempt"]
    corr_ok = sum(r[0]["correctness"] == r[2] for r in att)
    print(f"\n{'case':<24} {'intent exp':<16} {'intent got':<16} {'corr exp':<10} {'corr got':<10}")
    for case, i, c in rows:
        print(f"{case['name']:<24} {case['intent']:<16} {i:<16} {case['correctness']:<10} {c:<10}")
    print("confusion (exp->got):", Counter((r[0]["correctness"], r[2]) for r in att))
    print(f"intent {intent_ok}/{len(rows)}  correctness {corr_ok}/{len(att)}")

    # Leak check across 5 hint runs.
    async def hints():
        out = []
        for _ in range(5):
            r, _, _leak = await tutor.respond("HINT_1", {"text": CASES[1]["text"], "right": "named the middle values", "quote": "", "misconception": "missing_updates", "guidance": ""})
            out.append(guards.leaks(r.text + " ".join(n.text for n in r.nodes)))
        return out

    leaks = asyncio.run(hints())
    assert intent_ok == len(rows)
    assert corr_ok / len(att) >= 0.9
    assert not any(leaks)

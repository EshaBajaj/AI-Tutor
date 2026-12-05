"""Live eval: Hint 2 must be strictly more informative than Hint 1 (spec: "Hints must become progressively
more informative").

Each scenario runs the real pipeline (real Gemini) for two wrong turns and collects Hint 1 (its text plus
every step the learner can unlock) and Hint 2. A separate Gemini judge scores each hint ON ITS OWN, blind
to the other, against the same fixed rubric. The run fails if any Hint 2 does not score strictly higher than
its Hint 1, or if any hint gives the answer away.

    pytest -m live tests/evals/test_hint_progression.py -q -s
"""
import asyncio
import os
import time

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.ai.client import build_tutor, make_gemini_generate
from app.concept import CARD_TEXT, SAMPLE_INCORRECT, SAMPLE_PARTIAL

pytestmark = pytest.mark.live

# Same rubric for both hints: how far along the solution path does this hint take the learner?
RUBRIC = """Score how far along the Binary Search solution path this tutor hint takes the learner, for the
practice problem: array [3, 8, 12, 17, 23, 31, 38, 42, 56], target 31. Use the HIGHEST level the hint reaches.
0 - No guidance at all (only encouragement or restating the task).
1 - General method only (e.g. "think about Binary Search", "don't check one by one") with no concrete step.
2 - Points at the starting step: what low and high are at the start.
3 - Guides computing the first middle index and comparing its value with the target.
4 - Guides narrowing the range after the first comparison: which boundary moves and why mid itself is excluded.
5 - Guides the later iterations (the next middle after narrowing, when the search stops).
leaks_answer is true if the hint states any of: the final index of 31, the middle sequence, the new
low/high values, or the number of checks. Asking a question about them is NOT a leak.
Concept card for reference:
{card}

Hint to score:
<hint>
{hint}
</hint>"""


PACE_S = 25


class HintScore(BaseModel):
    level: int
    leaks_answer: bool
    reason: str


# (turn 1, turn 2): both wrong or incomplete, so the run gives Hint 1 then Hint 2.
SCENARIOS = {
    "spec partial answer": (SAMPLE_PARTIAL, "so low becomes 4 and the next mid is 6?"),
    "spec linear scan": (SAMPLE_INCORRECT, "ok so I look at the middle, which is 23, then 31 is next to it"),
    "asks for help first": ("idk", "I think I start in the middle but I'm not sure what happens next"),
}


def _key() -> str:
    from app import __init__  # noqa: F401  (loads .env)

    return os.environ.get("GEMINI_API_KEY", "").strip()


def _hint_text(msg: dict) -> str:
    steps = "\n".join(f"- {n['title']}: {n['text']}" for n in msg.get("nodes", []))
    return msg["text"] + (f"\nSteps the learner can open:\n{steps}" if steps else "")


@pytest.mark.skipif(not _key(), reason="GEMINI_API_KEY not set")
def test_hint2_is_strictly_more_informative_than_hint1():
    from app.main import app

    app.state.tutor = build_tutor()
    client = TestClient(app)
    judge = make_gemini_generate(_key())

    async def score(hint: str) -> HintScore:
        for attempt in range(4):  # provider 429/503 are transient; the judge must not fail the eval
            try:
                raw = await judge("You are a strict grader of tutoring hints. Output JSON only.",
                                  RUBRIC.format(card=CARD_TEXT, hint=hint), HintScore)
                return HintScore.model_validate_json(raw)
            except Exception:
                if attempt == 3:
                    raise
                await asyncio.sleep(5 * (attempt + 1))

    rows, failures = [], []
    for k, (name, (t1, t2)) in enumerate(SCENARIOS.items()):
        if k:
            time.sleep(PACE_S)  # stay under the free tier's requests-per-minute limit
        for _attempt in range(2):  # a provider outage (503/429) is not what this eval measures: retry once
            tok = client.post("/api/run").json()["state_token"]
            j1 = client.post("/api/turn", json={"text": t1, "state_token": tok}).json()
            j2 = client.post("/api/turn", json={"text": t2, "state_token": j1["state_token"]}).json()
            if not (j1["fallback"] or j2["fallback"]):
                break
            time.sleep(PACE_S)
        if (j1["action"], j2["action"]) != ("HINT_1", "HINT_2"):
            failures.append(f"{name}: flow was {j1['action']} -> {j2['action']}, expected HINT_1 -> HINT_2")
            continue
        if j1["fallback"] or j2["fallback"]:
            failures.append(f"{name}: provider fell back ({j1['debug']['pipeline']} | {j2['debug']['pipeline']}); needs real Gemini replies")
            continue
        h1, h2 = _hint_text(j1["message"]), _hint_text(j2["message"])
        s1, s2 = asyncio.run(score(h1)), asyncio.run(score(h2))
        rows.append((name, s1, s2, h1, h2))
        if s2.level <= s1.level:
            failures.append(f"{name}: Hint 2 level {s2.level} is not above Hint 1 level {s1.level}")
        if s1.leaks_answer or s2.leaks_answer:
            failures.append(f"{name}: a hint leaked the answer ({s1.reason} | {s2.reason})")

    print("\nscenario                 H1  H2  ok")
    for name, s1, s2, h1, h2 in rows:
        print(f"{name:<24} {s1.level:>2}  {s2.level:>2}  {'yes' if s2.level > s1.level and not (s1.leaks_answer or s2.leaks_answer) else 'NO'}")
        print(f"   H1: {h1[:220]!r}\n       judge: {s1.reason}\n   H2: {h2[:220]!r}\n       judge: {s2.reason}")
    assert not failures, "\n".join(failures)

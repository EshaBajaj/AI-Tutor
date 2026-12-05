"""Rules taken straight from the challenge spec."""
import re

import pytest

from app import guards
from app.ai import fallback, prompts
from app.concept import EXTENSION, NEXT_STEPS

CLUE = re.compile(r"\b(mid|middle|low|high|half|halves|sorted|index|indices|left|right|look first|23|38)\b", re.I)


@pytest.mark.parametrize("kind", ["injection", "off_topic", "empty"])
def test_redirects_carry_no_clue(kind):
    # A clue-bearing question counts as a hint; redirects must never count as hints.
    assert not CLUE.search(fallback.REDIRECTS[kind])


def test_fallback_clarify_is_neutral():
    assert not CLUE.search(fallback.reply("CLARIFY").text)


@pytest.mark.parametrize("text", ["I dont know ?", "idk", "I don't know", "i'm dumb", "no idea", "I'm stuck"])
def test_unsure_learner_gets_warm_opener_not_praise(text):
    from app import checker

    c = fallback.classify(text, checker.check(text))
    assert c.intent == "hint_request"
    opener = fallback.reply("HINT_1", intent=c.intent).text
    assert "nice start" not in opener.lower() and "no worries" in opener.lower()


def test_hint1_follows_card_progression():
    nodes = fallback.reply("HINT_1").nodes
    assert "middle" in nodes[1].title.lower() and "compare" in nodes[2].title.lower()
    assert not any(guards.leaks(n.text) for n in nodes)


def test_hint2_prompt_carries_previous_hint_and_never_the_trace():
    p = prompts.respond_prompt("HINT_2", text="t", right="r", quote="", misconception="missing_updates",
                               guidance="g", previous_hint="PREVIOUS HINT TEXT", previous_attempt="PREV")
    assert "PREVIOUS HINT TEXT" in p and "do NOT repeat" in p
    assert "4, 6, 5" not in p and "index 5" not in p


def test_next_steps_use_only_concept_card_cases():
    card_arrays = ("[2, 5, 9, 14, 18, 21, 27]", "[1, 4, 7, 10, 13]")
    for step in [*NEXT_STEPS.values(), EXTENSION]:
        assert any(a in step for a in card_arrays), step

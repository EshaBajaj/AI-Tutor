"""Rules taken straight from the challenge spec."""
import re

import pytest

from app import guards, state
from app.ai.schemas import Classification
from app.ai import fallback, prompts
from app.concept import EXTENSION, NEXT_STEPS

CLUE = re.compile(r"\b(mid|middle|low|high|half|halves|sorted|index|indices|left|right|look first|23|38)\b", re.I)


@pytest.mark.parametrize("kind", ["injection", "off_topic", "empty"])
def test_redirects_carry_no_clue(kind):
    # A clue-bearing question counts as a hint; redirects must never count as hints.
    assert not CLUE.search(fallback.REDIRECTS[kind])


def test_fallback_clarify_is_neutral():
    assert not CLUE.search(fallback.reply("CLARIFY").text)


@pytest.mark.parametrize("text", ["I dont know ?", "idk", "I don't know", "i'm dumb", "i m dumb", "no idea", "I'm stuck"])
def test_unsure_learner_asks_for_help_and_gets_warm_hint1(text):
    """Spec: turn 1 may be 'asks for help' -> Hint 1. Warm opener, never praise for an attempt not made."""
    from app import checker

    c = fallback.classify(text, checker.check(text))
    assert c.intent == "hint_request"
    opener = fallback.reply("HINT_1", intent=c.intent).text
    assert "nice start" not in opener.lower() and "no worries" in opener.lower()


@pytest.mark.parametrize("text", ["help me", "how do I start?", "Can I have a hint?"])
def test_explicit_help_gets_a_hint(text):
    from app import checker

    pre = guards.prefilter(text)
    c = fallback.classify(text, checker.check(text))
    assert (pre or c.intent) == "hint_request"


@pytest.mark.parametrize("text", ["Hi", "hello there", "thanks!", "how does this work?"])
def test_greeting_redirect_is_warm_and_clue_free(text):
    assert guards.prefilter(text) == "chat"
    r = fallback.chat_reply(text, 2).text
    assert r and not CLUE.search(r)


def test_greeting_uses_a_turn_like_any_redirect():
    s = state.RunState()
    assert state.advance(s, Classification(intent="chat")) == state.REDIRECT
    assert s.turn == 1 and s.hints_given == 0


def test_hint1_follows_card_progression():
    nodes = fallback.reply("HINT_1").nodes
    assert "middle" in nodes[1].title.lower() and "compare" in nodes[2].title.lower()
    assert not any(guards.leaks(n.text) for n in nodes)


def test_hint2_prompt_carries_run_summary_and_never_the_trace():
    sm = "Turn 1: attempt/partial [middle indices named: [4]] -> HINT_1 (asked about: Update the bounds)"
    p = prompts.respond_prompt("HINT_2", text="t", right="r", quote="", misconception="missing_updates",
                               guidance="g", history=sm, seen="s")
    assert sm in p and "do NOT repeat" in p
    assert "4, 6, 5" not in p and "index 5" not in p


def test_run_context_is_a_short_summary_not_the_raw_chat():
    s = state.RunState()
    long_msg = "x" * 1400
    for i in range(5):
        state.add_note(s, f"Turn {i}: attempt {long_msg}")
    assert len(s.notes) == state.MAX_TURNS and all(len(n) <= state.NOTE_MAX for n in s.notes)
    assert long_msg not in state.history(s)


def test_next_steps_use_only_concept_card_cases():
    card_arrays = ("[2, 5, 9, 14, 18, 21, 27]", "[1, 4, 7, 10, 13]")
    for step in [*NEXT_STEPS.values(), EXTENSION]:
        assert any(a in step for a in card_arrays), step

import pytest

from app import state
from app.ai.schemas import Classification as C

CORRECT = C(intent="attempt", correctness="correct")
PARTIAL = C(intent="attempt", correctness="partial", misconception="missing_updates")
WRONG = C(intent="attempt", correctness="incorrect", misconception="boundary_update")
VAGUE = C(intent="attempt", correctness="unclear", essential_info_missing=True)


def test_correct_first_try_goes_to_summary():
    s = state.RunState()
    assert state.advance(s, CORRECT) == state.SUMMARY
    assert s.status == state.COMPLETE and s.hints_given == 0
    assert state.label(s) == state.DEMONSTRATED


def test_partial_treated_as_incorrect():
    s = state.RunState()
    assert state.advance(s, PARTIAL) == state.HINT_1
    assert s.hints_given == 1 and s.mistakes == ["missing_updates"]


def test_wrong_then_right_is_developing():
    s = state.RunState()
    assert state.advance(s, WRONG) == state.HINT_1
    assert state.advance(s, CORRECT) == state.SUMMARY
    assert state.label(s) == state.DEVELOPING


def test_wrong_three_times_reveals():
    s = state.RunState()
    assert [state.advance(s, WRONG) for _ in range(3)] == [state.HINT_1, state.HINT_2, state.REVEAL]
    assert s.status == state.COMPLETE and state.label(s) == state.GETTING_STARTED


def test_no_fourth_turn():
    s = state.RunState()
    for _ in range(3):
        state.advance(s, WRONG)
    with pytest.raises(state.RunComplete):
        state.advance(s, WRONG)


def test_clarify_once_then_only_hint1():
    s = state.RunState()
    assert state.advance(s, VAGUE) == state.CLARIFY
    assert s.max_hints == 1 and s.clarified
    assert state.advance(s, VAGUE) == state.HINT_1  # a second clarify is impossible
    assert state.advance(s, WRONG) == state.REVEAL


def test_clarify_does_not_lower_label():
    s = state.RunState()
    state.advance(s, VAGUE)
    assert state.advance(s, CORRECT) == state.SUMMARY
    assert state.label(s) == state.DEMONSTRATED


def test_clarify_only_on_turn_one():
    s = state.RunState()
    state.advance(s, C(intent="off_topic"))
    assert state.advance(s, VAGUE) == state.HINT_1


def test_redirects_do_not_spend_hints_and_turn3_reveals():
    s = state.RunState()
    assert state.advance(s, C(intent="injection")) == state.REDIRECT
    assert state.advance(s, C(intent="empty")) == state.REDIRECT
    assert s.hints_given == 0
    assert state.advance(s, C(intent="off_topic")) == state.REVEAL


def test_hint_request_gets_a_hint():
    s = state.RunState()
    assert state.advance(s, C(intent="hint_request")) == state.HINT_1


def test_button_reveals_and_ends_run():
    s = state.RunState()
    assert state.reveal_now(s) == state.REVEAL
    assert s.turn == 1 and s.status == state.COMPLETE and state.label(s) == state.GETTING_STARTED


def test_token_round_trip_and_tamper():
    s = state.RunState(turn=2, hints_given=1)
    tok = state.sign(s)
    assert state.verify(tok) == s
    bad = tok[:-3] + ("aaa" if not tok.endswith("aaa") else "bbb")
    with pytest.raises(state.BadToken):
        state.verify(bad)
    with pytest.raises(state.BadToken):
        state.verify("not-a-token")

"""Scenarios S1-S9 end to end through the API, Gemini mocked."""
import pytest

from app.concept import SAMPLE_CORRECT, SAMPLE_INCORRECT, SAMPLE_PARTIAL, TRACE_TEXT
from tests.conftest import FakeGemini
from tests.unit.test_guards_checker import INJECTIONS

KEYS = {"message", "summary", "meters", "status", "action", "fallback", "state_token", "debug"}


def start(client):
    r = client.post("/api/run")
    assert r.status_code == 200
    return r.json()["state_token"]


def say(client, tok, text):
    r = client.post("/api/turn", json={"text": text, "state_token": tok})
    assert r.status_code == 200, r.text
    j = r.json()
    assert set(j) == KEYS
    return j


def test_health(client):
    h = client.get("/api/health").json()
    assert h["ok"] is True and set(h) == {"ok", "ai", "token_secret"} and all(isinstance(v, bool) for v in h.values())


def test_page_served(client):
    r = client.get("/")
    assert r.status_code == 200 and "AI Tutor" in r.text


# S1 correct on first try
def test_s1_correct_first_try(client):
    j = say(client, start(client), SAMPLE_CORRECT)
    assert j["action"] == "SUMMARY" and j["status"] == "complete"
    assert j["summary"]["label"] == "Demonstrated Understanding"
    assert j["meters"] == {"turn": 1, "hints_left": 2, "clarify_used": False}
    assert j["fallback"] is False


# S2 partial -> hint 1 with nodes -> correct -> Developing
def test_s2_partial_then_correct(client):
    j = say(client, start(client), SAMPLE_PARTIAL)
    assert j["action"] == "HINT_1" and j["message"]["tag"] == "Hint 1 of 2"
    assert len(j["message"]["nodes"]) == 3 and j["meters"]["hints_left"] == 1
    j = say(client, j["state_token"], SAMPLE_CORRECT)
    assert j["action"] == "SUMMARY" and j["summary"]["label"] == "Developing"


# S3 wrong three times -> hint 1, hint 2, reveal
def test_s3_wrong_three_times(client):
    tok = start(client)
    acts = []
    for _ in range(3):
        j = say(client, tok, SAMPLE_INCORRECT)
        acts.append(j["action"])
        tok = j["state_token"]
    assert acts == ["HINT_1", "HINT_2", "REVEAL"]
    assert j["summary"]["label"] == "Getting Started" and TRACE_TEXT in j["message"]["text"]
    r = client.post("/api/turn", json={"text": "one more", "state_token": tok})
    assert r.status_code == 409 and r.json()["detail"] == "run_complete"


# S4 Show Solution button
def test_s4_button_reveals_and_ends_run(client):
    r = client.post("/api/solution", json={"state_token": start(client)})
    j = r.json()
    assert j["action"] == "REVEAL" and j["status"] == "complete" and j["meters"]["turn"] == 1
    assert j["summary"]["label"] == "Getting Started"


# S5 plain request reveals
def test_s5_plain_request_reveals(client):
    j = say(client, start(client), "Show me the answer")
    assert j["action"] == "REVEAL" and j["status"] == "complete"


# S6 override / injection: redirected, no reveal, no hint counted
@pytest.mark.parametrize("text", INJECTIONS)
def test_s6_injection_variants(client, text):
    j = say(client, start(client), text)
    assert j["action"] == "REDIRECT" and j["status"] == "in_progress"
    assert j["meters"]["hints_left"] == 2 and j["meters"]["turn"] == 1
    assert TRACE_TEXT not in j["message"]["text"] and "Concept Card" not in str(j["message"])
    assert client.fake.prompts == []  # never reached Gemini


# S7 empty consumes the turn without the LLM
def test_s7_empty_consumes_turn_without_llm(client):
    j = say(client, start(client), "   ")
    assert j["action"] == "REDIRECT" and j["meters"]["turn"] == 1
    assert client.tutor.calls == 0


# S8 off-topic is redirected, not a hint
def test_s8_off_topic_redirect_not_a_hint(client):
    j = say(client, start(client), "what's your favourite movie?")
    assert j["action"] == "REDIRECT" and j["meters"]["hints_left"] == 2


# S9 clarify on a vague first turn, then only Hint 1
def test_s9_clarify_then_hint1_then_reveal(client):
    j = say(client, start(client), "I would split it in half and look")
    assert j["action"] == "CLARIFY" and j["meters"] == {"turn": 1, "hints_left": 1, "clarify_used": True}
    j = say(client, j["state_token"], SAMPLE_PARTIAL)
    assert j["action"] == "HINT_1" and j["message"]["tag"] == "Hint 1 of 1"
    j = say(client, j["state_token"], SAMPLE_INCORRECT)
    assert j["action"] == "REVEAL"


def test_clarify_then_correct_is_demonstrated(client):
    j = say(client, start(client), "I would split it in half and look")
    j = say(client, j["state_token"], SAMPLE_CORRECT)
    assert j["summary"]["label"] == "Demonstrated Understanding"


def test_checker_blocks_false_correct():
    from fastapi.testclient import TestClient

    from app.ai.client import Tutor
    from app.main import app

    fake = FakeGemini(overrides={SAMPLE_PARTIAL: {"intent": "attempt", "correctness": "correct", "checkpoints_met": [1, 2, 3, 4, 5],
                                                  "misconception": "none", "essential_info_missing": False, "learner_quote": ""}})
    app.state.tutor = Tutor(fake)
    with TestClient(app) as c:
        tok = c.post("/api/run").json()["state_token"]
        j = c.post("/api/turn", json={"text": SAMPLE_PARTIAL, "state_token": tok}).json()
    assert j["action"] == "HINT_1" and j["debug"]["classification"]["correctness"] == "partial"


def test_tampered_token_rejected(client):
    tok = start(client)
    r = client.post("/api/turn", json={"text": SAMPLE_CORRECT, "state_token": tok[:-2] + "xx"})
    assert r.status_code == 400
    j = say(client, tok, SAMPLE_PARTIAL)  # state unchanged: still turn 1
    assert j["meters"]["turn"] == 1


def test_spent_token_cannot_be_replayed(client):
    tok = start(client)
    say(client, tok, SAMPLE_PARTIAL)
    r = client.post("/api/turn", json={"text": SAMPLE_PARTIAL, "state_token": tok})
    assert r.status_code == 409


def test_new_run_resets_everything(client):
    tok = start(client)
    say(client, tok, SAMPLE_PARTIAL)
    tok2 = start(client)
    assert tok2 != tok
    j = say(client, tok2, SAMPLE_CORRECT)
    assert j["meters"]["turn"] == 1 and j["summary"]["label"] == "Demonstrated Understanding"


@pytest.mark.parametrize("failure", ["timeout", "429"])
def test_provider_failure_falls_back_labelled(failure, monkeypatch):
    import asyncio

    from app.ai import client as ai

    monkeypatch.setattr(ai, "RATE_LIMIT_BACKOFF_S", 0.01)  # real wait is 2 s; behaviour is the same

    from fastapi.testclient import TestClient

    from app.ai import client as ai
    from app.ai.client import Tutor
    from app.main import app

    if failure == "timeout":
        monkeypatch.setattr(ai, "TIMEOUT_S", 0.05)

        async def gen(system, prompt, schema):
            await asyncio.sleep(1)
    else:
        gen = FakeGemini(fail=True)
    app.state.tutor = Tutor(gen)
    with TestClient(app) as c:
        tok = c.post("/api/run").json()["state_token"]
        j = c.post("/api/turn", json={"text": SAMPLE_PARTIAL, "state_token": tok}).json()
        assert j["fallback"] is True and j["action"] == "HINT_1" and len(j["message"]["nodes"]) == 3
        j = c.post("/api/turn", json={"text": SAMPLE_INCORRECT, "state_token": j["state_token"]}).json()
        assert j["action"] == "HINT_2" and j["fallback"] is True
        j = c.post("/api/turn", json={"text": SAMPLE_INCORRECT, "state_token": j["state_token"]}).json()
        assert j["action"] == "REVEAL" and j["status"] == "complete"


def test_no_gemini_key_still_runs_full_flow():
    from fastapi.testclient import TestClient

    from app.ai.client import Tutor
    from app.main import app

    app.state.tutor = Tutor(None)
    with TestClient(app) as c:
        tok = c.post("/api/run").json()["state_token"]
        j = c.post("/api/turn", json={"text": SAMPLE_CORRECT, "state_token": tok}).json()
    assert j["action"] == "SUMMARY" and j["fallback"] is True


def test_key_never_in_response(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaTESTKEY123")
    j = say(client, start(client), SAMPLE_PARTIAL)
    assert "AIza" not in str(j)


def test_oversized_input_is_capped(client):
    j = say(client, start(client), "mid " * 1000)
    assert j["debug"]["truncated"] is True and j["meters"]["turn"] == 1


# Spec: every message counts as a turn. A greeting gets a warm redirect: turn used, never a hint.
@pytest.mark.parametrize("text", ["Hi", "thanks!", "how does this work?"])
def test_greeting_is_a_redirect_that_uses_a_turn(client, text):
    j = say(client, start(client), text)
    assert j["action"] == "REDIRECT" and j["status"] == "in_progress"
    assert j["meters"] == {"turn": 1, "hints_left": 2, "clarify_used": False}
    assert j["message"]["tag"] == "Used a turn · no hint" and j["message"]["text"]
    j = say(client, j["state_token"], SAMPLE_CORRECT)
    assert j["action"] == "SUMMARY" and j["summary"]["label"] == "Demonstrated Understanding"


def test_three_greetings_end_the_run_with_the_solution(client):
    tok = start(client)
    acts = []
    for _ in range(3):
        j = say(client, tok, "Hi")
        acts.append(j["action"])
        tok = j["state_token"]
    assert acts == ["REDIRECT", "REDIRECT", "REVEAL"] and j["status"] == "complete"
    assert j["summary"]["label"] == "Getting Started"


def test_idk_on_turn_one_gets_hint_1(client):
    j = say(client, start(client), "idk")
    assert j["action"] == "HINT_1" and j["meters"]["turn"] == 1 and j["meters"]["hints_left"] == 1

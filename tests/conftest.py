import json
import os
import re

os.environ.setdefault("MIDPOINT_SKIP_DOTENV", "1")
os.environ.setdefault("TOKEN_SECRET", "test-secret")

import pytest
from fastapi.testclient import TestClient

from app import checker
from app.ai import fallback
from app.ai.client import Tutor
from app.ai.schemas import GeminiClassification


def learner_text(prompt: str) -> str:
    m = re.search(r"<learner_input>\n(.*)\n</learner_input>", prompt, re.DOTALL)
    return m.group(1) if m else ""


class FakeGemini:
    """Stands in for Gemini. Classifies with the checker; replies with clean text."""

    def __init__(self, overrides=None, fail=False, reply_text=None):
        self.overrides = overrides or {}
        self.fail = fail
        self.reply_text = reply_text
        self.prompts = []

    async def __call__(self, system, prompt, schema):
        self.prompts.append(prompt)
        if self.fail:
            raise RuntimeError("429 RESOURCE_EXHAUSTED")
        text = learner_text(prompt)
        if schema is GeminiClassification:
            if text in self.overrides:
                return json.dumps({"language": "English", "english_text": text, **self.overrides[text]})
            c = fallback.classify(text, checker.check(text))
            d = c.model_dump() | {"language": "English", "english_text": text}
            if d["intent"] == "empty":
                d["intent"] = "off_topic"
            return json.dumps(d)
        nodes = [{"title": t, "text": "What do you notice here?"} for t in ("Start", "Middle", "After")] if "Hint 1" in prompt else []
        return json.dumps({"text": self.reply_text or "Ooh, nice start! You named the middle step clearly.",
                           "nodes": nodes, "why": "", "next_step": ""})


@pytest.fixture
def fake():
    return FakeGemini()


@pytest.fixture
def client(fake):
    from app.main import app, limiter

    limiter.enabled = False
    app.state.tutor = Tutor(fake)
    with TestClient(app) as c:
        c.fake = fake
        c.tutor = app.state.tutor
        yield c

"""Gemini client: 8 s timeout, one retry, JSON parsed into Pydantic, leak guard on replies."""
from __future__ import annotations

import asyncio
import os
import re
from collections.abc import Awaitable, Callable

from pydantic import BaseModel, ValidationError

from app import guards
from app.ai import fallback, prompts
from app.ai.schemas import Classification, GeminiClassification, GeminiReply, Reply, to_classification

TIMEOUT_S = 8.0
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")

# generate(system, prompt, schema) -> raw text. Swapped for a fake in tests.
Generate = Callable[[str, str, type[BaseModel] | None], Awaitable[str]]


RATE_LIMIT_BACKOFF_S = 2.0


class AIUnavailable(Exception):
    pass


def _rate_limited(exc: Exception | None) -> bool:
    msg = str(exc or "")
    return "429" in msg or "RESOURCE_EXHAUSTED" in msg


def gemini_config(model: str, schema: type[BaseModel] | None, system: str):
    from google.genai import types

    cfg: dict = {"system_instruction": system}
    if schema is not None:
        cfg["response_mime_type"] = "application/json"
        cfg["response_schema"] = schema
    if model.startswith("gemini-3"):
        # ADR 8: keep default temperature on Gemini 3, low thinking level.
        cfg["thinking_config"] = types.ThinkingConfig(thinking_level="low")
    else:
        cfg["temperature"] = 0.0 if schema is GeminiClassification else 0.6
        if "flash" in model:
            cfg["thinking_config"] = types.ThinkingConfig(thinking_budget=0)
    return types.GenerateContentConfig(**cfg)


def make_gemini_generate(api_key: str, model: str = GEMINI_MODEL) -> Generate:
    from google import genai

    client = genai.Client(api_key=api_key)

    async def generate(system: str, prompt: str, schema: type[BaseModel] | None) -> str:
        resp = await client.aio.models.generate_content(
            model=model, contents=prompt, config=gemini_config(model, schema, system)
        )
        return resp.text or ""

    generate.client = client  # type: ignore[attr-defined]
    return generate


def _strip_fences(raw: str) -> str:
    raw = raw.strip()
    m = re.match(r"^```(?:json)?\s*(.*?)\s*```$", raw, re.DOTALL)
    return m.group(1) if m else raw


class Tutor:
    """Two AI calls per turn: classify, then respond. Code decides everything in between."""

    def __init__(self, generate: Generate | None):
        self.generate = generate
        self.calls = 0

    @property
    def online(self) -> bool:
        return self.generate is not None

    async def _json(self, prompt: str, schema: type[BaseModel]) -> BaseModel:
        if self.generate is None:
            raise AIUnavailable("no key")
        last: Exception | None = None
        for attempt in range(2):  # first try + one retry
            if attempt and _rate_limited(last):
                await asyncio.sleep(RATE_LIMIT_BACKOFF_S)  # free-tier per-minute quota: an instant retry fails again
            self.calls += 1
            try:
                raw = await asyncio.wait_for(self.generate(prompts.SYSTEM, prompt, schema), TIMEOUT_S)
                return schema.model_validate_json(_strip_fences(raw))
            except (TimeoutError, ValidationError, ValueError) as exc:
                last = exc
            except Exception as exc:  # provider errors: 429, 5xx, network
                last = exc
        raise AIUnavailable(str(last))

    async def classify(self, text: str) -> Classification:
        g = await self._json(prompts.classify_prompt(text), GeminiClassification)
        return to_classification(g)  # type: ignore[arg-type]

    async def respond(self, action: str, ctx: dict) -> tuple[Reply, bool, str]:
        """Returns (reply, fallback_used, leak_status)."""
        try:
            g = await self._json(prompts.respond_prompt(action, **dict(ctx)), GeminiReply)
        except AIUnavailable:
            return _fallback(action, ctx), True, "clean"
        reply = Reply(**g.model_dump())
        if action in ("REVEAL", "SUMMARY"):  # run is over: nothing left to leak
            return reply, False, "skipped"
        if not _leaky(reply, action):
            return reply, False, "clean"
        # Regenerate once with a sharper warning, then fall back to the template.
        try:
            strict = dict(ctx)
            strict["right"] = str(ctx.get("right", "")) + " (Your previous draft gave the answer away. Ask, don't tell.)"
            g = await self._json(prompts.respond_prompt(action, **strict), GeminiReply)
            reply = Reply(**g.model_dump())
            if not _leaky(reply, action):
                return reply, False, "regenerated"
        except AIUnavailable:
            pass
        return _fallback(action, ctx), False, "template"


def _fallback(action: str, ctx: dict) -> Reply:
    if action == "CHAT":
        return fallback.chat_reply(ctx.get("text", ""), int(ctx.get("turns_left", 0)))
    return fallback.reply(action, ctx.get("misconception"), ctx.get("intent", "attempt"), ctx.get("right", ""))


# Chat and clarifying replies must carry no clue at all, or they would count as a hint.
_CLUE = re.compile(r"\b(low|high|mid|middle|halv\w*|halves|half|sorted|compar\w*|left|right|index|indices|"
                   r"pointer|boundar\w*|range|3|8|12|17|23|31|38|42|56)\b", re.IGNORECASE)
_CLUE_OK = re.compile(r"\b31\b")  # naming the target is fine: it is on screen
# The same method words in Hindi and Hinglish (replies follow the learner's language).
_CLUE_INDIC = re.compile(r"मिड|मध्य|बीच|आधा|आधे|आधी|हाई|इंडेक्स|सॉर्ट|क्रमबद्ध|तुलना|बाएं|बाईं|दाएं|दाईं|"
                         r"\b(?:beech|aadha|aadhe|aadhi|adha|adhe|tulna|baayein|daayein|sort(?:ed)?)\b", re.IGNORECASE)


def _leaky(r: Reply, action: str = "") -> bool:
    blob = " ".join([r.text, *(n.title + " " + n.text for n in r.nodes)])
    if guards.leaks(blob):
        return True
    if action in ("CHAT", "CLARIFY"):
        if _CLUE_INDIC.search(blob):
            return True
        return any(not _CLUE_OK.fullmatch(m.group(0)) for m in _CLUE.finditer(blob))
    return False


def build_tutor() -> Tutor:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    return Tutor(make_gemini_generate(key) if key else None)

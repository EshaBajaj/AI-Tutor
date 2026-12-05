"""Run state machine. Code, not the model, decides every limit."""
from __future__ import annotations

import hashlib
import os
import re
import secrets
import uuid
from collections import OrderedDict
from dataclasses import asdict, dataclass, field

from itsdangerous import BadSignature, URLSafeSerializer

from app.ai.schemas import Classification

MAX_TURNS = 3
MAX_HINTS = 2

IN_PROGRESS, COMPLETE = "in_progress", "complete"
SUMMARY, CLARIFY, HINT_1, HINT_2, REDIRECT, REVEAL = (
    "SUMMARY", "CLARIFY", "HINT_1", "HINT_2", "REDIRECT", "REVEAL",
)
DEMONSTRATED, DEVELOPING, GETTING_STARTED = "Demonstrated Understanding", "Developing", "Getting Started"


class RunComplete(Exception):
    pass


class BadToken(Exception):
    pass


@dataclass
class RunState:
    run_id: str = field(default_factory=lambda: uuid.uuid4().hex)
    turn: int = 0
    hints_given: int = 0
    max_hints: int = MAX_HINTS
    clarified: bool = False
    status: str = IN_PROGRESS
    solution_shown: bool = False
    mistakes: list[str] = field(default_factory=list)
    # Conversation context, kept as a short code-built summary (one line per turn), never the raw chat.
    notes: list[str] = field(default_factory=list)
    # The language the learner last wrote in (from classify). Used when a reply has no message to mirror.
    lang: str = ""

    @property
    def hints_left(self) -> int:
        return max(0, self.max_hints - self.hints_given)

    def meters(self) -> dict:
        return {"turn": self.turn, "hints_left": self.hints_left, "clarify_used": self.clarified}


def advance(s: RunState, c: Classification) -> str:
    """Consume one learner turn and return the action. Mutates s."""
    if s.status == COMPLETE or s.turn >= MAX_TURNS:
        raise RunComplete()
    s.turn += 1
    if c.misconception not in ("none", "other"):
        s.mistakes.append(c.misconception)

    if c.intent == "solution_request":
        action = REVEAL
    elif c.intent in ("injection", "off_topic", "empty", "chat"):  # every message uses a turn
        action = REVEAL if s.turn >= MAX_TURNS else REDIRECT
    elif c.intent == "attempt" and c.correctness == "correct":
        action = SUMMARY
    elif (c.intent == "attempt" and c.correctness == "unclear" and s.turn == 1
          and not s.clarified):
        action = CLARIFY
        s.clarified = True
        s.max_hints = 1  # after a clarifying question only Hint 1 is allowed
    elif s.turn >= MAX_TURNS or s.hints_given >= s.max_hints:
        action = REVEAL  # auto reveal after an unsuccessful turn 3
    else:
        s.hints_given += 1
        action = HINT_1 if s.hints_given == 1 else HINT_2

    if action in (SUMMARY, REVEAL):
        s.status = COMPLETE
    if action == REVEAL:
        s.solution_shown = True
    return action


def reveal_now(s: RunState) -> str:
    """Show Solution button: counts as the turn and ends the run."""
    return advance(s, Classification(intent="solution_request"))


def label(s: RunState) -> str:
    """Clarification never lowers the label; only hints and reveal do."""
    if s.solution_shown:
        return GETTING_STARTED
    if s.hints_given == 0:
        return DEMONSTRATED
    return DEVELOPING


NOTE_MAX = 180


LANG_MAX = 60


# Languages the tutor can reply in (English plus Sarvam's Indian languages).
LANGUAGES = (
    "Hinglish", "English", "Hindi", "Bengali", "Tamil", "Telugu", "Marathi", "Gujarati", "Kannada", "Malayalam",
    "Punjabi", "Odia", "Urdu", "Assamese", "Nepali", "Konkani", "Sanskrit", "Maithili", "Kashmiri", "Sindhi",
    "Dogri", "Manipuri", "Bodo", "Santali",
)
_SCRIPTS = {
    "Hindi": "Devanagari", "Marathi": "Devanagari", "Nepali": "Devanagari", "Konkani": "Devanagari",
    "Sanskrit": "Devanagari", "Maithili": "Devanagari", "Dogri": "Devanagari", "Bodo": "Devanagari",
    "Bengali": "Bengali", "Assamese": "Bengali", "Tamil": "Tamil", "Telugu": "Telugu", "Kannada": "Kannada",
    "Malayalam": "Malayalam", "Gujarati": "Gujarati", "Punjabi": "Gurmukhi", "Odia": "Odia", "Urdu": "Urdu",
}
_ROMAN = re.compile(r"\b(roman|latin|transliterat\w*)\b", re.IGNORECASE)


def clean_language(language: str) -> str:
    """The language name comes from the model and goes into a reply prompt outside the learner tags,
    so it is mapped onto a fixed list and never passed through as free text. Unknown -> "" (mirror)."""
    raw = language or ""
    named = [name for name in LANGUAGES if re.search(rf"\b{name}\b", raw, re.IGNORECASE)]
    # "Tamil mixed with English": the Indian language wins, since English words are usual in any of them.
    found = next((name for name in named if name != "English"), named[0] if named else "")
    if found == "Hinglish" or (found == "Hindi" and _ROMAN.search(raw)):
        return "Hinglish (Hindi in Roman script)"
    if not found or found == "English":
        return found
    if _ROMAN.search(raw):
        return f"{found} (Roman script)"
    return f"{found} ({_SCRIPTS.get(found, 'its own')} script)"


def set_language(s: RunState, language: str) -> None:
    name = clean_language(language)
    if name:
        s.lang = name


def add_note(s: RunState, line: str) -> None:
    """Append one summary line for this turn (bounded, so the signed token stays small)."""
    s.notes = [*s.notes, line[:NOTE_MAX]][-MAX_TURNS:]


def history(s: RunState) -> str:
    return "\n".join(s.notes) if s.notes else "(this is their first message)"


def gap(s: RunState) -> str | None:
    return s.mistakes[-1] if s.mistakes else None


# ---------- signed token ----------
def _token_secret() -> str:
    """Must be identical on every serverless instance, or a run's token breaks mid-run.
    Prefer TOKEN_SECRET; otherwise derive a stable secret from the server-side Gemini key."""
    if os.environ.get("TOKEN_SECRET", "").strip():
        return os.environ["TOKEN_SECRET"].strip()
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if key:
        return hashlib.sha256(f"midpoint-run-token|{key}".encode()).hexdigest()
    return secrets.token_hex(32)


_SECRET = _token_secret()
_serializer = URLSafeSerializer(_SECRET, salt="midpoint-run")

# Best-effort replay protection: a token can be spent once (cleared on restart).
_spent: OrderedDict[str, None] = OrderedDict()
_SPENT_MAX = 20000


def sign(s: RunState) -> str:
    return _serializer.dumps(asdict(s))


def verify(token: str) -> RunState:
    try:
        data = _serializer.loads(token)
        return RunState(**data)
    except (BadSignature, TypeError, ValueError) as exc:
        raise BadToken() from exc


def is_spent(token: str) -> bool:
    return token in _spent


def mark_spent(token: str) -> None:
    _spent[token] = None
    while len(_spent) > _SPENT_MAX:
        _spent.popitem(last=False)

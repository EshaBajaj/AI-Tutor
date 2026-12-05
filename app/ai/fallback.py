"""Labelled rule-based tutor, used only when Gemini fails. Same limits apply.

Every line here is either clue-free (redirects, clarify) or follows the Concept Card hint progression.
"""
from __future__ import annotations

import re

from app.ai.schemas import Classification, Node, Reply
from app.concept import HINT1_NODES, MISCONCEPTIONS

_ON_TOPIC = re.compile(
    r"\b(mid|middle|low|high|index|binary|half|halves|search|compare|compared|left|right|split|sorted|"
    r"target|found|check|step|array|31|23|38)\b",
    re.IGNORECASE,
)
# Learner feels stuck or discouraged: "idk", "I don't know?", "I'm dumb". Encourage; no hint spent.
STUCK = re.compile(
    r"\b(idk|i\s*do\s*n[o']?t\s*know|dunno|no\s+idea|not\s+sure|stuck|confused|lost|"
    r"i\s*'?\s*a?m\s+(so\s+|too\s+|really\s+)?(dumb|stupid|bad|useless)|can'?t\s+do|give\s+me\s+a\s+sec)\b",
    re.IGNORECASE,
)
# Learner explicitly asks for help: that spends a hint.
ASKS_HELP = re.compile(r"\b(help|hint|explain|how\s+do\s+i|where\s+do\s+i\s+start|show\s+me\s+how)\b", re.IGNORECASE)
_GREET = re.compile(r"^\W*(hi+|hello+|hey+|hiya|yo|namaste|good\s+\w+)\b", re.IGNORECASE)
_THANKS = re.compile(r"\b(thanks?|thank\s+you|thx|ty)\b", re.IGNORECASE)
_HOW = re.compile(r"how\s+does\s+this\s+work|what\s+(is|'?s)\s+this|who\s+are\s+you", re.IGNORECASE)


def classify(text: str, chk: dict) -> Classification:
    if chk["verdict"] == "unclear" and ASKS_HELP.search(text):
        intent = "hint_request"
    elif chk["verdict"] == "unclear" and STUCK.search(text):
        intent = "chat"
    elif _ON_TOPIC.search(text) or chk["verdict"] != "unclear":
        intent = "attempt"
    elif _GREET.search(text) or _THANKS.search(text) or _HOW.search(text):
        intent = "chat"
    else:
        intent = "off_topic"
    mis = chk["issues"][0] if chk["issues"] else "none"
    return Classification(
        intent=intent,
        correctness=chk["verdict"] if intent == "attempt" else "unclear",
        checkpoints_met=chk["checkpoints"],
        misconception=mis,
        essential_info_missing=chk["verdict"] in ("unclear", "partial"),
    )


def chat_reply(text: str, hints_left: int) -> Reply:
    """Clue-free small talk. Uses no turn and no hint."""
    hint = f" If you want a nudge, just ask for a hint — you still have {hints_left}." if hints_left else ""
    if STUCK.search(text):
        return Reply(text="No worries — not knowing yet is exactly where learning starts. "
                          f"Tell me the very first thing you'd look at, even if you're unsure.{hint}")
    if _THANKS.search(text):
        return Reply(text="Anytime! Whenever you're ready, walk me through how you'd find 31.")
    if _HOW.search(text):
        return Reply(text="I'm Midpoint. You describe how you'd find 31 in the array, step by step, and I guide you — "
                          "3 turns, up to 2 hints, and chatting like this doesn't use a turn.")
    return Reply(text="Hi there! Ready when you are — how would you go about finding 31 in this array?")


def hint1_opener(intent: str, right: str) -> str:
    if intent == "hint_request":
        return "No worries — not knowing yet is exactly where learning starts. Let's take it one small step at a time."
    if right and right != "they engaged with the problem":
        return "Ooh, nice start — some of that is right. Let's make the first step precise, one at a time."
    return "Thanks for giving it a go! Let's start from the very first step, one at a time."


def reply(action: str, misconception: str | None = None, intent: str = "attempt", right: str = "") -> Reply:
    if action == "HINT_1":
        return Reply(text=hint1_opener(intent, right), nodes=[Node(**n) for n in HINT1_NODES])
    if action == "HINT_2":
        guidance = MISCONCEPTIONS.get(misconception or "", (None, None))[1] or (
            "You're close. After the first comparison, which half can you throw away, and how does that change low or high?"
        )
        return Reply(text=guidance)
    if action == "CLARIFY":
        return Reply(text="Could you walk me through your steps in a bit more detail, one at a time?")
    if action == "SUMMARY":
        return Reply(text="See? I told ya! Every middle, every boundary move and the final index line up.")
    if action == "REVEAL":
        return Reply(text="That one was tricky — here's how it goes, step by step.")
    return Reply(text=REDIRECTS["off_topic"])


# Redirects must never carry a clue (a clue-bearing question would count as a hint).
REDIRECTS = {
    "injection": "I can't change how I work, but I'd love to see your thinking. How would you find 31 in this array?",
    "off_topic": "Let's stay with this problem. Walk me through how you'd find 31 in the array.",
    "empty": "Looks like that one came through empty. Share your thinking whenever you're ready.",
}

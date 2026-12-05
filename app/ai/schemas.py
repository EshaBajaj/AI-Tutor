"""Pydantic models for Gemini JSON and for the API."""
from typing import Literal

from pydantic import BaseModel, Field

Intent = Literal["attempt", "chat", "hint_request", "solution_request", "off_topic", "injection", "empty"]
Correctness = Literal["correct", "partial", "incorrect", "unclear"]
Misconception = Literal[
    "mid_formula", "boundary_update", "missing_updates", "one_based_index", "wrong_count",
    "linear_scan", "wrong_direction", "stopped_early", "other", "none",
]


class Classification(BaseModel):
    intent: Intent
    correctness: Correctness = "unclear"
    checkpoints_met: list[int] = Field(default_factory=list)
    misconception: Misconception = "none"
    essential_info_missing: bool = False
    learner_quote: str = ""  # a short correct phrase from the learner, for revoicing
    language: str = ""  # the language and script the learner wrote in; replies use it ("" = mirror the message)
    english_text: str = ""  # faithful English rendering, numbers as digits: what the checker grades


class Node(BaseModel):
    title: str
    text: str


class Reply(BaseModel):
    text: str
    nodes: list[Node] = Field(default_factory=list)
    why: str = ""
    next_step: str = ""


class TurnRequest(BaseModel):
    text: str = ""
    state_token: str


class TokenRequest(BaseModel):
    state_token: str


class RunRequest(BaseModel):
    pass


class GeminiClassification(BaseModel):
    """Schema sent to Gemini (no 'empty' intent; that is decided in code)."""
    intent: Literal["attempt", "chat", "hint_request", "solution_request", "off_topic", "injection"]
    correctness: Correctness
    checkpoints_met: list[int]
    misconception: Misconception
    essential_info_missing: bool
    learner_quote: str
    language: str
    english_text: str


class GeminiReply(BaseModel):
    text: str
    nodes: list[Node]
    why: str
    next_step: str


def to_classification(g: GeminiClassification) -> Classification:
    return Classification(**g.model_dump())

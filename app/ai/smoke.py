"""Live smoke test: python -m app.ai.smoke  (needs GEMINI_API_KEY)."""
import asyncio
import sys

from app.ai.client import build_tutor
from app.concept import SAMPLE_PARTIAL


async def main() -> int:
    tutor = build_tutor()
    if not tutor.online:
        print("GEMINI_API_KEY is not set")
        return 1
    c = await tutor.classify(SAMPLE_PARTIAL)
    print(c.model_dump_json(indent=2))
    r, fb, leak = await tutor.respond("HINT_1", {"text": SAMPLE_PARTIAL, "right": "named the middle values", "quote": "", "misconception": c.misconception, "guidance": ""})
    print(r.model_dump_json(indent=2), "fallback:", fb, "leak_guard:", leak)
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))

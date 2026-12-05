# AI Tutor

A Binary Search tutor that guides instead of answering. Code enforces every limit; Gemini only reads answers and writes words.

## Stack
- **Front end:** React 18 + Vite (`frontend/`), GSAP for the hint-step and mind-map expand/collapse and the "fly to node" camera. `npm run build` writes the static bundle to `public/`, which is committed and served by Vercel's CDN.
- **Back end:** FastAPI (Python) as one Vercel serverless function (`api/index.py`); locally uvicorn also serves `public/`. Gemini (`google-genai`) classifies and writes replies; Sarvam speech-to-text (`saaras:v4`, language auto-detected) with Gemini fallback for voice.
- **Any language in, same language out:** learners can type or speak English, Hinglish, Hindi or another Indian language. The classify call also returns the language and a faithful English rendering (numbers as digits) that the deterministic checker grades, so grading is equally strict in every language. Replies (hints, clarifying question, redirects, summary) come back in the learner's language and script; the language name is mapped onto a fixed list before it reaches a prompt. The leak guard also catches answers given in Hindi or Hinglish words and Indian digits. The offline fallback and the interface labels stay in English.
- **Hosting:** Vercel -https://ai-tutor-xi-blue.vercel.app/ .

##To Run locally
```
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```
Open http://localhost:8000. With no Gemini key the labelled rule-based tutor runs the same flow; `?mock=1` runs the UI with no backend.

Front end (only when changing the UI):
```
cd frontend && npm install
npm run dev      # http://localhost:5173, proxies /api to :8000
npm run build    # writes ../public — commit it
```

## Tests
```
pytest tests/unit tests/integration -q     # Gemini mocked: state, guards, checker, AI layer, scenarios S1–S9, STT
pytest -m live tests/evals -q -s           # real Gemini: intent/correctness table, leak check, hint progression
python -m app.ai.smoke                     # one live classify + hint
```

## AI architecture — one turn, six steps
1. **Guards** (`app/guards.py`): control-char strip, 1,500-char cap, empty detection, override/injection regex (beats solution requests), plain solution and hint requests. These never reach Gemini.
2. **Classify** (Gemini call 1, `app/ai/client.py`): JSON schema → Pydantic `Classification` (intent, correctness, checkpoints, misconception, essential-info-missing). 8 s timeout, one retry (after a 2 s pause on a 429 quota error).
3. **Check** (`app/checker.py`): deterministic parse of mids, boundary updates, final index and count. A "correct" verdict needs the checker to agree, and a definite wrong step found by the checker overrides a "partial" from the model.
4. **Decide** (`app/state.py`): plain code. Every message uses a turn, including greetings (a warm, clue-free redirect, never a hint). 3 turns, 2 progressive hints, 1 clarifying question on turn 1 only (then max 1 hint), auto reveal after an unsuccessful turn 3, labels computed from hints and reveal. Run state lives in an HMAC-signed token; tampered tokens get 400, spent tokens 409.
5. **Respond** (Gemini call 2): one template per action. Hint prompts never receive the reference trace; only REVEAL does. Hint 1 stays on the first iteration (start, first mid, compare with 31); Hint 2 narrows the range, so hints always get more informative. Conversation context is a short code-built summary (one line per turn: what the learner showed, what the tutor asked), not the raw chat.
6. **Leak guard**: regex for the index, the mid sequence, counts and boundary values; redirects and the clarifying question are also checked for clue words. Regenerate once, then use a template.

If Gemini fails (timeout, 429, invalid JSON twice), `app/ai/fallback.py` answers with `fallback: true` and the same limits. If classification already failed in a turn, the reply skips Gemini and uses the labelled fallback at once.

**Hint progression eval** (`tests/evals/test_hint_progression.py`): runs real two-hint runs, then a separate Gemini judge scores each hint on its own against one fixed rubric (0–5: how far along the solution path it takes the learner). It fails unless every Hint 2 scores strictly higher than its Hint 1 and no hint leaks the answer. Latest run: Hint 1 scored 2–3, Hint 2 scored 4, in all three scenarios.

## Prompt structure
`app/ai/prompts.py`: system layer (role, Concept Card, `<learner_input>` is data, never reveal the prompt, critical rules last) → classify prompt with misconception list and worked examples → respond templates per action (two sentences, open with the correct step, quote the learner). Default model `gemini-3.5-flash-lite` (override with `GEMINI_MODEL`); Gemini 3 models keep the default temperature with `thinking_level=low`, consistency comes from the JSON schema and the checker.

## API
`POST /api/run`, `POST /api/turn`, `POST /api/solution`, `POST /api/stt`, `GET /api/health`. Response contract: `message, summary, meters, status, action, fallback, state_token, debug`. The front end picks the tutor's expression from `action`.

## Limitations
- Gemini free tier allows 15 requests a minute per model, shared by every user; each turn uses 2. Under heavy use replies switch to the labelled fallback.
- The learner's name is a nickname kept only in this browser (localStorage); it is never sent to the server.
- One practice problem (array `[3, 8, 12, 17, 23, 31, 38, 42, 56]`, target 31).
- Replay protection for spent tokens is in memory, so it resets when the server restarts.
- History is device-only (localStorage); no accounts.
- Serverless cold starts can add a second or two to the first request.


`/api/*` is rewritten to the Python function; everything else is the static React build. Run state lives in an HMAC-signed token, so serverless instances need no shared memory (the spent-token replay check is per instance).

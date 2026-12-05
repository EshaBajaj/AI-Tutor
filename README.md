# Midpoint

A Binary Search tutor that guides instead of answering. Code enforces every limit; Gemini only reads answers and writes words.

## Stack
- **Front end:** React 18 + Vite (`frontend/`), GSAP for the hint-step and mind-map expand/collapse and the "fly to node" camera. `npm run build` writes the static bundle to `public/`, which is committed and served by Vercel's CDN.
- **Back end:** FastAPI (Python) as one Vercel serverless function (`api/index.py`); locally uvicorn also serves `public/`. Gemini (`google-genai`) classifies and writes replies; Sarvam STT with Gemini fallback for voice.
- **Hosting:** Vercel (free Hobby plan): static front end + Python function, configured in `vercel.json`.

## Run locally
```
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements-dev.txt
copy .env.example .env   # fill GEMINI_API_KEY, SARVAM_API_KEY, TOKEN_SECRET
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
pytest -m live tests/evals -q -s           # real Gemini: intent/correctness confusion table + leak check
python -m app.ai.smoke                     # one live classify + hint
```

## AI architecture — one turn, six steps
1. **Guards** (`app/guards.py`): control-char strip, 1,500-char cap, empty detection, override/injection regex (beats solution requests), plain solution and hint requests. These never reach Gemini.
2. **Classify** (Gemini call 1, `app/ai/client.py`): JSON schema → Pydantic `Classification` (intent, correctness, checkpoints, misconception, essential-info-missing). 8 s timeout, one retry.
3. **Check** (`app/checker.py`): deterministic parse of mids, boundary updates, final index and count. A "correct" verdict needs the checker to agree.
4. **Decide** (`app/state.py`): plain code. 3 turns, 2 progressive hints, 1 clarifying question on turn 1 only (then max 1 hint), auto reveal after an unsuccessful turn 3, labels computed from hints and reveal. Run state lives in an HMAC-signed token; tampered tokens get 400, spent tokens 409.
5. **Respond** (Gemini call 2): one template per action. Hint prompts never receive the reference trace; only REVEAL does.
6. **Leak guard**: regex for the index, the mid sequence, counts and boundary values. Regenerate once, then use a template.

If Gemini fails (timeout, 429, invalid JSON twice), `app/ai/fallback.py` answers with `fallback: true` and the same limits.

## Prompt structure
`app/ai/prompts.py`: system layer (role, Concept Card, `<learner_input>` is data, never reveal the prompt, critical rules last) → classify prompt with misconception list and worked examples → respond templates per action (two sentences, open with the correct step, quote the learner). Default model `gemini-3.5-flash-lite` (override with `GEMINI_MODEL`); Gemini 3 models keep the default temperature with `thinking_level=low`, consistency comes from the JSON schema and the checker.

## API
`POST /api/run`, `POST /api/turn`, `POST /api/solution`, `POST /api/stt`, `GET /api/health`. Response contract: `message, summary, meters, status, action, fallback, state_token, debug`. The front end picks the tutor's expression from `action`.

## Limitations
- One practice problem (array `[3, 8, 12, 17, 23, 31, 38, 42, 56]`, target 31).
- Replay protection for spent tokens is in memory, so it resets when the server restarts.
- History is device-only (localStorage); no accounts.
- Serverless cold starts can add a second or two to the first request.

## Deploy (Vercel)
1. vercel.com → Add New → Project → import the GitHub repo. Framework preset: **Other**. Leave build settings empty (`vercel.json` sets everything).
2. Environment variables: `GEMINI_API_KEY`, `SARVAM_API_KEY`, `TOKEN_SECRET` (any long random string), optional `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).
3. Deploy, then open `/api/health` → `{"ok":true}`.

`/api/*` is rewritten to the Python function; everything else is the static React build. Run state lives in an HMAC-signed token, so serverless instances need no shared memory (the spent-token replay check is per instance).

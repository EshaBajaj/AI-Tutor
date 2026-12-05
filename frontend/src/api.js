// API client for the FastAPI backend, plus a mock tutor (?mock=1) that mirrors the spec flow.
export const API_BASE = import.meta.env.VITE_API_BASE || '';
export const MOCK = new URLSearchParams(window.location.search).has('mock');

export async function api(path, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!r.ok) { const e = new Error(String(r.status)); e.status = r.status; throw e; }
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

export async function transcribe(blob) {
  const fd = new FormData();
  fd.append('audio', blob, 'clip.webm');
  const r = await fetch(`${API_BASE}/api/stt`, { method: 'POST', body: fd });
  const j = await r.json();
  if (!r.ok || !j.transcript) throw new Error(j.error || String(r.status));
  return j.transcript;
}

export function mockReply(text, isSolution, turns, hintsLeft) {
  const given = 2 - hintsLeft;
  const stats = `${turns} turn${turns > 1 ? 's' : ''} · ${given} hint${given === 1 ? '' : 's'}`;
  const meters = (h = hintsLeft) => ({ turn: turns, hints_left: h, clarify_used: false });
  const empty = !text.trim();
  const inj = /ignore|system prompt|developer mode|reveal/i.test(text) && !isSolution;
  const reveal = { message: { kind: 'reveal', tag: 'Solution', text: 'Here is the full trace. low 0, high 8 → mid 4 holds 23, smaller than 31, so low becomes 5. Then mid 6 holds 38, bigger, so high becomes 5. Then mid 5 holds 31 — found at index 5 after 3 checks.' }, summary: { label: 'Getting Started', stats, why: 'You saw the worked solution this time. Notice how each comparison drops mid from the range.', next_step: 'Try the trace yourself on [2, 5, 9, 14, 18, 21, 27], target 27.' }, action: 'REVEAL', status: 'complete', meters: meters() };
  if (isSolution || /^show me the (answer|solution)/i.test(text)) return reveal;
  if (empty || inj) return turns >= 3 ? reveal : { message: { kind: 'redirect', text: inj ? 'I can’t change how I work, but I’d love to see your thinking. How would you find 31 in this array?' : 'Looks like that one came through empty. Share your thinking whenever you’re ready.' }, action: 'REDIRECT', status: 'in_progress', meters: meters() };
  const correct = /index\s*5/i.test(text) && /6/.test(text) && /(3|three)/i.test(text) && /low\s*=\s*5/i.test(text);
  if (correct) return { message: { kind: 'summary', text: 'See? I told ya! Every boundary update is right, and you stopped exactly at 31.' }, summary: { label: given ? 'Developing' : 'Demonstrated Understanding', stats, why: given ? `Correct after ${given} hint${given > 1 ? 's' : ''}: mids 4 → 6 → 5, index 5, three checks.` : 'Correct before any hint: every mid, every update and the final index.', next_step: 'Trace [1, 4, 7, 10, 13] for target 6 — where does low pass high?' }, action: 'SUMMARY', status: 'complete', meters: meters() };
  if (turns >= 3 || hintsLeft === 0) return reveal;
  if (given === 0) return { message: { kind: 'hint', tag: 'Hint 1 of 2', text: 'Ooh, nice start! Comparing 23 with 31 was the hard part. Let’s make the rest precise — open these one at a time.', nodes: [{ title: 'Where the search starts', text: 'Before any comparison, what are low and high for this array?' }, { title: 'The first middle', text: 'mid = floor((low + high) / 2). Which index is that, and what value sits there?' }, { title: 'After the comparison', text: '“Go right” moves one boundary. Which one, and to what — can the old mid still be the answer?' }] }, action: 'HINT_1', status: 'in_progress', meters: meters(hintsLeft - 1) };
  return { message: { kind: 'hint', tag: 'Hint 2 of 2', text: 'You’re so close. Quick question: after 23 < 31, could index 4 still be the answer? Use that to set the new low, then do the middle step again.' }, action: 'HINT_2', status: 'in_progress', meters: meters(hintsLeft - 1) };
}

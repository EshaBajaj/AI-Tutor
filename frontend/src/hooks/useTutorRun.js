import { useEffect, useRef, useState } from 'react';
import { api, mockReply, MOCK } from '../api.js';
import { THINK, THINK_SOL } from '../data.js';
import { runStore } from '../lib/storage.js';
import { sleep } from '../lib/util.js';

const MAX_HINTS = 2;
const THINK_STEP_MS = 600; // each "thinking" line shows for this long
const TYPE_CHARS = 3; // the reply types out this many characters…
const TYPE_MS = 24; // …every this many milliseconds
const KEEP_RUNS = 30;

/** Robot reaction to each tutor action. */
function react(robot, action, onReveal) {
  if (action.startsWith('HINT')) robot.setExpr('pointing', 6);
  else if (action === 'SUMMARY') { robot.setExpr('proud', 8); robot.say('See, I told ya you could!'); }
  else if (action === 'REVEAL') { robot.setExpr('reassuring', 6); robot.say('That one was tricky. You’ll nail the next one.'); setTimeout(onReveal, 700); }
  else if (action === 'REDIRECT') robot.setExpr('firm', 4);
  else robot.setExpr('curious', 4);
}

const toMessage = (res, thoughts) => ({
  role: 'tutor', kind: res.message.kind, tag: res.message.tag || '', text: res.message.text,
  nodes: res.message.nodes || [], summary: res.summary || null, thoughts, fallback: !!res.fallback, shown: '', done: false,
});

/**
 * One practice run: the signed state token, the conversation, turn and hint meters,
 * and the finished-run history kept on this device.
 */
export default function useTutorRun({ robot, coach, toast, onReveal }) {
  const [msgs, setMsgs] = useState([]);
  const [turn, setTurn] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(MAX_HINTS);
  const [status, setStatus] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(null);
  const [draft, setDraft] = useState('');
  const [runTitle, setRunTitle] = useState('');
  const [runs, setRuns] = useState(runStore.get);
  const [last, setLast] = useState(null);

  const token = useRef(null);
  const live = useRef({});
  live.current = { busy, status, turn, hintsLeft, msgs, draft };

  async function startRun() {
    if (MOCK) { token.current = 'mock'; return token.current; }
    try { const j = await api('/api/run', {}); token.current = j.state_token; } catch { toast('Can’t reach the tutor right now.'); }
    return token.current;
  }
  useEffect(() => { startRun(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- open a run once on load

  const request = (text, isSolution, tok) => (isSolution
    ? api('/api/solution', { state_token: tok })
    : api('/api/turn', { text, state_token: tok }));

  function saveFinishedRun(res, m, text, turnNow, hl) {
    const L = live.current;
    const turns = res.meters ? res.meters.turn : turnNow;
    const transcript = [...L.msgs, { role: 'user', text }, m].map((x) => ({ role: x.role, text: x.text }));
    const next = [{ when: new Date().toISOString(), label: m.summary?.label || '—', hints: MAX_HINTS - hl, turns, transcript }, ...runStore.get()].slice(0, KEEP_RUNS);
    runStore.set(next); setRuns(next); setLast(m.summary);
  }

  async function send(forced, isSolution = false) {
    const L = live.current;
    if (L.busy || L.status === 'complete') return;
    const text = (forced ?? L.draft).trim();
    if (!text && !forced) return;
    if (!forced) setDraft('');
    const tok = token.current || (await startRun());
    const turnNow = L.turn + 1;
    if (!L.msgs.length) setRunTitle(`Run ${runs.length + 1}`);
    setBusy(true); setTurn(turnNow); coach.current.idle = 0; robot.say('');
    setMsgs((m) => [...m, { role: 'user', text }]);
    robot.setExpr('thinking');

    const steps = isSolution ? THINK_SOL : THINK;
    const req = MOCK ? sleep(300).then(() => mockReply(text, isSolution, turnNow, L.hintsLeft)) : request(text, isSolution, tok);
    req.catch(() => {});
    for (let i = 0; i < steps.length; i++) { setThinking({ steps, at: i }); await sleep(THINK_STEP_MS); }

    let res;
    try { res = await req; } catch (e) {
      res = null;
      // A rejected token before any turn was used: nothing to lose, so start a fresh run and retry once.
      if (!MOCK && (e.status === 400 || e.status === 409) && L.turn === 0) {
        token.current = null;
        try { res = await request(text, isSolution, await startRun()); } catch { res = null; }
      }
    }
    setThinking(null);
    if (!res) {
      setBusy(false); setTurn(L.turn); setMsgs((m) => m.slice(0, -1)); robot.setExpr('reassuring', 4);
      toast('The tutor didn’t answer. Your turn wasn’t used — try again.');
      return;
    }

    if (res.state_token) token.current = res.state_token;
    let hl = L.hintsLeft;
    if (res.meters) { setTurn(res.meters.turn); hl = res.meters.hints_left; } else if ((res.action || '').startsWith('HINT')) hl -= 1;
    setHintsLeft(hl);
    const st = res.status || 'in_progress';
    setStatus(st);

    const m = toMessage(res, steps);
    setMsgs((ms) => [...ms, m]);
    robot.setTalking(true);
    for (let n = 0; n <= m.text.length; n += TYPE_CHARS) {
      const shown = m.text.slice(0, n);
      setMsgs((ms) => ms.map((x, k) => (k === ms.length - 1 ? { ...x, shown } : x)));
      await sleep(TYPE_MS);
    }
    setMsgs((ms) => ms.map((x, k) => (k === ms.length - 1 ? { ...x, shown: x.text, done: true } : x)));
    robot.setTalking(false); setBusy(false);

    react(robot, res.action || '', onReveal);
    if (st === 'complete') saveFinishedRun(res, m, text, turnNow, hl);
  }

  function reset() {
    setMsgs([]); setTurn(0); setHintsLeft(MAX_HINTS); setStatus('idle'); setBusy(false); setThinking(null); setDraft('');
    setRunTitle(''); robot.say(''); robot.setExpr('happy');
    coach.current = { idle: 0, typing: 0, offerDismissed: false };
    token.current = null;
    startRun();
  }

  function clearHistory() { runStore.set([]); setRuns([]); }

  return {
    msgs, turn, hintsLeft, status, busy, thinking, draft, setDraft, runTitle, runs, last,
    complete: status === 'complete', send, reset, clearHistory,
  };
}

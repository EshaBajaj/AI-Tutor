import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Robot from './Robot.jsx';
import { collapse, collapseSideways, expand, expandSideways, focusInScroller, gsap, pulse, reduced } from './motion.js';
import { ICONS } from './icons.js';
import { startVoice } from './voice.js';
import { api, mockReply, MOCK, transcribe } from './api.js';
import { ARRAY, CARDS, CHART_STEPS, CODE, LEARN_LESSON, QUOTES, REVEAL_LESSON, TEMPLATE, THINK, THINK_SOL, TREE } from './data.js';
import Stage from './Stage.jsx';
import NameModal from './NameModal.jsx';

// Production idle timers 30 s / 60 s; mock mode 10 s / 20 s.
const IDLE_NUDGE = MOCK ? 10 : 30;
const IDLE_OFFER = MOCK ? 20 : 60;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const Icon = ({ n }) => <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: ICONS[n] }} />;

// History lives on this device only, never sent to the server, never read inside a run.
const store = {
  get: () => { try { return JSON.parse(localStorage.getItem('midpoint.runs') || '[]'); } catch { return []; } },
  set: (v) => { try { localStorage.setItem('midpoint.runs', JSON.stringify(v)); } catch { /* storage off */ } },
};
const fmtWhen = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });

function Cells({ small }) {
  return (
    <div className="cells" style={small ? { flex: 0 } : undefined}>
      {ARRAY.map((v, i) => <div className="cell" key={i}><b>{v}</b>{i}</div>)}
    </div>
  );
}

/* ---------- composer ---------- */
function Composer({ id, draft, setDraft, ready, meta, notice, onDismissNotice, onSend, onSolution, onTemplate, onTyping, onBurst, onMicHover, onTranscript, toast, taRef }) {
  const dels = useRef(0);
  const session = useRef(null);
  const [voice, setVoice] = useState(''); // '' | 'listening' | 'transcribing'

  useEffect(() => () => session.current?.stop(), []);
  const toggleMic = () => {
    if (MOCK) { toast('Voice works with the backend running.'); return; }
    if (session.current) { session.current.stop(); return; }
    const base = draft.trim();
    onMicHover();
    session.current = startVoice({
      transcribe,
      onText: (t) => { onTranscript((`${base} ${t}`).trim()); },
      onError: toast,
      onState: (st) => { setVoice(st); if (!st) { session.current = null; taRef.current?.focus(); } },
    });
  };

  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      {notice && (
        <div className="turn-notice" role="note" id={`${id}-notice`}>
          <Icon n="target" />
          <span>Every message you send uses one of your 3 turns — even &ldquo;hi&rdquo; or a question.</span>
          <button type="button" className="turn-notice-x" onClick={onDismissNotice}>Got it</button>
        </div>
      )}
      <label className="sr-only" htmlFor={id}>Your answer</label>
      <textarea
        id={id} ref={taRef} rows={3} className="answer" maxLength={1500} value={draft}
        aria-describedby={notice ? `${id}-notice` : undefined}
        placeholder="Walk through the search — low, high, each mid…"
        onChange={(e) => { setDraft(e.target.value); onTyping(); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend(); return; }
          if (e.key === 'Backspace') { if (++dels.current === 8) { dels.current = 0; onBurst(); } } else dels.current = 0;
        }}
      />
      <div className="composer-row">
        <div>
          <button type="button" className={`icon-btn mic${voice ? ' recording' : ''}`} aria-pressed={!!voice}
            aria-label={voice ? 'Stop voice input' : 'Speak your answer'} title={voice ? 'Click to stop' : 'Click to speak'}
            onMouseEnter={onMicHover} onClick={toggleMic}><Icon n="mic" /></button>
          {voice && <span className="voice-pill" role="status"><i />{voice === 'listening' ? 'Listening… click the mic to stop' : 'Transcribing…'}</span>}
          <button type="button" className="icon-btn tpl" aria-label="Answer template" title="Answer template" onClick={onTemplate}><Icon n="tpl" /></button>
          <button type="button" className="text-btn sol" onClick={onSolution}>Show solution</button>
        </div>
        <div><span className="send-meta">{meta}</span><button type="submit" className={`send${ready ? ' ready' : ''}`} aria-label="Send"><Icon n="send" /></button></div>
      </div>
    </form>
  );
}

/* ---------- one teaching node (GSAP expand/collapse, then focus on it) ---------- */
function HintNode({ n, j, total, open, onToggle, scroller, canNext, onNext }) {
  const body = useRef(null), wrap = useRef(null), first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      if (j > 0 && !reduced) gsap.from(wrap.current, { opacity: 0, y: 10, duration: 0.4, ease: 'power2.out' });
      if (open) {
        if (j > 0) expand(body.current, { onDone: () => focusInScroller(scroller.current, wrap.current, 80) });
        else gsap.set(body.current, { height: 'auto', opacity: 1 });
      }
      return;
    }
    if (open) expand(body.current, { onDone: () => focusInScroller(scroller.current, wrap.current, 80) });
    else collapse(body.current);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="node" ref={wrap}>
      <button className="node-head" aria-expanded={open} onClick={onToggle}>
        <span className="chev"><Icon n="right" /></span>{n.title}<small>{j + 1} / {total}</small>
      </button>
      <div className="gs-collapse" ref={body} role="region">
        <div className="node-inner">
          {n.text}
          {canNext && (
            <button className="node-next" onClick={onNext}>Got it — next step <Icon n="right" /></button>
          )}
        </div>
      </div>
    </div>
  );
}

function Collapsible({ open, children }) {
  const el = useRef(null), first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    if (open) expand(el.current); else collapse(el.current);
  }, [open]);
  return <div className="gs-collapse" ref={el}>{children}</div>;
}

/* ---------- one chat message ---------- */
function Message({ m, i, latest, onNew, onReview, onChart, hintsUsed, turn, scroller }) {
  const [thoughts, setThoughts] = useState(false);
  const [openIdx, setOpenIdx] = useState(0); // one idea at a time: opening a step closes the others
  const [shownNodes, setShownNodes] = useState(1); // steps unlock one by one
  useEffect(() => { if (!latest) setOpenIdx(-1); }, [latest]); // a newer message folds this hint away
  if (m.role === 'user') return <div className="msg msg-user" id={`m${i}`}>{m.text}</div>;
  return (
    <div className="msg msg-tutor" id={`m${i}`}>
      <span className="bot-dot" />
      <div className="body">
        <button className="thought-toggle" aria-expanded={thoughts} onClick={() => setThoughts(!thoughts)}>
          <Icon n="brain" />Thought it through<span className="chev"><Icon n="down" /></span>
        </button>
        <Collapsible open={thoughts}><div className="thoughts">{m.thoughts.map((t) => <span key={t}><Icon n="tick" />{t}</span>)}</div></Collapsible>
        {m.tag ? <span className={`tag${m.fallback ? ' fallback' : ''}`}>{m.tag}{m.fallback ? ' · offline tutor' : ''}</span>
          : m.fallback ? <span className="tag fallback">Offline tutor</span> : null}
        <p className="txt">{m.done ? m.text : m.shown}</p>
        <div className="extras">
          {m.done && m.nodes.length > 0 && (
            <div className="nodes">
              {m.nodes.slice(0, shownNodes).map((n, j) => (
                <HintNode key={j} n={n} j={j} total={m.nodes.length} open={openIdx === j} scroller={scroller}
                  canNext={j === shownNodes - 1 && shownNodes < m.nodes.length}
                  onNext={() => { setShownNodes((k) => k + 1); setOpenIdx(j + 1); }}
                  onToggle={() => setOpenIdx((o) => (o === j ? -1 : j))} />
              ))}
            </div>
          )}
          {m.done && m.summary && (
            <div className="summary">
              <div className="summary-head"><strong>{m.summary.label}</strong><span>{m.summary.stats || `${turn} turns · ${hintsUsed} hints`}</span></div>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)' }}>{m.summary.why}</p>
              <div className="next"><Icon n="target" /><span><b>Next:</b> {m.summary.next_step}</span></div>
              <div className="row">
                <button className="btn primary" onClick={onNew}>Start new run</button>
                <button className="btn" onClick={onReview}><Icon n="cards" />Flashcards</button>
                <button className="btn" onClick={onChart}><Icon n="chart" />See the range shrink</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Thinking({ steps, at }) {
  return (
    <div className="msg msg-tutor"><span className="bot-dot" />
      <div className="thinking">
        {steps.slice(0, at + 1).map((t, i) => (i < at
          ? <span className="done" key={t}><Icon n="tick" />{t}</span>
          : <span className="now" key={t}><span className="spin"><Icon n="spin" /></span><span className="shimmer">{t}</span></span>))}
      </div>
    </div>
  );
}

/* ---------- Learn: mind map ---------- */
function Branch({ t, d, kids, open, sel, onToggle, onSelect }) {
  const kidsRef = useRef(null), first = useRef(true);
  useLayoutEffect(() => {
    const k = kidsRef.current;
    if (first.current) { first.current = false; gsap.set(k, open ? { maxWidth: 340, opacity: 1 } : { maxWidth: 0, opacity: 0 }); return; }
    if (open) expandSideways(k, k.querySelectorAll('.leaf')); else collapseSideways(k);
  }, [open]);
  return (
    <div className={`branch${open ? ' open' : ''}`}>
      <div className="branch-card">
        <button className="t" onClick={(e) => onSelect(t, d, e.currentTarget.closest('.branch-card'), true)}>{t}</button>
        <button className="x" aria-label={`${open ? 'Collapse' : 'Expand'} ${t}`} aria-expanded={open} onClick={(e) => onToggle(e.currentTarget.closest('.branch-card'))}><Icon n="right" /></button>
      </div>
      <div className="kids" ref={kidsRef}><div className="map-line" />
        <div className="leaves">{kids.map(([k, kd]) => <button key={k} className={`leaf${sel === k ? ' sel' : ''}`} onClick={(e) => onSelect(k, kd, e.currentTarget, false)}>{k}</button>)}</div>
      </div>
    </div>
  );
}

function Learn({ onLesson }) {
  const [open, setOpen] = useState(() => TREE.map((_, i) => i === 2));
  const [sel, setSel] = useState({ t: 'Each iteration', d: 'Find the middle, compare, keep the half that can still hold the target.' });
  const map = useRef(null), world = useRef(null), card = useRef(null);
  const drag = useRef(null);

  // Camera: GSAP owns the world transform (x, y, scale).
  const cam = () => ({ x: gsap.getProperty(world.current, 'x'), y: gsap.getProperty(world.current, 'y'), s: gsap.getProperty(world.current, 'scale') });
  const zoomBy = (dz) => { const s = Math.min(1.5, Math.max(0.6, cam().s + dz)); gsap.to(world.current, { scale: s, duration: reduced ? 0 : 0.35, ease: 'power2.out' }); };

  // "Take me to that node": glide the camera so the node (and its open children) sit in the middle.
  const flyTo = (el, extraWidth = 0) => {
    if (!el || !map.current) return;
    const m = map.current.getBoundingClientRect(), w = world.current.getBoundingClientRect(), r = el.getBoundingClientRect();
    const { s } = cam();
    const offX = (r.left - w.left) / s, offY = (r.top - w.top) / s;
    const width = (r.width / s) + extraWidth, height = r.height / s;
    gsap.to(world.current, {
      x: m.width / 2 - 24 - (offX + width / 2) * s,
      y: m.height / 2 - 24 - (offY + height / 2) * s,
      duration: reduced ? 0 : 0.7, ease: 'power3.inOut',
    });
  };

  const select = (t, d, el, isBranch) => {
    setSel({ t, d });
    if (!reduced) gsap.fromTo(card.current, { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' });
    flyTo(el, isBranch ? 340 : 0);
    pulse(el);
  };

  const toggle = (i, el) => {
    const willOpen = !open[i];
    setOpen((o) => o.map((v, k) => (k === i ? !v : v)));
    flyTo(el, willOpen ? 340 : 0);
    if (willOpen) setSel({ t: TREE[i][0], d: TREE[i][1] });
  };

  useEffect(() => {
    const move = (e) => { if (drag.current) gsap.set(world.current, { x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y }); };
    const up = () => { drag.current = null; };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, []);

  return (
    <div className="wide" style={{ width: 1100 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h1>Learn</h1><button className="btn primary" style={{ height: 34, marginRight: 'auto', marginLeft: 16 }} onClick={onLesson}>▶ Watch the tutor explain</button>
        <div className="row">
          <button className="icon-btn" aria-label="Zoom out" onClick={() => zoomBy(-0.1)}><Icon n="zoomOut" /></button>
          <button className="icon-btn" aria-label="Zoom in" onClick={() => zoomBy(0.1)}><Icon n="zoomIn" /></button>
          <button className="btn" style={{ height: 34 }} onClick={() => { setOpen(TREE.map(() => true)); gsap.to(world.current, { x: 0, y: 0, scale: 0.85, duration: reduced ? 0 : 0.6, ease: 'power3.inOut' }); }}>Expand all</button>
          <button className="btn" style={{ height: 34 }} onClick={() => { setOpen(TREE.map(() => false)); gsap.to(world.current, { x: 0, y: 0, scale: 1, duration: reduced ? 0 : 0.6, ease: 'power3.inOut' }); }}>Collapse</button>
        </div>
      </div>
      <div className="map" ref={map} onPointerDown={(e) => { if (e.target.closest('button')) return; gsap.killTweensOf(world.current); const c = cam(); drag.current = { x: e.clientX, y: e.clientY, px: c.x, py: c.y }; }}>
        <div className="map-world" ref={world}>
          <div className="map-root">Binary Search</div><div className="map-line" />
          <div className="map-branches">
            {TREE.map(([t, d, kids], i) => (
              <Branch key={t} t={t} d={d} kids={kids} open={open[i]} sel={sel.t} onSelect={select} onToggle={(el) => toggle(i, el)} />
            ))}
          </div>
        </div>
        <div className="node-card" ref={card} aria-live="polite"><b>{sel.t}</b><span>{sel.d}</span></div>
      </div>
    </div>
  );
}

/* ---------- Review: summary + flashcards (unlock after a run) ---------- */
function Review({ last, unlocked }) {
  const [card, setCard] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const next = () => { setFlipped(false); setTimeout(() => setCard((c) => (c + 1) % CARDS.length), 150); };
  return (
    <div className="wide"><h1>Review</h1>
      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
        <div className="summary" style={{ flex: 1 }}>
          {last ? (<>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>LAST RUN</span>
            <strong style={{ font: '700 26px var(--display)' }}>{last.label}</strong>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)' }}>{last.why}</p>
            <div className="next"><Icon n="target" /><span><b>Next:</b> {last.next_step}</span></div>
          </>) : <span style={{ color: 'var(--muted)' }}>Finish a run to see its summary here.</span>}
        </div>
        <div style={{ width: 400, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}><span>FLASHCARDS</span><span>{unlocked ? `${card + 1} / ${CARDS.length}` : ''}</span></div>
          {unlocked ? (<>
            <button className={`flash${flipped ? ' flipped' : ''}`} aria-label="Flip card" onClick={() => setFlipped(!flipped)}>
              <div className="flash-inner">
                <div className="face"><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--teal)' }}>QUESTION</span><span style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.4 }}>{CARDS[card][0]}</span><span style={{ fontSize: 13, color: 'var(--muted)' }}>Click to flip</span></div>
                <div className="face back"><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--teal-dark)' }}>ANSWER</span><span style={{ fontSize: 16 }}>{CARDS[card][1]}</span><span style={{ fontSize: 13, color: 'var(--ink-2)' }}>Click to flip back</span></div>
              </div>
            </button>
            <div className="row"><button className="btn" style={{ flex: 1, justifyContent: 'center' }} onClick={next}>Review again</button><button className="btn primary" style={{ flex: 1, justifyContent: 'center' }} onClick={next}>Got it</button></div>
          </>) : (
            <div className="locked"><Icon n="lock" /><p style={{ fontWeight: 700, color: 'var(--ink)', margin: '12px 0 4px' }}>Opens after your first run</p></div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- app ---------- */
export default function App() {
  const [page, setPage] = useState('practice');
  const [panel, setPanel] = useState(null);
  const [stage, setStage] = useState(null);
  const [barsOn, setBarsOn] = useState(false);
  const [dock, setDock] = useState('full');
  const [sideClosed, setSideClosed] = useState(() => typeof window !== 'undefined' && window.innerWidth < 760); // narrow screens start with the icon rail
  const [expr, setExprState] = useState('happy');
  const [talking, setTalking] = useState(false);
  const [nodding, setNodding] = useState(false);
  const [bubble, setBubble] = useState(null);
  const [toasts, setToasts] = useState([]);

  const [msgs, setMsgs] = useState([]);
  const [turn, setTurn] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(2);
  const [status, setStatus] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(null);
  const [draft, setDraft] = useState('');
  const [runTitle, setRunTitle] = useState('');
  const [active, setActive] = useState(-1);
  const [runs, setRuns] = useState(store.get);
  const [last, setLast] = useState(null);

  const token = useRef(null);
  const idle = useRef(0), typing = useRef(0), hold = useRef(0), offerDismissed = useRef(false);
  const exprRef = useRef('happy');
  const chatScroll = useRef(null), landingTa = useRef(null), chatTa = useRef(null);
  const live = useRef({});
  live.current = { busy, status, turn, hintsLeft, msgs, page, draft, stage };

  const inRun = msgs.length > 0;
  const [name, setName] = useState(() => { try { return localStorage.getItem('midpoint.name') || ''; } catch { return ''; } });
  const [editingName, setEditingName] = useState(false);
  const [nameSkipped, setNameSkipped] = useState(false); // asked again next visit
  const [learned, setLearned] = useState(() => { try { return localStorage.getItem('midpoint.learned') === '1'; } catch { return false; } });
  const showNameModal = editingName || (!name && !nameSkipped);
  const saveName = (n) => {
    setName(n); setEditingName(false);
    try { localStorage.setItem('midpoint.name', n); } catch { /* storage off */ }
  };
  const [practicing, setPracticing] = useState(false);
  const [showTurnNotice, setShowTurnNotice] = useState(() => { try { return localStorage.getItem('midpoint.turnNotice') !== 'seen'; } catch { return true; } });
  const startPractice = () => { setPracticing(true); setTimeout(() => landingTa.current?.focus(), 200); };
  const markLearned = () => { setLearned(true); try { localStorage.setItem('midpoint.learned', '1'); } catch { /* storage off */ } };
  const greeting = useMemo(() => { const h = new Date().getHours(); return `Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}${name ? `, ${name}` : ''}`; }, [name]);
  const quote = useMemo(() => QUOTES[Math.floor(Math.random() * QUOTES.length)], []);

  const toast = (t) => { const id = Math.random(); setToasts((x) => [...x, { id, t }]); setTimeout(() => setToasts((x) => x.filter((n) => n.id !== id)), 3200); };
  const setExpr = (n, holdSecs = 0) => { exprRef.current = n; hold.current = holdSecs; setExprState(n); };
  const say = (text, offer = false) => setBubble(text ? { text, offer } : null);

  async function startRun() {
    if (MOCK) { token.current = 'mock'; return token.current; }
    try { const j = await api('/api/run', {}); token.current = j.state_token; } catch { toast('Can’t reach the tutor right now.'); }
    return token.current;
  }
  useEffect(() => { startRun(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* behaviour engine: 1 s tick; nudges never call the API and never use a turn */
  useEffect(() => {
    const iv = setInterval(() => {
      if (hold.current > 0 && --hold.current === 0) setExpr('happy');
      if (typing.current > 0 && --typing.current === 0) { setNodding(false); if (exprRef.current === 'listening') setExpr('happy'); }
      const L = live.current;
      if (document.hidden || L.busy || L.status === 'complete' || L.page !== 'practice' || L.stage) return;
      idle.current += 1;
      if (idle.current === IDLE_NUDGE && !L.draft.trim()) { setExpr('encouraging', 5); say('No rush — take your time. I’m right here.'); }
      if (idle.current === IDLE_NUDGE + 5) say('');
      if (idle.current === IDLE_OFFER && !offerDismissed.current && L.hintsLeft > 0 && L.msgs.length) {
        setExpr('curious'); say(`Want a hint? It’ll use one of your hints — ${L.hintsLeft} left.`, true);
      }
    }, 1000);
    const vis = () => { if (!document.hidden && idle.current > 5) idle.current = 0; };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* keep the newest message in view */
  useEffect(() => { const sc = chatScroll.current; if (sc) sc.scrollTop = sc.scrollHeight; }, [msgs, thinking]);

  /* scrollspy: outline highlights the message in view */
  useEffect(() => {
    const root = chatScroll.current; if (!root) return undefined;
    const spy = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setActive(+e.target.id.slice(1)); }), { root, threshold: 0.6 });
    root.querySelectorAll('.msg[id]').forEach((n) => spy.observe(n));
    return () => spy.disconnect();
  }, [msgs.length]);

  useEffect(() => { if (panel === 'chart') { setBarsOn(false); requestAnimationFrame(() => setBarsOn(true)); } }, [panel]);

  async function send(forced, isSolution = false) {
    const L = live.current;
    if (L.busy || L.status === 'complete') return;
    const text = (forced ?? L.draft).trim();
    if (!text && !forced) return;
    if (!forced) setDraft('');
    const tok = token.current || (await startRun());
    const turnNow = L.turn + 1;
    if (!L.msgs.length) setRunTitle(`Run ${runs.length + 1}`);
    setBusy(true); setTurn(turnNow); idle.current = 0; say('');
    setMsgs((m) => [...m, { role: 'user', text }]);
    setExpr('thinking');
    const steps = isSolution ? THINK_SOL : THINK;
    const req = MOCK ? sleep(300).then(() => mockReply(text, isSolution, turnNow, L.hintsLeft))
      : isSolution ? api('/api/solution', { state_token: tok }) : api('/api/turn', { text, state_token: tok });
    req.catch(() => {});
    for (let i = 0; i < steps.length; i++) { setThinking({ steps, at: i }); await sleep(600); }
    let res;
    try { res = await req; } catch (e) {
      res = null;
      // A rejected token before any turn was used: nothing to lose, so start a fresh run and retry once.
      if (!MOCK && (e.status === 400 || e.status === 409) && L.turn === 0) {
        token.current = null;
        try {
          const t2 = await startRun();
          res = await (isSolution ? api('/api/solution', { state_token: t2 }) : api('/api/turn', { text, state_token: t2 }));
        } catch { res = null; }
      }
    }
    setThinking(null);
    if (!res) {
      setBusy(false); setTurn(L.turn); setMsgs((m) => m.slice(0, -1)); setExpr('reassuring', 4);
      toast('The tutor didn’t answer. Your turn wasn’t used — try again.');
      return;
    }
    if (res.state_token) token.current = res.state_token;
    let hl = L.hintsLeft;
    if (res.meters) { setTurn(res.meters.turn); hl = res.meters.hints_left; } else if ((res.action || '').startsWith('HINT')) hl -= 1;
    setHintsLeft(hl);
    const st = res.status || 'in_progress';
    setStatus(st);
    const m = { role: 'tutor', kind: res.message.kind, tag: res.message.tag || '', text: res.message.text, nodes: res.message.nodes || [], summary: res.summary || null, thoughts: steps, fallback: !!res.fallback, shown: '', done: false };
    // a chat reply (hi, thanks, "idk") used no turn: label the learner's message accordingly
    setMsgs((ms) => [...ms, m]);
    setTalking(true);
    for (let n = 0; n <= m.text.length; n += 3) {
      const shown = m.text.slice(0, n);
      setMsgs((ms) => ms.map((x, k) => (k === ms.length - 1 ? { ...x, shown } : x)));
      await sleep(24);
    }
    setMsgs((ms) => ms.map((x, k) => (k === ms.length - 1 ? { ...x, shown: x.text, done: true } : x)));
    setTalking(false); setBusy(false);
    const a = res.action || '';
    if (a.startsWith('HINT')) setExpr('pointing', 6);
    else if (a === 'SUMMARY') { setExpr('proud', 8); say('See, I told ya you could!'); }
    else if (a === 'REVEAL') { setExpr('reassuring', 6); say('That one was tricky. You’ll nail the next one.'); setTimeout(() => openReveal(), 700); }
    else if (a === 'REDIRECT') setExpr('firm', 4);
    else setExpr('curious', 4);
    if (st === 'complete') {
      const turns = res.meters ? res.meters.turn : turnNow;
      const transcript = [...L.msgs, { role: 'user', text }, m].map((x) => ({ role: x.role, text: x.text }));
      const next = [{ when: new Date().toISOString(), label: m.summary?.label || '—', hints: 2 - hl, turns, transcript }, ...store.get()].slice(0, 30);
      store.set(next); setRuns(next); setLast(m.summary);
    }
  }

  const openReveal = () => setStage({ ...REVEAL_LESSON, cards: CARDS, cta: { label: 'Start a new run', onClick: () => newRun() } });
  const openLesson = () => setStage({ ...LEARN_LESSON, cards: CARDS, cta: { label: 'Now solve the practice problem', onClick: () => { markLearned(); setPage('practice'); startPractice(); } } });

  function newRun() {
    setMsgs([]); setTurn(0); setHintsLeft(2); setStatus('idle'); setBusy(false); setThinking(null); setDraft('');
    setRunTitle(''); setActive(-1); say(''); setExpr('happy');
    idle.current = 0; typing.current = 0; offerDismissed.current = false; token.current = null;
    setPage('practice'); if (panel === 'chart') setPanel(null);
    startRun();
  }

  const composerProps = (id, taRef) => ({
    id, taRef, draft, setDraft, toast,
    notice: showTurnNotice && status !== 'complete',
    onDismissNotice: () => { setShowTurnNotice(false); try { localStorage.setItem('midpoint.turnNotice', 'seen'); } catch { /* storage off */ } },
    ready: !!draft.trim() && !busy && status !== 'complete',
    meta: status === 'complete' ? 'Run complete' : `Turn ${Math.min(turn + 1, 3)} of 3`,
    onSend: () => send(),
    onSolution: () => send('Show me the solution.', true),
    onTemplate: () => { setDraft(TEMPLATE); taRef.current?.focus(); setExpr('encouraging', 4); },
    onTyping: () => { idle.current = 0; typing.current = 2; setNodding(true); say(''); if (!live.current.busy) setExpr('listening'); },
    onBurst: () => { setExpr('reassuring', 5); say('Hey, rough drafts are welcome. Send what you have!'); },
    onMicHover: () => { idle.current = 0; typing.current = 2; setExpr('listening'); },
    onTranscript: (full) => { setDraft(full.slice(0, 1500)); idle.current = 0; typing.current = 2; setNodding(true); },
  });

  const go = (p) => setPage(p);
  const togglePanel = (d) => setPanel((cur) => (cur === d ? null : d));
  const showBubble = bubble && dock === 'full';
  const navItem = (p, label) => (
    <button className={`nav-item${page === p ? ' active' : ''}`} aria-label={label} title={sideClosed ? label : undefined} aria-current={page === p ? 'page' : undefined} onClick={() => go(p)}><Icon n={p} /><span className="side-label">{label}</span></button>
  );
  const libItem = (d, icon, label, extra) => (
    <button className={`lib-item${panel === d ? ' active' : ''}`} onClick={() => (d === 'chart' && status === 'complete' ? openReveal() : togglePanel(d))}><Icon n={icon} />{label}{extra}</button>
  );
  let tCount = 0;
  const lastTutorIdx = msgs.map((x) => x.role).lastIndexOf('tutor');

  return (
    <div className={`app dock-${dock}${sideClosed ? ' side-closed' : ''}`} id="app">
      <aside className="sidebar" aria-label="Sidebar">
        <div className="side-top">
          <div className="brand"><span className="logo" /><span className="brand-name">AI Tutor</span></div>
          <button className="icon-btn" aria-label={sideClosed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setSideClosed(!sideClosed)}><Icon n="side" /></button>
        </div>
        <nav className="side-nav" aria-label="Main">
          <button className="nav-item new" aria-label="New run" title={sideClosed ? 'New run' : undefined} onClick={newRun}><Icon n="plus" /><span className="side-label">New run</span></button>
          {navItem('practice', 'Practice')}{navItem('learn', 'Learn')}{navItem('review', 'Review')}{navItem('progress', 'Progress')}
        </nav>
        <div className="side-scroll">
          {inRun && (
            <nav aria-label="This run"><div className="eyebrow">THIS RUN</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {msgs.map((m, i) => (
                  <button key={i} className={`outline-item${i === (active < 0 ? msgs.length - 1 : active) ? ' active' : ''}`}
                    onClick={() => { setActive(i); setPage('practice'); document.getElementById(`m${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                    {m.role === 'user' ? `Your answer · turn ${++tCount}` : (m.tag || (m.summary ? 'Summary' : 'Tutor'))}
                  </button>
                ))}
              </div>
            </nav>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <div className="eyebrow">LIBRARY</div>
            {libItem('notes', 'notes', 'Binary Search notes')}
            {libItem('code', 'code', 'binary_search.py')}
            {libItem('chart', 'chartDoc', 'Search range, step by step', status !== 'complete' && <span className="lock"><Icon n="lockSmall" /></span>)}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><div className="eyebrow">EARLIER RUNS</div>
            <div>
              {runs.length ? runs.slice(0, 5).map((r) => (
                <button key={r.when} className="lib-item" style={{ justifyContent: 'space-between' }} onClick={() => go('progress')}><span>{fmtWhen(r.when)}</span><span style={{ color: 'var(--muted)' }}>{r.label}</span></button>
              )) : <span style={{ fontSize: 13, color: 'var(--muted)', padding: '0 10px' }}>No runs yet</span>}
            </div>
          </div>
        </div>
        <div className="side-foot">
          <button className="name-btn" title="Change what I call you" onClick={() => setEditingName(true)}>
            <span className="avatar-me">{(name || '?')[0].toUpperCase()}</span><span className="side-label" style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{name || 'Set your name'}</span>
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <span className="topbar-title">{inRun && page === 'practice' ? runTitle : ''}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div className="meters" hidden={!(page === 'practice' && inRun)}>
              <span>Turn<span className="dots">{[0, 1, 2].map((i) => <i key={i} className={i < turn ? 'on' : ''} />)}</span></span>
              <span>Hints left <b>{hintsLeft}</b></span>
            </div>
            <button className="btn" hidden={dock !== 'hidden'} style={{ height: 32, fontSize: 13 }} onClick={() => setDock('full')}>Show tutor</button>
          </div>
        </header>

        <section className="page landing" hidden={!(page === 'practice' && !inRun)}>
          {!practicing ? (
            <div className="col home">
              <div className="robot-slot"><Robot size="landing" expr={expr} talking={talking} nodding={nodding} /></div>
              <h1>{greeting}</h1>
              <p className="home-ask" id="home-ask">What would you like to do?</p>
              <div className="choices" role="group" aria-labelledby="home-ask">
                <button className={`choice${learned ? '' : ' recommended'}`} onClick={openLesson}>
                  <span className="choice-icon"><Icon n="learn" /></span>
                  <b>Learn</b>
                  <span>How Binary Search works, in 2 minutes</span>
                  {!learned && <em>Start here</em>}
                </button>
                <button className={`choice${learned ? ' recommended' : ''}`} onClick={startPractice}>
                  <span className="choice-icon"><Icon n="target" /></span>
                  <b>Practice</b>
                  <span>Find 31 in a sorted array, with a tutor</span>
                  {learned && <em>Ready</em>}
                </button>
              </div>
            </div>
          ) : (
            <div className="col">
              <button className="back-link" onClick={() => setPracticing(false)}><Icon n="right" />Back</button>
              <h2 className="practice-title">Find 31. Walk me through how Binary Search gets there.</h2>
              <p className="practice-sub">3 turns · up to 2 hints · cover low and high, each mid, how the bounds change, and the final index.</p>
              <div className="problem">
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}><Cells /><div className="cell target"><b>31</b>target</div></div>
              </div>
              <Composer {...composerProps('answer', landingTa)} />
            </div>
          )}
        </section>

        <section className="page" hidden={!(page === 'practice' && inRun)}>
          <div className="chat-scroll" ref={chatScroll}>
            <div className="col thread" aria-live="polite">
              {msgs.map((m, i) => (
                <Message key={i} m={m} i={i} latest={i === lastTutorIdx} turn={turn} scroller={chatScroll} hintsUsed={2 - hintsLeft} onNew={newRun} onReview={() => go('review')} onChart={openReveal} />
              ))}
              {thinking && <Thinking {...thinking} />}
            </div>
          </div>
          <div className="dock"><div className="col">
            <div className="tutor">
              <div className="bubble" hidden={!showBubble}>
                {showBubble && <span>{bubble.text}</span>}
                {showBubble && bubble.offer && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button className="btn primary" onClick={() => { say(''); send('Can I have a hint?'); }}>Yes, give me a hint</button>
                    <button className="btn" onClick={() => { offerDismissed.current = true; say(''); setExpr('happy'); }}>No, I’ve got this</button>
                  </div>
                )}
              </div>
              <div style={{ position: 'relative', display: 'flex' }}>
                <div className="robot-slot"><Robot size="dock" expr={expr} talking={talking} nodding={nodding} /></div>
                <div className="tutor-ctrl">
                  <button aria-label="Minimise tutor" onClick={() => { setDock('mini'); say(''); }}><Icon n="min" /></button>
                  <button aria-label="Hide tutor" onClick={() => { setDock('hidden'); say(''); }}><Icon n="close" /></button>
                </div>
              </div>
            </div>
            <button className="tutor-mini" aria-label="Expand tutor" onClick={() => setDock('full')}><div className="robot-slot"><Robot size="mini" expr={expr} /></div></button>
            <div className="strip" aria-label="Practice problem"><Cells small /><span className="target-tag">Target<span>31</span></span></div>
            {inRun && <Composer {...composerProps('answer2', chatTa)} />}
          </div></div>
        </section>

        <section className="page" hidden={page !== 'learn'}><Learn onLesson={openLesson} /></section>
        <section className="page" hidden={page !== 'review'}><Review last={last} unlocked={runs.length > 0 || status === 'complete'} /></section>
        <section className="page" hidden={page !== 'progress'}>
          <div className="wide">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h1>Progress</h1>
              <button className="btn" style={{ color: 'var(--danger)' }} onClick={() => { store.set([]); setRuns([]); toast('History cleared on this device.'); }}>Clear history</button>
            </div>
            <div>
              {runs.length ? runs.map((r) => (
                <div className="list-row" key={r.when}><span style={{ color: 'var(--muted)' }}>{fmtWhen(r.when)}</span><b style={{ fontWeight: 600 }}>{r.label}</b><span style={{ color: 'var(--ink-2)' }}>{r.turns} turns · {r.hints} hints</span></div>
              )) : <p style={{ color: 'var(--muted)' }}>Finished runs appear here. They are saved on this device only.</p>}
            </div>
          </div>
        </section>
      </main>

      <aside className={`panel${panel ? ' open' : ''}`} aria-label="Document">
        <div className="panel-inner">
          <div className="panel-head">
            <span>{panel === 'notes' ? 'Binary Search notes' : panel === 'code' ? 'binary_search.py' : panel === 'chart' ? 'Search range, step by step' : ''}</span>
            <button className="icon-btn" aria-label="Close document" onClick={() => setPanel(null)}><Icon n="close" /></button>
          </div>
          <div className="panel-body" key={panel || 'none'}>
            {panel === 'notes' && (<>
              <p style={{ font: '700 20px var(--display)', color: 'var(--ink)', margin: '0 0 12px' }}>How Binary Search works</p>
              <p>Works only on a sorted array. Start with low at the first index and high at the last.</p>
              <p>Each step: mid = floor((low + high) / 2). Equal → found. Smaller → low = mid + 1. Greater → high = mid − 1.</p>
              <p>Stop when found, or when low passes high — then the target is not there.</p>
              <p>Time O(log n) · space O(1).</p>
            </>)}
            {panel === 'code' && (<>
              <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 12px' }}>Python · iterative</p>
              <pre className="code">{CODE}</pre>
            </>)}
            {panel === 'chart' && (status === 'complete' ? (<>
              <p style={{ margin: '0 0 16px' }}>Each comparison throws away about half of what&apos;s left.</p>
              {CHART_STEPS.map(([a, b, w]) => (
                <div key={a}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><b>{a}</b><span style={{ color: 'var(--muted)' }}>{b}</span></div>
                  <div className="bar"><i style={{ width: barsOn ? `${w}%` : 0 }} /></div>
                </div>
              ))}
              <p style={{ fontSize: 13, color: 'var(--muted)' }}>9 elements → 4 → 1: found in 3 checks.</p>
            </>) : (
              <div className="locked"><Icon n="lock" /><p style={{ fontWeight: 700, color: 'var(--ink)', margin: '12px 0 4px' }}>Opens after this run</p><p style={{ margin: 0 }}>It shows today&apos;s trace, so it waits until you&apos;ve had your go.</p></div>
            ))}
          </div>
        </div>
      </aside>

      {stage && <Stage lesson={stage} onClose={() => setStage(null)} />}
      {showNameModal && !stage && (
        <NameModal initial={name} canCancel={!!name} onSave={saveName}
          onClose={() => { setEditingName(false); if (!name) setNameSkipped(true); }} />
      )}
      {toasts.map((x) => <div key={x.id} className="toast" role="status">{x.t}</div>)}
    </div>
  );
}

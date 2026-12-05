import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gsap, reduced } from './motion.js';
import Robot from './Robot.jsx';

const CELL = 64; // cell width + gap, keeps pointer maths simple

/* Centre-stage explainer: the tutor narrates while the diagram is built step by step (GSAP),
   then a short flashcard check. Never used inside a run before the solution is out. */
export default function Stage({ lesson, onClose }) {
  const { title, eyebrow, array, target, steps, cards, cta } = lesson;
  const [i, setI] = useState(0);
  const [mode, setMode] = useState('trace'); // 'trace' | 'cards'
  const [playing, setPlaying] = useState(!reduced);
  const [said, setSaid] = useState('');
  const [typing, setTyping] = useState(false);
  const root = useRef(null), panel = useRef(null), cells = useRef([]), ptr = useRef({}), sayRef = useRef(null);
  const step = steps[i];

  // entrance
  useLayoutEffect(() => {
    if (reduced) return;
    gsap.fromTo(root.current, { opacity: 0 }, { opacity: 1, duration: 0.25 });
    gsap.fromTo(panel.current, { y: 28, scale: 0.97, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'power3.out' });
    gsap.fromTo(cells.current, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.05, delay: 0.2, ease: 'power2.out' });
  }, []);

  // build the diagram for this step
  useLayoutEffect(() => {
    if (mode !== 'trace') return;
    const dur = reduced ? 0 : 0.55;
    cells.current.forEach((el, k) => {
      if (!el) return;
      const inRange = step.low == null || (k >= step.low && k <= step.high);
      gsap.to(el, { opacity: inRange ? 1 : 0.22, scale: inRange ? 1 : 0.9, duration: dur, ease: 'power2.out' });
      el.classList.toggle('is-mid', step.mid === k);
      el.classList.toggle('is-found', !!step.found && step.mid === k);
    });
    if (step.mid != null && !reduced) gsap.fromTo(cells.current[step.mid], { y: 0 }, { y: -10, duration: 0.22, yoyo: true, repeat: 1, ease: 'power1.out' });
    ['low', 'mid', 'high'].forEach((k) => {
      const el = ptr.current[k]; if (!el) return;
      const at = step[k];
      if (at == null) gsap.to(el, { opacity: 0, duration: dur * 0.6 });
      else gsap.to(el, { x: at * CELL, opacity: 1, duration: dur, ease: 'power3.inOut' });
    });
  }, [i, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // the tutor "says" the step: typewriter narration
  useEffect(() => {
    if (mode !== 'trace') return undefined;
    const text = step.say; let n = 0;
    setTyping(true); setSaid(reduced ? text : '');
    if (reduced) { setTyping(false); return undefined; }
    const iv = setInterval(() => { n += 2; setSaid(text.slice(0, n)); if (n >= text.length) { clearInterval(iv); setTyping(false); } }, 22);
    if (sayRef.current) gsap.fromTo(sayRef.current, { y: 6, opacity: 0.4 }, { y: 0, opacity: 1, duration: 0.3 });
    return () => clearInterval(iv);
  }, [i, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // auto-advance while playing
  useEffect(() => {
    if (!playing || typing || mode !== 'trace') return undefined;
    const t = setTimeout(() => {
      if (i < steps.length - 1) setI(i + 1);
      else { setPlaying(false); if (cards?.length) setMode('cards'); }
    }, 1500);
    return () => clearTimeout(t);
  }, [playing, typing, i, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // keyboard
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') close();
      if (mode === 'trace' && e.key === 'ArrowRight') { setPlaying(false); next(); }
      if (mode === 'trace' && e.key === 'ArrowLeft') { setPlaying(false); setI((v) => Math.max(0, v - 1)); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const next = () => { if (i < steps.length - 1) setI(i + 1); else if (cards?.length) setMode('cards'); };
  const close = () => {
    if (reduced) { onClose(); return; }
    gsap.to(panel.current, { y: 20, opacity: 0, scale: 0.98, duration: 0.25, ease: 'power2.in' });
    gsap.to(root.current, { opacity: 0, duration: 0.28, onComplete: onClose });
  };

  return (
    <div className="stage-backdrop" ref={root} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === root.current) close(); }}>
      <div className="stage" ref={panel}>
        <header className="stage-head">
          <div className="stage-bot"><Robot size="mini" expr={typing ? 'pointing' : 'happy'} talking={typing} /></div>
          <div style={{ flex: 1 }}>
            <span className="stage-eyebrow">{eyebrow}</span>
            <h2 className="stage-title">{title}</h2>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={close}>✕</button>
        </header>

        {mode === 'trace' ? (<>
          <div className="stage-board">
            <div className="stage-row" style={{ width: array.length * CELL }}>
              {array.map((v, k) => (
                <div className="scell" key={k} ref={(el) => { cells.current[k] = el; }}>
                  <b>{v}</b><small>{k}</small>
                </div>
              ))}
              <div className="sptr low" ref={(el) => { ptr.current.low = el; }}>low</div>
              <div className="sptr mid" ref={(el) => { ptr.current.mid = el; }}>mid</div>
              <div className="sptr high" ref={(el) => { ptr.current.high = el; }}>high</div>
            </div>
            <div className="stage-target">target <b>{target}</b></div>
          </div>
          <p className="stage-say" ref={sayRef} aria-live="polite">{said}<span className={typing ? 'caret' : 'caret off'} /></p>
          <div className="stage-ctrl">
            <div className="stage-dots">{steps.map((_, k) => <button key={k} aria-label={`Step ${k + 1}`} className={k === i ? 'on' : k < i ? 'done' : ''} onClick={() => { setPlaying(false); setI(k); }} />)}</div>
            <div className="row">
              <button className="btn" onClick={() => { setPlaying(false); setI(Math.max(0, i - 1)); }} disabled={i === 0}>Back</button>
              <button className="btn" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
              <button className="btn primary" onClick={() => { setPlaying(false); next(); }}>{i < steps.length - 1 ? 'Next' : cards?.length ? 'Quick check' : 'Done'}</button>
            </div>
          </div>
        </>) : (
          <Cards cards={cards} cta={cta} onDone={close} />
        )}
      </div>
    </div>
  );
}

function Cards({ cards, cta, onDone }) {
  const [k, setK] = useState(0);
  const [flip, setFlip] = useState(false);
  const card = useRef(null);
  useLayoutEffect(() => {
    if (!reduced) gsap.fromTo(card.current, { x: 40, opacity: 0, rotate: 2 }, { x: 0, opacity: 1, rotate: 0, duration: 0.45, ease: 'power3.out' });
  }, [k]);
  const last = k === cards.length - 1;
  return (
    <div className="stage-cards">
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}><span>QUICK CHECK</span><span>{k + 1} / {cards.length}</span></div>
      <div ref={card}>
        <button className={`flash${flip ? ' flipped' : ''}`} aria-label="Flip card" onClick={() => setFlip(!flip)}>
          <div className="flash-inner">
            <div className="face"><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--teal)' }}>QUESTION</span><span style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.4 }}>{cards[k][0]}</span><span style={{ fontSize: 13, color: 'var(--muted)' }}>Click to flip</span></div>
            <div className="face back"><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--teal-dark)' }}>ANSWER</span><span style={{ fontSize: 16 }}>{cards[k][1]}</span><span style={{ fontSize: 13, color: 'var(--ink-2)' }}>Click to flip back</span></div>
          </div>
        </button>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {!last && <button className="btn primary" onClick={() => { setFlip(false); setK(k + 1); }}>Next card</button>}
        {last && <button className="btn primary" onClick={() => { onDone(); cta?.onClick?.(); }}>{cta?.label || 'Done'}</button>}
      </div>
    </div>
  );
}

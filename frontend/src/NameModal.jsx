import { useLayoutEffect, useRef, useState } from 'react';
import { gsap, reduced } from './motion.js';

/* "What shall I call you?" — the first thing a new learner sees. Accessible modal dialog:
   focus starts in the field, Tab stays inside, Esc or "Skip for now" closes it. */
export default function NameModal({ initial = '', canCancel, onSave, onClose }) {
  const [draft, setDraft] = useState(initial);
  const card = useRef(null), veil = useRef(null), input = useRef(null);

  useLayoutEffect(() => {
    const prev = document.activeElement;
    input.current?.focus();
    if (!reduced) {
      gsap.fromTo(veil.current, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power1.out' });
      gsap.fromTo(card.current, { opacity: 0, y: 18, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(1.6)' });
    }
    return () => prev?.focus?.();
  }, []);

  const close = () => {
    if (reduced) { onClose(); return; }
    gsap.to(card.current, { opacity: 0, y: 10, duration: 0.18 });
    gsap.to(veil.current, { opacity: 0, duration: 0.2, onComplete: onClose });
  };
  const submit = (e) => {
    e.preventDefault();
    const n = draft.trim().slice(0, 24);
    if (n) onSave(n);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = card.current.querySelectorAll('input, button:not([disabled])');
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="name-veil" ref={veil} onKeyDown={onKey} onMouseDown={(e) => { if (e.target === veil.current) close(); }}>
      <form className="name-card" ref={card} role="dialog" aria-modal="true" aria-labelledby="name-title" aria-describedby="name-desc" onSubmit={submit}>
        <span className="logo name-logo" aria-hidden="true" />
        <h2 id="name-title">What shall I call you?</h2>
        <p id="name-desc">I&apos;m your AI Tutor. A first name or nickname is perfect — it stays in this browser only.</p>
        <label className="sr-only" htmlFor="name-in">Nickname</label>
        <input id="name-in" ref={input} value={draft} maxLength={24} autoComplete="given-name" placeholder="Nickname"
          onChange={(e) => setDraft(e.target.value)} />
        <button className="btn primary name-go" type="submit" disabled={!draft.trim()}>Continue</button>
        <button className="name-skip" type="button" onClick={close}>{canCancel ? 'Cancel' : 'Skip for now'}</button>
      </form>
    </div>
  );
}

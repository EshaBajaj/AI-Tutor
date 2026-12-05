import { useLayoutEffect, useRef } from 'react';
import Icon from './Icon.jsx';
import { collapse, expand, focusInScroller, gsap, reduced } from '../motion.js';

/**
 * One step of Hint 1. Steps unlock one at a time ("Got it — next step"); opening one closes the others,
 * and the camera glides to the step that just opened (GSAP).
 */
export default function HintNode({ n, j, total, open, onToggle, scroller, canNext, onNext }) {
  const body = useRef(null);
  const wrap = useRef(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    const focus = () => focusInScroller(scroller.current, wrap.current, 80);
    if (first.current) {
      first.current = false;
      if (j > 0 && !reduced) gsap.from(wrap.current, { opacity: 0, y: 10, duration: 0.4, ease: 'power2.out' });
      if (open) {
        if (j > 0) expand(body.current, { onDone: focus });
        else gsap.set(body.current, { height: 'auto', opacity: 1 });
      }
      return;
    }
    if (open) expand(body.current, { onDone: focus });
    else collapse(body.current);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- animate only when `open` flips

  return (
    <div className="node" ref={wrap}>
      <button className="node-head" aria-expanded={open} onClick={onToggle}>
        <span className="chev"><Icon n="right" /></span>{n.title}<small>{j + 1} / {total}</small>
      </button>
      <div className="gs-collapse" ref={body} role="region">
        <div className="node-inner">
          {n.text}
          {canNext && <button className="node-next" onClick={onNext}>Got it — next step <Icon n="right" /></button>}
        </div>
      </div>
    </div>
  );
}

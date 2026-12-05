import { useLayoutEffect, useRef } from 'react';
import { collapse, expand } from '../motion.js';

/** Height-animated region (GSAP). Starts closed; animates on every open/close after the first render. */
export default function Collapsible({ open, children }) {
  const el = useRef(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    if (open) expand(el.current); else collapse(el.current);
  }, [open]);
  return <div className="gs-collapse" ref={el}>{children}</div>;
}

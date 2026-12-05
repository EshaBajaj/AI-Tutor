import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TREE } from '../data.js';
import { collapseSideways, expandSideways, gsap, pulse, reduced } from '../motion.js';
import { pageZoom } from '../lib/zoom.js';

const BRANCH_WIDTH = 340; // px a branch's children take when open; the camera makes room for them
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 1.5;

function Branch({ t, d, kids, open, sel, onToggle, onSelect }) {
  const kidsRef = useRef(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const k = kidsRef.current;
    if (first.current) {
      first.current = false;
      gsap.set(k, open ? { maxWidth: BRANCH_WIDTH, opacity: 1 } : { maxWidth: 0, opacity: 0 });
      return;
    }
    if (open) expandSideways(k, k.querySelectorAll('.leaf')); else collapseSideways(k);
  }, [open]);
  return (
    <div className={`branch${open ? ' open' : ''}`}>
      <div className="branch-card">
        <button className="t" onClick={(e) => onSelect(t, d, e.currentTarget.closest('.branch-card'), true)}>{t}</button>
        <button className="x" aria-label={`${open ? 'Collapse' : 'Expand'} ${t}`} aria-expanded={open}
          onClick={(e) => onToggle(e.currentTarget.closest('.branch-card'))}><Icon n="right" /></button>
      </div>
      <div className="kids" ref={kidsRef}><div className="map-line" />
        <div className="leaves">
          {kids.map(([k, kd]) => (
            <button key={k} className={`leaf${sel === k ? ' sel' : ''}`} onClick={(e) => onSelect(k, kd, e.currentTarget, false)}>{k}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Mind map of the Concept Card notes. GSAP owns the camera: pan, zoom and "fly to the node you opened". */
export default function Learn({ onLesson }) {
  const [open, setOpen] = useState(() => TREE.map((_, i) => i === 2));
  const [sel, setSel] = useState({ t: 'Each iteration', d: 'Find the middle, compare, keep the half that can still hold the target.' });
  const map = useRef(null);
  const world = useRef(null);
  const card = useRef(null);
  const drag = useRef(null);

  const cam = () => ({ x: gsap.getProperty(world.current, 'x'), y: gsap.getProperty(world.current, 'y'), s: gsap.getProperty(world.current, 'scale') });
  const zoomBy = (dz) => {
    const s = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, cam().s + dz));
    gsap.to(world.current, { scale: s, duration: reduced ? 0 : 0.35, ease: 'power2.out' });
  };
  const resetCamera = (scale) => gsap.to(world.current, { x: 0, y: 0, scale, duration: reduced ? 0 : 0.6, ease: 'power3.inOut' });

  // Glide the camera so the node (and its open children) sit in the middle of the map.
  const flyTo = (el, extraWidth = 0) => {
    if (!el || !map.current) return;
    const m = map.current.getBoundingClientRect();
    const w = world.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const { s } = cam();
    const z = pageZoom(); // rects are in screen pixels; the camera moves in page pixels
    const offX = (r.left - w.left) / z / s;
    const offY = (r.top - w.top) / z / s;
    const width = r.width / z / s + extraWidth;
    const height = r.height / z / s;
    gsap.to(world.current, {
      x: m.width / z / 2 - 24 - (offX + width / 2) * s,
      y: m.height / z / 2 - 24 - (offY + height / 2) * s,
      duration: reduced ? 0 : 0.7, ease: 'power3.inOut',
    });
  };

  const select = (t, d, el, isBranch) => {
    setSel({ t, d });
    if (!reduced) gsap.fromTo(card.current, { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' });
    flyTo(el, isBranch ? BRANCH_WIDTH : 0);
    pulse(el);
  };

  const toggle = (i, el) => {
    const willOpen = !open[i];
    setOpen((o) => o.map((v, k) => (k === i ? !v : v)));
    flyTo(el, willOpen ? BRANCH_WIDTH : 0);
    if (willOpen) setSel({ t: TREE[i][0], d: TREE[i][1] });
  };

  useEffect(() => {
    const move = (e) => {
      const d = drag.current;
      if (d) gsap.set(world.current, { x: d.px + (e.clientX - d.x) / d.z, y: d.py + (e.clientY - d.y) / d.z });
    };
    const up = () => { drag.current = null; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, []);

  const startDrag = (e) => {
    if (e.target.closest('button')) return;
    gsap.killTweensOf(world.current);
    const c = cam();
    drag.current = { x: e.clientX, y: e.clientY, px: c.x, py: c.y, z: pageZoom() };
  };

  return (
    <div className="wide learn-page">
      <div className="page-head">
        <h1>Learn</h1>
        <button className="btn primary btn-sm learn-watch" onClick={onLesson}>▶ Watch the tutor explain</button>
        <div className="row">
          <button className="icon-btn" aria-label="Zoom out" onClick={() => zoomBy(-0.1)}><Icon n="zoomOut" /></button>
          <button className="icon-btn" aria-label="Zoom in" onClick={() => zoomBy(0.1)}><Icon n="zoomIn" /></button>
          <button className="btn btn-sm" onClick={() => { setOpen(TREE.map(() => true)); resetCamera(0.85); }}>Expand all</button>
          <button className="btn btn-sm" onClick={() => { setOpen(TREE.map(() => false)); resetCamera(1); }}>Collapse</button>
        </div>
      </div>
      <div className="map" ref={map} onPointerDown={startDrag}>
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

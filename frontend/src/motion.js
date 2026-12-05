// GSAP motion helpers: expand/collapse and "take me to that node" camera moves.
import { gsap } from 'gsap';
import { pageZoom } from './lib/zoom.js';

export const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const d = (s) => (reduced ? 0 : s);

export function expand(el, { onDone } = {}) {
  if (!el) return;
  gsap.killTweensOf(el);
  gsap.set(el, { height: 'auto', opacity: 1 });
  const h = el.offsetHeight;
  gsap.fromTo(el, { height: 0, opacity: 0 }, { height: h, opacity: 1, duration: d(0.45), ease: 'power3.out', onComplete: () => { gsap.set(el, { height: 'auto' }); onDone?.(); } });
  const kids = el.firstElementChild ? [el.firstElementChild] : [];
  gsap.fromTo(kids, { y: -6, opacity: 0 }, { y: 0, opacity: 1, duration: d(0.4), delay: d(0.08), ease: 'power2.out' });
}

export function collapse(el) {
  if (!el) return;
  gsap.killTweensOf(el);
  gsap.to(el, { height: 0, opacity: 0, duration: d(0.3), ease: 'power2.inOut' });
}

// Smoothly scroll a scroll container so `target` sits near the top, then pulse it.
export function focusInScroller(scroller, target, offset = 24) {
  if (!scroller || !target) return;
  const z = pageZoom(); // rects are in screen pixels, scrollTop in page pixels
  const top = (target.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / z + scroller.scrollTop - offset;
  gsap.to(scroller, { scrollTop: Math.max(0, top), duration: d(0.6), ease: 'power2.out' });
  pulse(target);
}

export function pulse(el) {
  if (!el || reduced) return;
  gsap.fromTo(el, { boxShadow: '0 0 0 0 rgba(14,107,92,0.35)' }, { boxShadow: '0 0 0 8px rgba(14,107,92,0)', duration: 0.9, ease: 'power2.out', clearProps: 'boxShadow' });
}

export function expandSideways(kids, leaves) {
  gsap.killTweensOf(kids);
  gsap.fromTo(kids, { maxWidth: 0, opacity: 0 }, { maxWidth: 340, opacity: 1, duration: d(0.55), ease: 'power3.out' });
  gsap.fromTo(leaves, { x: -14, opacity: 0 }, { x: 0, opacity: 1, duration: d(0.4), stagger: d(0.06), delay: d(0.12), ease: 'power2.out' });
}

export function collapseSideways(kids) {
  gsap.killTweensOf(kids);
  gsap.to(kids, { maxWidth: 0, opacity: 0, duration: d(0.35), ease: 'power2.inOut' });
}

export { gsap };

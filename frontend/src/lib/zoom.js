/** The page scale set in theme.css (--z). Screen measurements (rects, pointer positions) divide by it
 *  to get CSS pixels inside the page. Browsers without CSS zoom report 1. */
export function pageZoom() {
  const z = parseFloat(getComputedStyle(document.documentElement).zoom);
  return Number.isFinite(z) && z > 0 ? z : 1;
}

import Icon from './Icon.jsx';
import { CHART_STEPS, CODE } from '../data.js';

const TITLES = { notes: 'Binary Search notes', code: 'binary_search.py', chart: 'Search range, step by step' };

function Notes() {
  return (<>
    <p className="panel-title">How Binary Search works</p>
    <p>Works only on a sorted array. Start with low at the first index and high at the last.</p>
    <p>Each step: mid = floor((low + high) / 2). Equal → found. Smaller → low = mid + 1. Greater → high = mid − 1.</p>
    <p>Stop when found, or when low passes high — then the target is not there.</p>
    <p>Time O(log n) · space O(1).</p>
  </>);
}

function Code() {
  return (<>
    <p className="panel-sub">Python · iterative</p>
    <pre className="code">{CODE}</pre>
  </>);
}

/** Today's trace, so it stays locked until the run is over (it would otherwise give the answer away). */
function Chart({ unlocked, barsOn }) {
  if (!unlocked) {
    return (
      <div className="locked"><Icon n="lock" />
        <p className="locked-title">Opens after this run</p>
        <p className="locked-sub">It shows today&apos;s trace, so it waits until you&apos;ve had your go.</p>
      </div>
    );
  }
  return (<>
    <p className="chart-intro">Each comparison throws away about half of what&apos;s left.</p>
    {CHART_STEPS.map(([a, b, w]) => (
      <div key={a}>
        <div className="chart-row"><b>{a}</b><span className="muted">{b}</span></div>
        <div className="bar"><i style={{ width: barsOn ? `${w}%` : 0 }} /></div>
      </div>
    ))}
    <p className="chart-note">9 elements → 4 → 1: found in 3 checks.</p>
  </>);
}

/** Side document panel: notes, code and (after the run) the shrinking search range. */
export default function DocPanel({ panel, onClose, runComplete, barsOn }) {
  return (
    <aside className={`panel${panel ? ' open' : ''}`} aria-label="Document">
      <div className="panel-inner">
        <div className="panel-head">
          <span>{TITLES[panel] || ''}</span>
          <button className="icon-btn" aria-label="Close document" onClick={onClose}><Icon n="close" /></button>
        </div>
        <div className="panel-body" key={panel || 'none'}>
          {panel === 'notes' && <Notes />}
          {panel === 'code' && <Code />}
          {panel === 'chart' && <Chart unlocked={runComplete} barsOn={barsOn} />}
        </div>
      </div>
    </aside>
  );
}

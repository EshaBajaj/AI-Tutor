import { fmtWhen } from '../lib/util.js';

/** Finished runs on this device only. */
export default function Progress({ runs, onClear }) {
  return (
    <div className="wide">
      <div className="page-head"><h1>Progress</h1><button className="btn btn-danger-text" onClick={onClear}>Clear history</button></div>
      <div>
        {runs.length ? runs.map((r) => (
          <div className="list-row" key={r.when}>
            <span className="muted">{fmtWhen(r.when)}</span>
            <b className="list-label">{r.label}</b>
            <span className="list-meta">{r.turns} turns · {r.hints} hints</span>
          </div>
        )) : <p className="muted">Finished runs appear here. They are saved on this device only.</p>}
      </div>
    </div>
  );
}

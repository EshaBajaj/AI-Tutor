import Icon from './Icon.jsx';
import { fmtWhen } from '../lib/util.js';

const NAV = [['practice', 'Practice'], ['learn', 'Learn'], ['review', 'Review'], ['progress', 'Progress']];

function outlineLabel(m, turnNo) {
  if (m.role === 'user') return `Your answer · turn ${turnNo}`;
  return m.tag || (m.summary ? 'Summary' : 'Tutor');
}

/** Navigation, the current run's outline, the library documents and earlier runs. */
export default function Sidebar({
  closed, onToggle, page, onGo, onNewRun, msgs, active, onJump, panel, onLibrary, runComplete, runs, name, onEditName,
}) {
  let turnNo = 0;
  const libItem = (d, icon, label, extra) => (
    <button className={`lib-item${panel === d ? ' active' : ''}`} onClick={() => onLibrary(d)}><Icon n={icon} />{label}{extra}</button>
  );

  return (
    <aside className="sidebar" aria-label="Sidebar">
      <div className="side-top">
        <div className="brand"><span className="logo" /><span className="brand-name">AI Tutor</span></div>
        <button className="icon-btn" aria-label={closed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={onToggle}><Icon n="side" /></button>
      </div>
      <nav className="side-nav" aria-label="Main">
        <button className="nav-item new" aria-label="New run" title={closed ? 'New run' : undefined} onClick={onNewRun}>
          <Icon n="plus" /><span className="side-label">New run</span>
        </button>
        {NAV.map(([p, label]) => (
          <button key={p} className={`nav-item${page === p ? ' active' : ''}`} aria-label={label} title={closed ? label : undefined}
            aria-current={page === p ? 'page' : undefined} onClick={() => onGo(p)}>
            <Icon n={p} /><span className="side-label">{label}</span>
          </button>
        ))}
      </nav>
      <div className="side-scroll">
        {msgs.length > 0 && (
          <nav aria-label="This run"><div className="eyebrow">THIS RUN</div>
            <div className="side-list">
              {msgs.map((m, i) => {
                if (m.role === 'user') turnNo += 1;
                return (
                  <button key={i} className={`outline-item${i === (active < 0 ? msgs.length - 1 : active) ? ' active' : ''}`} onClick={() => onJump(i)}>
                    {outlineLabel(m, turnNo)}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
        <div className="side-list">
          <div className="eyebrow">LIBRARY</div>
          {libItem('notes', 'notes', 'Binary Search notes')}
          {libItem('code', 'code', 'binary_search.py')}
          {libItem('chart', 'chartDoc', 'Search range, step by step', !runComplete && <span className="lock"><Icon n="lockSmall" /></span>)}
        </div>
        <div className="side-list"><div className="eyebrow">EARLIER RUNS</div>
          <div>
            {runs.length ? runs.slice(0, 5).map((r) => (
              <button key={r.when} className="lib-item split" onClick={() => onGo('progress')}><span>{fmtWhen(r.when)}</span><span className="muted">{r.label}</span></button>
            )) : <span className="side-empty">No runs yet</span>}
          </div>
        </div>
      </div>
      <div className="side-foot">
        <button className="name-btn" title="Change what I call you" onClick={onEditName}>
          <span className="avatar-me">{(name || '?')[0].toUpperCase()}</span><span className="side-label name-label">{name || 'Set your name'}</span>
        </button>
      </div>
    </aside>
  );
}

import { useEffect, useState } from 'react';
import Collapsible from './Collapsible.jsx';
import HintNode from './HintNode.jsx';
import Icon from './Icon.jsx';

function Tag({ tag, fallback }) {
  if (tag) return <span className={`tag${fallback ? ' fallback' : ''}`}>{tag}{fallback ? ' · offline tutor' : ''}</span>;
  return fallback ? <span className="tag fallback">Offline tutor</span> : null;
}

function Summary({ summary, turn, hintsUsed, onNew, onReview, onChart }) {
  return (
    <div className="summary">
      <div className="summary-head"><strong>{summary.label}</strong><span>{summary.stats || `${turn} turns · ${hintsUsed} hints`}</span></div>
      <p className="summary-why">{summary.why}</p>
      <div className="next"><Icon n="target" /><span><b>Next:</b> {summary.next_step}</span></div>
      <div className="row">
        <button className="btn primary" onClick={onNew}>Start new run</button>
        <button className="btn" onClick={onReview}><Icon n="cards" />Flashcards</button>
        <button className="btn" onClick={onChart}><Icon n="chart" />See the range shrink</button>
      </div>
    </div>
  );
}

/** One message in the run. Tutor hints show their steps one at a time; an older hint folds away. */
export default function Message({ m, i, latest, onNew, onReview, onChart, hintsUsed, turn, scroller }) {
  const [thoughts, setThoughts] = useState(false);
  const [openIdx, setOpenIdx] = useState(0); // one step open at a time
  const [shownNodes, setShownNodes] = useState(1); // steps unlock one by one
  useEffect(() => { if (!latest) setOpenIdx(-1); }, [latest]); // a newer message folds this hint away

  if (m.role === 'user') return <div className="msg msg-user" id={`m${i}`}>{m.text}</div>;

  return (
    <div className="msg msg-tutor" id={`m${i}`}>
      <span className="bot-dot" />
      <div className="body">
        <button className="thought-toggle" aria-expanded={thoughts} onClick={() => setThoughts(!thoughts)}>
          <Icon n="brain" />Thought it through<span className="chev"><Icon n="down" /></span>
        </button>
        <Collapsible open={thoughts}>
          <div className="thoughts">{m.thoughts.map((t) => <span key={t}><Icon n="tick" />{t}</span>)}</div>
        </Collapsible>
        <Tag tag={m.tag} fallback={m.fallback} />
        <p className="txt">{m.done ? m.text : m.shown}</p>
        <div className="extras">
          {m.done && m.nodes.length > 0 && (
            <div className="nodes">
              {m.nodes.slice(0, shownNodes).map((n, j) => (
                <HintNode key={j} n={n} j={j} total={m.nodes.length} open={openIdx === j} scroller={scroller}
                  canNext={j === shownNodes - 1 && shownNodes < m.nodes.length}
                  onNext={() => { setShownNodes((k) => k + 1); setOpenIdx(j + 1); }}
                  onToggle={() => setOpenIdx((o) => (o === j ? -1 : j))} />
              ))}
            </div>
          )}
          {m.done && m.summary && (
            <Summary summary={m.summary} turn={turn} hintsUsed={hintsUsed} onNew={onNew} onReview={onReview} onChart={onChart} />
          )}
        </div>
      </div>
    </div>
  );
}

/** The tutor's visible reasoning steps while a reply is on its way. */
export function Thinking({ steps, at }) {
  return (
    <div className="msg msg-tutor"><span className="bot-dot" />
      <div className="thinking">
        {steps.slice(0, at + 1).map((t, i) => (i < at
          ? <span className="done" key={t}><Icon n="tick" />{t}</span>
          : <span className="now" key={t}><span className="spin"><Icon n="spin" /></span><span className="shimmer">{t}</span></span>))}
      </div>
    </div>
  );
}

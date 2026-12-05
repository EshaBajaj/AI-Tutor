import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { CARDS } from '../data.js';

const FLIP_MS = 150; // let the card turn back before the next one appears

/** Last run's summary plus Concept Card flashcards. Flashcards unlock after a finished run. */
export default function Review({ last, unlocked }) {
  const [card, setCard] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const next = () => { setFlipped(false); setTimeout(() => setCard((c) => (c + 1) % CARDS.length), FLIP_MS); };

  return (
    <div className="wide"><h1>Review</h1>
      <div className="review-grid">
        <div className="summary review-last">
          {last ? (<>
            <span className="eyebrow-muted">LAST RUN</span>
            <strong className="review-label">{last.label}</strong>
            <p className="summary-why">{last.why}</p>
            <div className="next"><Icon n="target" /><span><b>Next:</b> {last.next_step}</span></div>
          </>) : <span className="muted">Finish a run to see its summary here.</span>}
        </div>
        <div className="review-cards">
          <div className="review-head"><span>FLASHCARDS</span><span>{unlocked ? `${card + 1} / ${CARDS.length}` : ''}</span></div>
          {unlocked ? (<>
            <button className={`flash${flipped ? ' flipped' : ''}`} aria-label="Flip card" onClick={() => setFlipped(!flipped)}>
              <div className="flash-inner">
                <div className="face"><span className="flash-label">QUESTION</span><span className="flash-q">{CARDS[card][0]}</span><span className="flash-hint">Click to flip</span></div>
                <div className="face back"><span className="flash-label back">ANSWER</span><span className="flash-a">{CARDS[card][1]}</span><span className="flash-hint back">Click to flip back</span></div>
              </div>
            </button>
            <div className="row">
              <button className="btn btn-grow" onClick={next}>Review again</button>
              <button className="btn primary btn-grow" onClick={next}>Got it</button>
            </div>
          </>) : (
            <div className="locked"><Icon n="lock" /><p className="locked-title">Opens after your first run</p></div>
          )}
        </div>
      </div>
    </div>
  );
}

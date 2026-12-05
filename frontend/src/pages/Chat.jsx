import Cells from '../components/Cells.jsx';
import Composer from '../components/Composer.jsx';
import Icon from '../components/Icon.jsx';
import Message, { Thinking } from '../components/Message.jsx';
import Robot from '../Robot.jsx';

function TutorDock({ robot, dock, setDock, bubble, onAcceptHint, onDeclineHint, say }) {
  const showBubble = bubble && dock === 'full';
  return (<>
    <div className="tutor">
      <div className="bubble" hidden={!showBubble}>
        {showBubble && <span>{bubble.text}</span>}
        {showBubble && bubble.offer && (
          <div className="bubble-actions">
            <button className="btn primary" onClick={onAcceptHint}>Yes, give me a hint</button>
            <button className="btn" onClick={onDeclineHint}>No, I’ve got this</button>
          </div>
        )}
      </div>
      <div className="tutor-body">
        <div className="robot-slot"><Robot size="dock" expr={robot.expr} talking={robot.talking} nodding={robot.nodding} /></div>
        <div className="tutor-ctrl">
          <button aria-label="Minimise tutor" onClick={() => { setDock('mini'); say(''); }}><Icon n="min" /></button>
          <button aria-label="Hide tutor" onClick={() => { setDock('hidden'); say(''); }}><Icon n="close" /></button>
        </div>
      </div>
    </div>
    <button className="tutor-mini" aria-label="Expand tutor" onClick={() => setDock('full')}>
      <div className="robot-slot"><Robot size="mini" expr={robot.expr} /></div>
    </button>
  </>);
}

/** A run in progress: the conversation, the tutor, the always-visible problem strip and the answer box. */
export default function Chat({ run, robot, dock, setDock, bubble, say, scrollRef, composer, onNew, onReview, onChart, onAcceptHint, onDeclineHint }) {
  const lastTutorIdx = run.msgs.map((x) => x.role).lastIndexOf('tutor');
  return (<>
    <div className="chat-scroll" ref={scrollRef}>
      <div className="col thread" aria-live="polite">
        {run.msgs.map((m, i) => (
          <Message key={i} m={m} i={i} latest={i === lastTutorIdx} turn={run.turn} scroller={scrollRef}
            hintsUsed={2 - run.hintsLeft} onNew={onNew} onReview={onReview} onChart={onChart} />
        ))}
        {run.thinking && <Thinking {...run.thinking} />}
      </div>
    </div>
    <div className="dock"><div className="col">
      <TutorDock robot={robot} dock={dock} setDock={setDock} bubble={bubble} say={say} onAcceptHint={onAcceptHint} onDeclineHint={onDeclineHint} />
      <div className="strip" aria-label="Practice problem"><Cells small /><span className="target-tag">Target<span>31</span></span></div>
      {run.msgs.length > 0 && <Composer {...composer} />}
    </div></div>
  </>);
}

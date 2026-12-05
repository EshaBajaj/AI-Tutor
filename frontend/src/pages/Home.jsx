import Cells from '../components/Cells.jsx';
import Composer from '../components/Composer.jsx';
import Icon from '../components/Icon.jsx';
import Robot from '../Robot.jsx';

/** First screen: one question, two choices. The problem and answer box appear only after "Practice". */
export function HomeChoice({ greeting, learned, robot, onLearn, onPractice }) {
  return (
    <div className="col home">
      <div className="robot-slot"><Robot size="landing" expr={robot.expr} talking={robot.talking} nodding={robot.nodding} /></div>
      <h1>{greeting}</h1>
      <p className="home-ask" id="home-ask">What would you like to do?</p>
      <div className="choices" role="group" aria-labelledby="home-ask">
        <button className={`choice${learned ? '' : ' recommended'}`} onClick={onLearn}>
          <span className="choice-icon"><Icon n="learn" /></span>
          <b>Learn</b>
          <span>How Binary Search works, in 2 minutes</span>
          {!learned && <em>Start here</em>}
        </button>
        <button className={`choice${learned ? ' recommended' : ''}`} onClick={onPractice}>
          <span className="choice-icon"><Icon n="target" /></span>
          <b>Practice</b>
          <span>Find 31 in a sorted array, with a tutor</span>
          {learned && <em>Ready</em>}
        </button>
      </div>
    </div>
  );
}

/** The practice problem before the first message of a run. */
export function PracticeIntro({ onBack, composer }) {
  return (
    <div className="col">
      <button className="back-link" onClick={onBack}><Icon n="right" />Back</button>
      <h2 className="practice-title">Find 31. Walk me through how Binary Search gets there.</h2>
      <p className="practice-sub">3 turns · up to 2 hints · cover low and high, each mid, how the bounds change, and the final index.</p>
      <div className="problem">
        <div className="problem-row"><Cells /><div className="cell target"><b>31</b>target</div></div>
      </div>
      <Composer {...composer} />
    </div>
  );
}

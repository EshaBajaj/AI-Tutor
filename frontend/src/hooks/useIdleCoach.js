import { useEffect } from 'react';
import { MOCK } from '../api.js';

// Production idle timers 30 s / 60 s; mock mode 10 s / 20 s.
const IDLE_NUDGE = MOCK ? 10 : 30;
const IDLE_OFFER = MOCK ? 20 : 60;

/**
 * Behaviour engine: a 1 s tick that relaxes held expressions, stops nodding after typing,
 * and nudges an idle learner. Nudges never call the API and never use a turn.
 * `coach` holds idle/typing counters and offerDismissed; `live` is the latest app state.
 */
export default function useIdleCoach(robot, coach, live) {
  useEffect(() => {
    const iv = setInterval(() => {
      const c = coach.current;
      if (robot.hold.current > 0 && --robot.hold.current === 0) robot.setExpr('happy');
      if (c.typing > 0 && --c.typing === 0) { robot.setNodding(false); if (robot.exprRef.current === 'listening') robot.setExpr('happy'); }
      const L = live.current;
      if (document.hidden || L.busy || L.status === 'complete' || L.page !== 'practice' || L.stage) return;
      c.idle += 1;
      if (c.idle === IDLE_NUDGE && !L.draft.trim()) { robot.setExpr('encouraging', 5); robot.say('No rush — take your time. I’m right here.'); }
      if (c.idle === IDLE_NUDGE + 5) robot.say('');
      if (c.idle === IDLE_OFFER && !c.offerDismissed && L.hintsLeft > 0 && L.msgs.length) {
        robot.setExpr('curious'); robot.say(`Want a hint? It’ll use one of your hints — ${L.hintsLeft} left.`, true);
      }
    }, 1000);
    const vis = () => { if (!document.hidden && coach.current.idle > 5) coach.current.idle = 0; };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- one engine for the app's lifetime; it reads refs
}

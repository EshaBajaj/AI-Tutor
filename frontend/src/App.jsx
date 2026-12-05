import { useEffect, useMemo, useRef, useState } from 'react';
import DocPanel from './components/DocPanel.jsx';
import Sidebar from './components/Sidebar.jsx';
import { CARDS, LEARN_LESSON, REVEAL_LESSON, TEMPLATE } from './data.js';
import useIdleCoach from './hooks/useIdleCoach.js';
import useRobot from './hooks/useRobot.js';
import useToasts from './hooks/useToasts.js';
import useTutorRun from './hooks/useTutorRun.js';
import { prefs } from './lib/storage.js';
import { greetingFor } from './lib/util.js';
import NameModal from './NameModal.jsx';
import Chat from './pages/Chat.jsx';
import { HomeChoice, PracticeIntro } from './pages/Home.jsx';
import Learn from './pages/Learn.jsx';
import Progress from './pages/Progress.jsx';
import Review from './pages/Review.jsx';
import Stage from './Stage.jsx';

const NARROW_PX = 760; // below this the sidebar starts as an icon rail
const MAX_DRAFT = 1500;

export default function App() {
  const [page, setPage] = useState('practice');
  const [panel, setPanel] = useState(null);
  const [stage, setStage] = useState(null);
  const [barsOn, setBarsOn] = useState(false);
  const [dock, setDock] = useState('full');
  const [sideClosed, setSideClosed] = useState(() => typeof window !== 'undefined' && window.innerWidth < NARROW_PX);
  const [active, setActive] = useState(-1);

  const [name, setName] = useState(prefs.name);
  const [editingName, setEditingName] = useState(false);
  const [nameSkipped, setNameSkipped] = useState(false); // asked again next visit
  const [learned, setLearned] = useState(prefs.learned);
  const [practicing, setPracticing] = useState(false);
  const [showTurnNotice, setShowTurnNotice] = useState(() => !prefs.turnNoticeSeen());

  const [toasts, toast] = useToasts();
  const robot = useRobot();
  const coach = useRef({ idle: 0, typing: 0, offerDismissed: false });
  const run = useTutorRun({ robot, coach, toast, onReveal: () => openReveal() });

  const chatScroll = useRef(null), landingTa = useRef(null), chatTa = useRef(null);
  const live = useRef({});
  live.current = { busy: run.busy, status: run.status, hintsLeft: run.hintsLeft, msgs: run.msgs, draft: run.draft, page, stage };
  useIdleCoach(robot, coach, live);

  const inRun = run.msgs.length > 0;
  const showNameModal = editingName || (!name && !nameSkipped);
  const greeting = useMemo(() => greetingFor(name), [name]);

  /* keep the newest message in view */
  useEffect(() => { const sc = chatScroll.current; if (sc) sc.scrollTop = sc.scrollHeight; }, [run.msgs, run.thinking]);

  /* scrollspy: the outline highlights the message in view */
  useEffect(() => {
    const root = chatScroll.current; if (!root) return undefined;
    const spy = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setActive(+e.target.id.slice(1)); }), { root, threshold: 0.6 });
    root.querySelectorAll('.msg[id]').forEach((n) => spy.observe(n));
    return () => spy.disconnect();
  }, [run.msgs.length]);

  useEffect(() => { if (panel === 'chart') { setBarsOn(false); requestAnimationFrame(() => setBarsOn(true)); } }, [panel]);

  const saveName = (n) => { setName(n); setEditingName(false); prefs.setName(n); };
  const markLearned = () => { setLearned(true); prefs.setLearned(); };
  const startPractice = () => { setPracticing(true); setTimeout(() => landingTa.current?.focus(), 200); };

  function openReveal() { setStage({ ...REVEAL_LESSON, cards: CARDS, cta: { label: 'Start a new run', onClick: () => newRun() } }); }
  function openLesson() {
    setStage({ ...LEARN_LESSON, cards: CARDS, cta: { label: 'Now solve the practice problem', onClick: () => { markLearned(); setPage('practice'); startPractice(); } } });
  }

  function newRun() {
    run.reset();
    setActive(-1);
    setPage('practice'); if (panel === 'chart') setPanel(null);
  }

  const onLibrary = (d) => (d === 'chart' && run.complete ? openReveal() : setPanel((cur) => (cur === d ? null : d)));
  const jumpTo = (i) => { setActive(i); setPage('practice'); document.getElementById(`m${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const listening = () => { coach.current.idle = 0; coach.current.typing = 2; };

  const composerProps = (id, taRef) => ({
    id, taRef, draft: run.draft, setDraft: run.setDraft, toast,
    notice: showTurnNotice && !run.complete,
    onDismissNotice: () => { setShowTurnNotice(false); prefs.setTurnNoticeSeen(); },
    ready: !!run.draft.trim() && !run.busy && !run.complete,
    meta: run.complete ? 'Run complete' : `Turn ${Math.min(run.turn + 1, 3)} of 3`,
    onSend: () => run.send(),
    onSolution: () => run.send('Show me the solution.', true),
    onTemplate: () => { run.setDraft(TEMPLATE); taRef.current?.focus(); robot.setExpr('encouraging', 4); },
    onTyping: () => { listening(); robot.setNodding(true); robot.say(''); if (!live.current.busy) robot.setExpr('listening'); },
    onBurst: () => { robot.setExpr('reassuring', 5); robot.say('Hey, rough drafts are welcome. Send what you have!'); },
    onMicHover: () => { listening(); robot.setExpr('listening'); },
    onTranscript: (full) => { run.setDraft(full.slice(0, MAX_DRAFT)); listening(); robot.setNodding(true); },
  });

  return (
    <div className={`app dock-${dock}${sideClosed ? ' side-closed' : ''}`} id="app">
      <Sidebar closed={sideClosed} onToggle={() => setSideClosed(!sideClosed)} page={page} onGo={setPage} onNewRun={newRun}
        msgs={run.msgs} active={active} onJump={jumpTo} panel={panel} onLibrary={onLibrary} runComplete={run.complete}
        runs={run.runs} name={name} onEditName={() => setEditingName(true)} />

      <main className="main">
        <header className="topbar">
          <span className="topbar-title">{inRun && page === 'practice' ? run.runTitle : ''}</span>
          <div className="topbar-right">
            <div className="meters" hidden={!(page === 'practice' && inRun)}>
              <span>Turn<span className="dots">{[0, 1, 2].map((i) => <i key={i} className={i < run.turn ? 'on' : ''} />)}</span></span>
              <span>Hints left <b>{run.hintsLeft}</b></span>
            </div>
            <button className="btn btn-xs" hidden={dock !== 'hidden'} onClick={() => setDock('full')}>Show tutor</button>
          </div>
        </header>

        <section className="page landing" hidden={!(page === 'practice' && !inRun)}>
          {practicing
            ? <PracticeIntro onBack={() => setPracticing(false)} composer={composerProps('answer', landingTa)} />
            : <HomeChoice greeting={greeting} learned={learned} robot={robot} onLearn={openLesson} onPractice={startPractice} />}
        </section>

        <section className="page" hidden={!(page === 'practice' && inRun)}>
          <Chat run={run} robot={robot} dock={dock} setDock={setDock} bubble={robot.bubble} say={robot.say} scrollRef={chatScroll}
            composer={composerProps('answer2', chatTa)} onNew={newRun} onReview={() => setPage('review')} onChart={openReveal}
            onAcceptHint={() => { robot.say(''); run.send('Can I have a hint?'); }}
            onDeclineHint={() => { coach.current.offerDismissed = true; robot.say(''); robot.setExpr('happy'); }} />
        </section>

        <section className="page" hidden={page !== 'learn'}><Learn onLesson={openLesson} /></section>
        <section className="page" hidden={page !== 'review'}><Review last={run.last} unlocked={run.runs.length > 0 || run.complete} /></section>
        <section className="page" hidden={page !== 'progress'}>
          <Progress runs={run.runs} onClear={() => { run.clearHistory(); toast('History cleared on this device.'); }} />
        </section>
      </main>

      <DocPanel panel={panel} onClose={() => setPanel(null)} runComplete={run.complete} barsOn={barsOn} />

      {stage && <Stage lesson={stage} onClose={() => setStage(null)} />}
      {showNameModal && !stage && (
        <NameModal initial={name} canCancel={!!name} onSave={saveName}
          onClose={() => { setEditingName(false); if (!name) setNameSkipped(true); }} />
      )}
      {toasts.map((x) => <div key={x.id} className="toast" role="status">{x.t}</div>)}
    </div>
  );
}

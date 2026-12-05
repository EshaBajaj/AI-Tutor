import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import Tip from './Tip.jsx';
import { prefs } from '../lib/storage.js';
import { MOCK, transcribe } from '../api.js';
import { startVoice } from '../voice.js';

const BACKSPACE_BURST = 8; // this many deletes in a row: the tutor reassures instead of judging
const OUTLINE_NOTE_MS = 8000;

/** Answer box: text, click-to-talk voice (Indian languages via Sarvam), answer outline, Show solution and the turn counter. */
export default function Composer({
  id, draft, setDraft, ready, meta, notice, onDismissNotice, onSend, onSolution, onTemplate,
  onTyping, onBurst, onMicHover, onTranscript, toast, taRef,
}) {
  const dels = useRef(0);
  const session = useRef(null);
  const [voice, setVoice] = useState(''); // '' | 'listening' | 'transcribing'
  const [outlineNote, setOutlineNote] = useState(false); // shown the first time the outline is used, then never again

  useEffect(() => () => session.current?.stop(), []);
  useEffect(() => {
    if (!outlineNote) return undefined;
    const t = setTimeout(() => setOutlineNote(false), OUTLINE_NOTE_MS);
    return () => clearTimeout(t);
  }, [outlineNote]);

  const addOutline = () => {
    onTemplate();
    if (!prefs.outlineSeen()) { prefs.setOutlineSeen(); setOutlineNote(true); }
  };

  const toggleMic = () => {
    if (MOCK) { toast('Voice works with the backend running.'); return; }
    if (session.current) { session.current.stop(); return; }
    const base = draft.trim();
    onMicHover();
    session.current = startVoice({
      transcribe,
      onText: (t) => onTranscript(`${base} ${t}`.trim()),
      onError: toast,
      onState: (st) => { setVoice(st); if (!st) { session.current = null; taRef.current?.focus(); } },
    });
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend(); return; }
    if (e.key === 'Backspace') {
      dels.current += 1;
      if (dels.current === BACKSPACE_BURST) { dels.current = 0; onBurst(); }
    } else {
      dels.current = 0;
    }
  };

  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      {notice && (
        <div className="turn-notice" role="note" id={`${id}-notice`}>
          <Icon n="target" />
          <span>Every message you send uses one of your 3 turns — even &ldquo;hi&rdquo; or a question.</span>
          <button type="button" className="turn-notice-x" onClick={onDismissNotice}>Got it</button>
        </div>
      )}
      <label className="sr-only" htmlFor={id}>Your answer</label>
      <textarea
        id={id} ref={taRef} rows={3} className="answer" maxLength={1500} value={draft}
        aria-describedby={[notice && `${id}-notice`, outlineNote && `${id}-outline`].filter(Boolean).join(' ') || undefined}
        placeholder="Walk through the search — low, high, each mid…"
        onChange={(e) => { setDraft(e.target.value); onTyping(); }}
        onKeyDown={onKeyDown}
      />
      {outlineNote && (
        <p className="outline-note" id={`${id}-outline`} role="status">
          <Icon n="tpl" />Outline added. Fill in each blank, then send. Adding it didn&apos;t use a turn.
        </p>
      )}
      <div className="composer-row">
        <div>
          <Tip id={`${id}-mic-tip`} title="Speak your answer" hidden={!!voice}
            control={(
              <button type="button" className={`icon-btn mic${voice ? ' recording' : ''}`} aria-pressed={!!voice}
                aria-label={voice ? 'Stop voice input' : 'Speak your answer'} aria-describedby={voice ? undefined : `${id}-mic-tip`}
                onMouseEnter={onMicHover} onClick={toggleMic}><Icon n="mic" /></button>
            )}>
            English, Hindi, Hinglish, Tamil, Telugu, Bengali, Marathi and more Indian languages. Click to start, click again to stop.
          </Tip>
          {voice && <span className="voice-pill" role="status"><i />{voice === 'listening' ? 'Listening in any Indian language… click the mic to stop' : 'Transcribing…'}</span>}
          <Tip id={`${id}-outline-tip`} title="Answer outline"
            control={(
              <button type="button" className="icon-btn tpl" aria-label="Add answer outline" aria-describedby={`${id}-outline-tip`}
                onClick={addOutline}><Icon n="tpl" /></button>
            )}>
            Adds blanks for low, high, each mid and the final index. Fill them in, then send. Doesn&apos;t use a turn.
          </Tip>
          <button type="button" className="text-btn sol" onClick={onSolution}>Show solution</button>
        </div>
        <div>
          <span className="send-meta">{meta}</span>
          <button type="submit" className={`send${ready ? ' ready' : ''}`} aria-label="Send"><Icon n="send" /></button>
        </div>
      </div>
    </form>
  );
}

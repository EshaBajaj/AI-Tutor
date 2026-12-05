// Click-to-talk voice input.
// Live words come from the browser's speech recognition (interim results show as you speak).
// The clip is also recorded; if the browser heard nothing (or has no speech recognition),
// it goes to /api/stt (Sarvam first, Gemini fallback). Nothing is ever auto-sent.
const MAX_MS = 30000;

export function startVoice({ onText, onState, onError, transcribe }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let stopped = false, heard = '', rec = null, recorder = null, stream = null, timer = null;
  const chunks = [];

  const api = {
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      try { rec && rec.stop(); } catch { /* already stopped */ }
      if (recorder && recorder.state === 'recording') recorder.stop();
      else { stream?.getTracks().forEach((t) => t.stop()); onState(''); }
    },
  };

  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onError('Microphone permission is needed for voice.');
      onState('');
      return;
    }
    if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }

    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (heard.trim()) { onState(''); return; }
      onState('transcribing');
      try { onText(await transcribe(new Blob(chunks, { type: 'audio/webm' }))); }
      catch { onError('Couldn’t hear that — try again or type it.'); }
      onState('');
    };
    recorder.start();
    onState('listening');

    if (SR) {
      rec = new SR();
      rec.lang = 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let text = '';
        for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript + (e.results[i].isFinal ? ' ' : '');
        heard = text.trim();
        onText(heard);
      };
      rec.onerror = () => {};
      rec.onend = () => { if (!stopped) { try { rec.start(); } catch { /* restarting */ } } }; // keep listening through pauses
      try { rec.start(); } catch { /* not allowed */ }
    }
    timer = setTimeout(() => api.stop(), MAX_MS);
  })();

  return api;
}

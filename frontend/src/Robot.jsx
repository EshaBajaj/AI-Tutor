import { useEffect, useId, useRef, useState } from 'react';

// Expressions are chosen by the behaviour engine from what the learner does, never by Gemini.
export const EXPR = {
  happy: { m: 'M92 116 Q110 131 128 116', b: 'M0 0', ry: 11, tilt: -2, ant: '#34B394', dx: 0, dy: 0, follow: true },
  listening: { m: 'M97 118 Q110 127 123 118', b: 'M0 0', ry: 12, tilt: 3, ant: '#EF6C57', dx: 4, dy: 5 },
  encouraging: { m: 'M89 115 Q110 134 131 115', b: 'M0 0', ry: 11, tilt: -5, ant: '#34B394', dx: 0, dy: 0, follow: true },
  curious: { m: 'M99 121 Q110 116 121 121', b: 'M78 76 L96 82 M124 80 L142 80', ry: 12, tilt: 8, ant: '#34B394', dx: 2, dy: 0, follow: true },
  reassuring: { m: 'M95 118 Q110 128 125 118', b: 'M80 80 L96 76 M124 76 L140 80', ry: 6, tilt: 3, ant: '#34B394', dx: 0, dy: 1 },
  thinking: { m: 'M103 121 Q112 117 119 121', b: 'M80 76 L96 79 M124 79 L140 76', ry: 9, tilt: 4, ant: '#FFC94D', dx: -4, dy: -6 },
  pointing: { m: 'M91 116 Q110 130 129 116', b: 'M0 0', ry: 11, tilt: -6, ant: '#34B394', dx: 5, dy: -2 },
  firm: { m: 'M100 121 L120 121', b: 'M80 78 L96 78 M124 78 L140 78', ry: 10, tilt: 0, ant: '#B7AE9E', dx: 0, dy: 0 },
  proud: { m: 'M84 112 Q110 143 136 112', b: 'M0 0', ry: 5, tilt: -6, ant: '#FFC94D', dx: 0, dy: 0 },
};

const SIZES = {
  landing: { viewBox: '0 0 220 250', width: 112, height: 127, rod: false, body: true },
  dock: { viewBox: '0 0 340 250', width: 224, height: 165, rod: true, body: true },
  mini: { viewBox: '20 0 180 168', width: 40, height: 38, rod: false, body: false },
};

export default function Robot({ expr = 'happy', size = 'dock', talking = false, nodding = false }) {
  const e = EXPR[expr] || EXPR.happy;
  const cfg = SIZES[size];
  const uid = useId().replace(/:/g, '');
  const ref = useRef(null);
  const [look, setLook] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!e.follow) { setLook({ x: 0, y: 0 }); return undefined; }
    let last = 0;
    const onMove = (ev) => {
      const now = performance.now();
      if (now - last < 60 || !ref.current) return;
      last = now;
      const r = ref.current.getBoundingClientRect();
      if (!r.width) return;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 3;
      setLook({ x: Math.max(-4, Math.min(4, (ev.clientX - cx) / 70)), y: Math.max(-3, Math.min(3, (ev.clientY - cy) / 70)) });
    };
    document.addEventListener('mousemove', onMove, { passive: true });
    return () => document.removeEventListener('mousemove', onMove);
  }, [e.follow]);

  const dx = e.dx + look.x, dy = e.dy + look.y;
  const B = `rbB${uid}`, Z = `rbZ${uid}`, F = `rbF${uid}`;
  const cls = ['robot', talking && 'talking', (talking || expr === 'pointing') && 'tapping', nodding && 'nodding'].filter(Boolean).join(' ');

  return (
    <svg ref={ref} className={cls} viewBox={cfg.viewBox} width={cfg.width} height={cfg.height} role="img" aria-label="AI Tutor robot">
      <defs>
        <linearGradient id={B} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#34B394" /><stop offset="0.55" stopColor="#0E6B5C" /><stop offset="1" stopColor="#094A40" /></linearGradient>
        <linearGradient id={Z} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFDF7" /><stop offset="1" stopColor="#E6DBC3" /></linearGradient>
        <radialGradient id={F} cx="0.4" cy="0.35" r="0.8"><stop offset="0" stopColor="#FFEBA6" /><stop offset="0.6" stopColor="#FFC94D" /><stop offset="1" stopColor="#EFA235" /></radialGradient>
      </defs>
      <g className="bob">
        {cfg.body && <ellipse className="shadow" cx="110" cy="236" rx="62" ry="7" fill="rgba(27,32,51,0.14)" />}
        <g className="tilt" transform={`rotate(${e.tilt} 110 100)`}>
          <g className="head">
            <line x1="78" y1="40" x2="66" y2="12" stroke="#094A40" strokeWidth="5" strokeLinecap="round" /><circle className="ant" cx="66" cy="12" r="9" fill={e.ant} />
            <line x1="142" y1="40" x2="154" y2="12" stroke="#094A40" strokeWidth="5" strokeLinecap="round" /><circle className="ant" cx="154" cy="12" r="9" fill={e.ant} />
            <rect x="22" y="78" width="14" height="40" rx="6" fill="#094A40" /><rect x="184" y="78" width="14" height="40" rx="6" fill="#094A40" />
            <rect x="30" y="38" width="160" height="122" rx="28" fill={`url(#${B})`} /><rect x="34" y="40" width="152" height="20" rx="10" fill="rgba(255,255,255,0.18)" />
            <rect x="44" y="50" width="132" height="98" rx="20" fill={`url(#${Z})`} /><rect x="54" y="58" width="112" height="82" rx="15" fill={`url(#${F})`} />
            <path d="M62 70 Q66 62 80 62 L100 62 Q72 66 66 86 Z" fill="rgba(255,255,255,0.45)" />
            <path className="brows" d={e.b} stroke="#1B2033" strokeWidth="4" fill="none" strokeLinecap="round" />
            <g className="blink">
              <ellipse className="eye eye-l" cx={88 + dx} cy={96 + dy} rx="9" ry={e.ry} fill="#1B2033" />
              <ellipse className="eye eye-r" cx={132 + dx} cy={96 + dy} rx="9" ry={e.ry} fill="#1B2033" />
              <circle className="eye glint-l" cx={91 + dx} cy={92 + dy} r="3" fill="#fff" />
              <circle className="eye glint-r" cx={135 + dx} cy={92 + dy} r="3" fill="#fff" />
            </g>
            <ellipse cx="72" cy="114" rx="8" ry="5" fill="#FF8A65" opacity="0.5" /><ellipse cx="148" cy="114" rx="8" ry="5" fill="#FF8A65" opacity="0.5" />
            <path className="mouth" d={e.m} stroke="#1B2033" strokeWidth="5" fill="none" strokeLinecap="round" />
          </g>
        </g>
        {cfg.body && (
          <g className="body"><rect x="98" y="158" width="24" height="10" rx="4" fill="#094A40" /><rect x="62" y="166" width="96" height="58" rx="16" fill={`url(#${B})`} /><rect x="74" y="176" width="52" height="10" rx="4" fill="#FFC94D" /><circle cx="82" cy="204" r="6" fill="#EF6C57" /><circle cx="100" cy="204" r="6" fill="#FFC94D" /><rect x="44" y="176" width="20" height="34" rx="10" fill="#0E6B5C" /></g>
        )}
        {cfg.body && (
          <g className="arm">
            <rect x="152" y="170" width="44" height="16" rx="8" fill="#0E6B5C" transform="rotate(-20 160 176)" />
            {cfg.rod && <g className="rod"><line x1="196" y1="164" x2="332" y2="12" stroke="#5B3A1E" strokeWidth="5" strokeLinecap="round" /><circle cx="332" cy="12" r="6" fill="#FFC94D" stroke="#5B3A1E" strokeWidth="2" /></g>}
            <circle cx="198" cy="164" r="12" fill="#E6DBC3" stroke="#094A40" strokeWidth="2" />
          </g>
        )}
      </g>
    </svg>
  );
}

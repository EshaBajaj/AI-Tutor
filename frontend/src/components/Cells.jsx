import { ARRAY } from '../data.js';

/** The practice array with its zero-based indices. Visible throughout the run (spec requirement). */
export default function Cells({ small }) {
  return (
    <div className={`cells${small ? ' cells-small' : ''}`}>
      {ARRAY.map((v, i) => <div className="cell" key={i}><b>{v}</b>{i}</div>)}
    </div>
  );
}

import { useRef, useState } from 'react';

/** The tutor character: its expression (optionally held for a few seconds), talking/nodding and speech bubble. */
export default function useRobot() {
  const [expr, setExprState] = useState('happy');
  const [talking, setTalking] = useState(false);
  const [nodding, setNodding] = useState(false);
  const [bubble, setBubble] = useState(null);
  const exprRef = useRef('happy');
  const hold = useRef(0); // seconds left before the expression relaxes back to "happy"

  const setExpr = (name, holdSecs = 0) => { exprRef.current = name; hold.current = holdSecs; setExprState(name); };
  const say = (text, offer = false) => setBubble(text ? { text, offer } : null);

  return { expr, talking, nodding, bubble, exprRef, hold, setExpr, setTalking, setNodding, say };
}

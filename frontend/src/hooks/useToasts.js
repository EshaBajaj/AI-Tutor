import { useState } from 'react';

const TOAST_MS = 3200;

/** Short status messages that disappear on their own. */
export default function useToasts() {
  const [toasts, setToasts] = useState([]);
  const toast = (t) => {
    const id = Math.random();
    setToasts((x) => [...x, { id, t }]);
    setTimeout(() => setToasts((x) => x.filter((n) => n.id !== id)), TOAST_MS);
  };
  return [toasts, toast];
}

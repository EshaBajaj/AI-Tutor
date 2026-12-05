// Everything stored here stays on this device: it is never sent to the server and never read inside a run.
const KEYS = {
  runs: 'midpoint.runs',
  name: 'midpoint.name',
  learned: 'midpoint.learned',
  turnNotice: 'midpoint.turnNotice',
  outline: 'midpoint.outlineSeen',
};

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback; // storage disabled (private mode, policy)
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage disabled: the app still works, it just forgets */
  }
}

/** Finished runs (label, turns, hints, transcript), newest first, capped at 30. */
export const runStore = {
  get() {
    try {
      return JSON.parse(read(KEYS.runs, '[]'));
    } catch {
      return [];
    }
  },
  set(runs) {
    write(KEYS.runs, JSON.stringify(runs));
  },
};

/** Small learner preferences. The name is a nickname that never leaves the browser. */
export const prefs = {
  name: () => read(KEYS.name, ''),
  setName: (n) => write(KEYS.name, n),
  learned: () => read(KEYS.learned, '') === '1',
  setLearned: () => write(KEYS.learned, '1'),
  turnNoticeSeen: () => read(KEYS.turnNotice, '') === 'seen',
  setTurnNoticeSeen: () => write(KEYS.turnNotice, 'seen'),
  outlineSeen: () => read(KEYS.outline, '') === 'seen',
  setOutlineSeen: () => write(KEYS.outline, 'seen'),
};

const PREFIX = 'tinytanks.';

export function load(key, fallback) {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export const DEFAULT_SETTINGS = {
  difficulty: 'mittel',
  muted: false,
  aimDots: true,
  scale: 1,
  gap: 0,
  margin: 16,
  stickSide: 'left', // side of the two sticks; the fire button goes to the other side
  order: 'move-first', // left-to-right order of the two sticks ('aim-first' swaps them)
};

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...load('settings', {}) };
}

export function saveSettings(s) {
  save('settings', s);
}

export function loadScores() {
  return load('scores', { leicht: [], mittel: [], schwer: [] });
}

export function addScore(diff, entry) {
  const all = loadScores();
  const list = all[diff] || [];
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  all[diff] = list.slice(0, 10);
  save('scores', all);
  return all[diff].findIndex((e) => e === entry || (e.score === entry.score && e.date === entry.date));
}

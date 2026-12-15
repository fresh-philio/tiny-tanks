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
  speed: 'normal',
  controls: 'single', // 'single' = one stick (drive + aim), 'zone' = one stick with aim-only centre, 'fire' = drive stick + aim stick that fires on release
  zone: 0.45, // size of the aim-only centre zone (share of the stick radius) in 'zone' mode
  aim2p: 'follow', // two-player aiming: 'follow' (turret follows driving direction) | 'rotate' (keys turn the turret)
  muted: false,
  aimDots: true,
  scale: 1,
  gap: 0,
  margin: 16,
  stickSide: 'left', // single/zone: stick side (fire button opposite); fire: drive stick side (aim stick opposite)
};

export function loadSettings() {
  const s = { ...DEFAULT_SETTINGS, ...load('settings', {}) };
  if (!['single', 'zone', 'fire'].includes(s.controls)) s.controls = 'single'; // migrates the old 'dual' value
  return s;
}

export function saveSettings(s) {
  save('settings', s);
}

export function loadScores() {
  return load('scores', { leicht: [], mittel: [], schwer: [] });
}

// Insert or update a run's entry (identified by id), keep the top 10, return its rank (0-based) or -1.
export function upsertScore(diff, entry) {
  const all = loadScores();
  const list = all[diff] || [];
  const at = list.findIndex((e) => e.id === entry.id);
  if (at >= 0) list.splice(at, 1);
  if (entry.score > 0) list.push(entry);
  list.sort((a, b) => b.score - a.score);
  all[diff] = list.slice(0, 10);
  save('scores', all);
  return all[diff].findIndex((e) => e.id === entry.id);
}

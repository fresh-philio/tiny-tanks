import { mulberry32, rint, shuffle } from './rng.js';

export const CELL = { EMPTY: 0, SOLID: 1, WOOD: 2, STONE: 3 };

export function levelDims(orientation) {
  return orientation === 'portrait' ? { w: 12, h: 20 } : { w: 20, h: 12 };
}

// Enemy counts per level; a second player adds one more tank.
export function enemyCounts(level, players = 1) {
  return {
    tanks: Math.min(1 + Math.floor(level / 2) + (players > 1 ? 1 : 0), 6),
    turrets: Math.min(Math.floor((level + 1) / 2), 4),
  };
}

// Tank variants available per level; each level cycles through a shuffled pool so types mix.
export function variantPool(level) {
  if (level <= 1) return ['rookie'];
  if (level === 2) return ['rookie', 'standard'];
  if (level === 3) return ['standard', 'rapid', 'rookie'];
  return ['standard', 'rapid', 'heavy', 'rookie'];
}

const TURRET_MIN_DIST = 11;
const TANK_MIN_DIST = 8;

function fill(grid, w, h, sx, sz, passable) {
  const seen = new Uint8Array(w * h);
  const stack = [sz * w + sx];
  seen[sz * w + sx] = 1;
  let count = 0;
  while (stack.length) {
    const k = stack.pop();
    count++;
    const x = k % w;
    const z = (k - x) / w;
    const nb = [
      [x + 1, z],
      [x - 1, z],
      [x, z + 1],
      [x, z - 1],
    ];
    for (const [nx, nz] of nb) {
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const nk = nz * w + nx;
      if (seen[nk] || !passable(grid[nk], nk)) continue;
      seen[nk] = 1;
      stack.push(nk);
    }
  }
  return { seen, count };
}

function pickKind(rng) {
  const r = rng();
  if (r < 0.55) return CELL.SOLID;
  if (r < 0.8) return CELL.WOOD;
  return CELL.STONE;
}

// Returns list of [dx, dz, kind] for a random block piece.
function randomPiece(rng) {
  const horizontal = rng() < 0.5;
  const mk = (len, kindFn) => {
    const cells = [];
    for (let i = 0; i < len; i++) cells.push(horizontal ? [i, 0, kindFn(i)] : [0, i, kindFn(i)]);
    return cells;
  };
  const r = rng();
  if (r < 0.28) {
    const kind = pickKind(rng);
    return [[0, 0, kind]];
  }
  if (r < 0.5) {
    const kind = pickKind(rng);
    return mk(2, () => kind);
  }
  if (r < 0.62) {
    const kind = pickKind(rng);
    return mk(3, () => kind);
  }
  if (r < 0.72) {
    const kind = pickKind(rng);
    return [
      [0, 0, kind],
      [1, 0, kind],
      [0, 1, kind],
      [1, 1, kind],
    ];
  }
  if (r < 0.8) {
    const kind = pickKind(rng);
    return [
      [0, 0, kind],
      [1, 0, kind],
      [0, 1, kind],
    ];
  }
  // wall with breakable gates
  const len = rint(rng, 4, 7);
  const gates = new Set();
  const gateCount = rint(rng, 1, 2);
  for (let g = 0; g < gateCount; g++) gates.add(rint(rng, 1, len - 2));
  const gateKind = rng() < 0.6 ? CELL.WOOD : CELL.STONE;
  return mk(len, (i) => (gates.has(i) ? gateKind : CELL.SOLID));
}

function tryGenerate(rng, w, h, orientation, level, density, kind = 'solo') {
  const two = kind !== 'solo';
  const duel = kind === 'duel';
  const grid = new Uint8Array(w * h);
  const idx = (x, z) => z * w + x;
  const reserved = new Uint8Array(w * h);

  // Player start
  let px;
  let pz;
  if (orientation === 'portrait') {
    px = rint(rng, 2, w - 3);
    pz = h - 2;
  } else {
    const corners = [
      [1, 1],
      [w - 2, 1],
      [1, h - 2],
      [w - 2, h - 2],
    ];
    [px, pz] = corners[rint(rng, 0, 3)];
  }
  // Second player: opposite corner (landscape / duel), same edge on the other side (portrait coop)
  let qx = -1;
  let qz = -1;
  if (two) {
    if (orientation === 'portrait' && !duel) {
      qx = px < w / 2 ? rint(rng, w - 5, w - 3) : rint(rng, 2, 4);
      qz = h - 2;
    } else {
      qx = w - 1 - px;
      qz = h - 1 - pz;
    }
  }
  for (const [sx, sz] of two ? [[px, pz], [qx, qz]] : [[px, pz]]) {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = sx + dx;
        const z = sz + dz;
        if (x >= 0 && z >= 0 && x < w && z < h) reserved[idx(x, z)] = 1;
      }
  }

  // Blocks
  const target = Math.round(w * h * (0.12 + 0.012 * Math.min(level, 8)) * density);
  let placed = 0;
  for (let iter = 0; iter < 400 && placed < target; iter++) {
    const piece = randomPiece(rng);
    const ox = rint(rng, 0, w - 1);
    const oz = rint(rng, 0, h - 1);
    let ok = true;
    for (const [dx, dz] of piece) {
      const x = ox + dx;
      const z = oz + dz;
      if (x >= w || z >= h || grid[idx(x, z)] || reserved[idx(x, z)]) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    for (const [dx, dz, kind] of piece) grid[idx(ox + dx, oz + dz)] = kind;
    placed += piece.length;
  }

  // Duel arenas are point-symmetric so neither side has an advantage.
  if (duel) {
    const N = w * h;
    for (let k = 0; k < N / 2; k++) grid[N - 1 - k] = grid[k];
  }

  // Enemies
  const counts = enemyCounts(level, two ? 2 : 1);
  const tanks = duel ? 0 : counts.tanks;
  const turrets = duel ? 0 : counts.turrets;
  const enemies = [];
  const free = [];
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) if (!grid[idx(x, z)] && !reserved[idx(x, z)]) free.push([x, z]);
  shuffle(rng, free);

  const pool = shuffle(rng, variantPool(level).slice());
  let vi = 0;
  const nextVariant = () => pool[vi++ % pool.length];

  const place = (type, minDist, maxRow) => {
    for (const [x, z] of free) {
      if (maxRow != null && z > maxRow) continue;
      // With two players on opposite corners the arena has no spot that is far from both.
      const md = two ? minDist * (type === 'tank' ? 0.75 : 0.6) : minDist;
      if (Math.hypot(x - px, z - pz) < md) continue;
      if (two && Math.hypot(x - qx, z - qz) < md) continue;
      if (enemies.some((e) => Math.hypot(e.cx - x, e.cz - z) < 2.5)) continue;
      if (type === 'tank') {
        let open = 0;
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = x + dx;
          const nz = z + dz;
          if (nx >= 0 && nz >= 0 && nx < w && nz < h && !grid[idx(nx, nz)]) open++;
        }
        if (open < 2) continue;
      }
      enemies.push({ type, cx: x, cz: z, variant: type === 'tank' ? nextVariant() : null });
      return true;
    }
    return false;
  };

  const portrait = orientation === 'portrait';
  for (let i = 0; i < turrets; i++) if (!place('turret', TURRET_MIN_DIST, portrait ? 7 : null)) return null;
  for (let i = 0; i < tanks; i++) if (!place('tank', TANK_MIN_DIST, portrait ? 9 : null)) return null;

  // Reachability: everything reachable (destructible blocks may be broken, solid never).
  const reach = fill(grid, w, h, px, pz, (v) => v !== CELL.SOLID);
  for (const e of enemies) if (!reach.seen[idx(e.cx, e.cz)]) return null;

  if (two) {
    if (!reach.seen[idx(qx, qz)]) return null;
    if (fill(grid, w, h, qx, qz, (v) => v === CELL.EMPTY).count < 14) return null;
  }

  // Player must not be sealed in a tiny pocket; tanks need room to roam without breaking anything.
  const openPlayer = fill(grid, w, h, px, pz, (v) => v === CELL.EMPTY);
  if (openPlayer.count < 14) return null;
  for (const e of enemies) {
    if (e.type !== 'tank') continue;
    const turretCells = new Set(enemies.filter((o) => o.type === 'turret').map((o) => idx(o.cx, o.cz)));
    const region = fill(grid, w, h, e.cx, e.cz, (v, k) => v === CELL.EMPTY && !turretCells.has(k));
    if (region.count < 16) return null;
  }

  const facing = portrait ? -Math.PI / 2 : Math.atan2(h / 2 - pz, w / 2 - px);
  let player2 = null;
  if (two) {
    const f2 = portrait ? (duel ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(h / 2 - qz, w / 2 - qx);
    player2 = { cx: qx, cz: qz, facing: f2 };
  }
  return { grid, player: { cx: px, cz: pz, facing }, player2, enemies };
}

export function generateLevel({ seed, orientation = 'landscape', level = 1, kind = 'solo' }) {
  const { w, h } = levelDims(orientation);
  let result = null;
  let attempt = 0;
  for (; attempt < 400 && !result; attempt++) {
    const rng = mulberry32((seed ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
    result = tryGenerate(rng, w, h, orientation, level, 1, kind);
  }
  // Fallback: sparse arena (practically always succeeds)
  for (let k = 0; k < 100 && !result; k++, attempt++) {
    const rng = mulberry32((seed ^ Math.imul(attempt + 1, 0x85ebca6b)) >>> 0);
    result = tryGenerate(rng, w, h, orientation, level, 0.3, kind);
  }
  if (!result) throw new Error('Level generation failed for seed ' + seed);

  const sr = mulberry32((seed ^ 0x51ed270b) >>> 0);
  const styles = new Uint8Array(w * h);
  for (let i = 0; i < styles.length; i++) styles[i] = Math.floor(sr() * 256);
  if (kind === 'duel') for (let k = 0; k < styles.length / 2; k++) styles[styles.length - 1 - k] = styles[k];

  return { seed, orientation, level, kind, w, h, attempt, styles, ...result };
}

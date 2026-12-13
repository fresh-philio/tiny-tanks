import { angleDiff, rotateToward } from './math.js';
import { moveBullet } from './bullet.js';
import { TANK, BULLET } from './config.js';

const DANGER = TANK.radius + BULLET.radius + 0.2;

export function makeBrain(kind, rng) {
  if (kind === 'turret') return { seen: 0, scanDir: rng() < 0.5 ? -1 : 1 };
  return {
    seen: 0,
    path: [],
    pi: 0,
    mode: 'wander',
    modeTimer: 0,
    stuckT: 0,
    lx: 0,
    lz: 0,
    dodgeDir: null,
    dodgeUntil: 0,
    evalTimer: Math.random() * 0.1,
    threat: {},
  };
}

export function scanTurret(e, dt) {
  e.turret += e.brain.scanDir * 0.65 * dt;
}

export function updateTurret(w, e, dt) {
  const d = w.diff;
  const P = w.player;
  const b = e.brain;
  let los = false;
  if (P.alive && w.outcome !== 'won') {
    const dist = Math.hypot(P.x - e.x, P.z - e.z);
    los = dist <= d.turretRange && w.hasLOS(e.x, e.z, P.x, P.z);
  }
  if (los) {
    b.seen += dt;
    const t = Math.atan2(P.z - e.z, P.x - e.x);
    e.turret = rotateToward(e.turret, t, d.turretRate * dt);
    if (b.seen >= d.reaction && Math.abs(angleDiff(e.turret, t)) < 0.09) w.tryFire(e);
  } else {
    b.seen = Math.max(0, b.seen - dt * 2);
    scanTurret(e, dt);
  }
}

// Predict paths of the player's bullets (including bounces up to the difficulty's depth).
export function predictBullets(w) {
  const d = w.diff;
  const out = [];
  const tmp = {};
  for (const b of w.bullets) {
    if (!b.alive) continue;
    const sim = { x: b.x, z: b.z, vx: b.vx, vz: b.vz };
    const maxBounce = Math.min(d.bounceDepth, 3 - b.bounces);
    let bounces = 0;
    const pts = [];
    const h = 0.02;
    let step = 0;
    while (step * h < d.horizon) {
      const r = moveBullet(w, sim, h, tmp);
      if (r === 2) break;
      if (r === 1) {
        bounces++;
        if (bounces > maxBounce) break;
      }
      step++;
      if (step % 2 === 0) pts.push({ x: sim.x, z: sim.z, t: step * h });
    }
    out.push({ id: b.id, owner: b.owner, bounces: b.bounces, pts });
  }
  return out;
}

function evaluateDodge(w, e, b, dt) {
  const d = e.p;
  if (d.dodgeChance <= 0) return;
  // Ignore the tank's own fresh bullets (they move away from it).
  const preds = w.predicted.filter((p) => !(p.owner === e.id && p.bounces === 0));
  const seenNow = {};
  let threatened = false;
  for (const p of preds) {
    let hit = false;
    for (const pt of p.pts) {
      if (Math.hypot(pt.x - e.x, pt.z - e.z) < DANGER) {
        hit = true;
        break;
      }
    }
    if (hit) {
      seenNow[p.id] = true;
      if (!(p.id in b.threat)) b.threat[p.id] = { t: 0, react: w.rng() < d.dodgeChance };
      b.threat[p.id].t += dt;
      if (b.threat[p.id].react && b.threat[p.id].t >= d.reaction) threatened = true;
    }
  }
  for (const id in b.threat) if (!seenNow[id]) delete b.threat[id];
  if (!threatened) return;

  const speed = d.tankSpeed * w.speedMul * 1.1;
  let best = null;
  let bestScore = -1;
  let stayScore = 0;
  for (let k = 0; k < 9; k++) {
    let dx = 0;
    let dz = 0;
    if (k < 8) {
      const a = (k * Math.PI) / 4;
      dx = Math.cos(a);
      dz = Math.sin(a);
    }
    let maxD = 0;
    if (k < 8) {
      for (let s = 0.1; s <= 2.2; s += 0.1) {
        if (w.blockedAt(e, e.x + dx * s, e.z + dz * s)) break;
        maxD = s;
      }
    }
    let minD = Infinity;
    for (const p of preds) {
      for (const pt of p.pts) {
        const dist = Math.min(speed * pt.t, maxD);
        const qx = e.x + dx * dist;
        const qz = e.z + dz * dist;
        const dd = Math.hypot(pt.x - qx, pt.z - qz);
        if (dd < minD) minD = dd;
      }
    }
    if (k === 8) stayScore = minD;
    if (minD > bestScore) {
      bestScore = minD;
      best = k < 8 ? { x: dx, z: dz } : null;
    }
  }
  if (best && bestScore > stayScore + 0.05) {
    b.dodgeDir = best;
    b.dodgeUntil = w.clock + 0.35;
  }
}

function chooseTarget(w, e, b, hunting) {
  const ci = Math.floor(e.x);
  const cj = Math.floor(e.z);
  const bfs = w.bfs(ci, cj);
  b.pi = 0;
  b.path = [];
  if (hunting && w.rng() < 0.45) {
    const pc = Math.floor(w.player.x);
    const pj = Math.floor(w.player.z);
    const path = w.pathFromBfs(bfs, pc, pj);
    if (path && path.length) {
      b.path = path;
      b.mode = 'hunt';
      b.modeTimer = 5;
      return;
    }
  }
  const cands = [];
  for (let k = 0; k < bfs.dist.length; k++) {
    const dd = bfs.dist[k];
    if (dd >= 3 && dd <= 12) cands.push(k);
  }
  b.mode = 'wander';
  b.modeTimer = 4 + w.rng() * 4;
  if (!cands.length) return;
  const k = cands[Math.floor(w.rng() * cands.length)];
  const path = w.pathFromBfs(bfs, k % w.w, Math.floor(k / w.w));
  if (path) b.path = path;
}

export function updateTank(w, e, dt) {
  const d = e.p;
  const P = w.player;
  const b = e.brain;
  const hunting = P.alive && w.outcome !== 'won';

  // Aim & shoot
  let los = false;
  let ang = 0;
  if (hunting) {
    const dist = Math.hypot(P.x - e.x, P.z - e.z);
    los = dist <= 14 && w.hasLOS(e.x, e.z, P.x, P.z);
    ang = Math.atan2(P.z - e.z, P.x - e.x);
  }
  if (los) {
    b.seen += dt;
    e.turret = rotateToward(e.turret, ang, d.aimRate * dt);
    if (b.seen >= d.reaction && Math.abs(angleDiff(e.turret, ang)) < 0.08) w.tryFire(e);
  } else {
    b.seen = Math.max(0, b.seen - dt * 2);
    e.turret = rotateToward(e.turret, e.hull, d.aimRate * 0.5 * dt);
  }

  // Dodge
  b.evalTimer -= dt;
  if (b.evalTimer <= 0) {
    b.evalTimer = 0.1;
    evaluateDodge(w, e, b, 0.1);
  }
  if (b.dodgeDir && w.clock < b.dodgeUntil) {
    w.drive(e, b.dodgeDir.x, b.dodgeDir.z, d.tankSpeed * 1.1, dt, TANK.hullTurn * 1.4, true);
    return;
  }
  b.dodgeDir = null;

  // Navigation
  b.modeTimer -= dt;
  b.stuckT += dt;
  if (b.stuckT >= 1) {
    const moved = Math.hypot(e.x - b.lx, e.z - b.lz);
    b.stuckT = 0;
    b.lx = e.x;
    b.lz = e.z;
    if (moved < 0.25) b.modeTimer = 0;
  }
  if (b.mode === 'hunt' && hunting && Math.hypot(P.x - e.x, P.z - e.z) < 4.5) b.modeTimer = 0;
  if (b.modeTimer <= 0 || b.pi >= b.path.length) chooseTarget(w, e, b, hunting);
  if (b.pi < b.path.length) {
    const wp = b.path[b.pi];
    const dx = wp.x - e.x;
    const dz = wp.z - e.z;
    if (Math.hypot(dx, dz) < 0.22) b.pi++;
    else w.drive(e, dx, dz, d.tankSpeed, dt, TANK.hullTurn, false);
  }
}

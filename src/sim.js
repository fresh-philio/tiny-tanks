import { CELL } from './level.js';
import { PLAYER, TANK, TURRET, BULLET, DAMAGE, DIFFICULTIES, VARIANTS, SPEED_OPTIONS, START_DELAY } from './config.js';
import { angleDiff, rotateToward } from './math.js';
import { mulberry32 } from './rng.js';
import { moveBullet } from './bullet.js';
import { makeBrain, updateTank, updateTurret, scanTurret, predictBullets } from './ai.js';

export class World {
  constructor(level, difficultyKey = 'mittel', { idle = false, speed = 'normal', kind = 'solo' } = {}) {
    this.level = level;
    this.w = level.w;
    this.h = level.h;
    this.grid = Uint8Array.from(level.grid);
    this.blockHp = new Uint8Array(this.w * this.h);
    for (let i = 0; i < this.grid.length; i++) {
      this.blockHp[i] = this.grid[i] === CELL.WOOD ? 1 : this.grid[i] === CELL.STONE ? 2 : 0;
    }
    this.diffKey = difficultyKey;
    this.diff = DIFFICULTIES[difficultyKey];
    this.idle = idle;
    this.kind = kind; // 'solo' | 'coop' | 'duel'
    this.speedMul = (SPEED_OPTIONS[speed] || SPEED_OPTIONS.normal).mul;
    this.entities = [];
    this.bullets = [];
    this.events = [];
    this.nextId = 1;
    this.clock = 0;
    this.startDelay = idle ? 0 : START_DELAY;
    this.state = 'playing';
    this.outcome = null;
    this.endTimer = 0;
    this.stats = { hits: 0, kills: 0, time: 0 };
    this.rng = mulberry32((level.seed ^ 0xa5a5a5a5) >>> 0);
    this.predicted = [];
    this.predTimer = 0;

    const pl = level.player;
    this.player = this.spawn('player', pl.cx + 0.5, pl.cz + 0.5, pl.facing, 0, null, kind === 'solo' ? 0 : 1);
    this.players = [this.player];
    if (kind !== 'solo' && level.player2) {
      const p2 = level.player2;
      this.players.push(this.spawn('player', p2.cx + 0.5, p2.cz + 0.5, p2.facing, 0, null, 2));
    }
    let ci = 0;
    for (const en of level.enemies) {
      this.spawn(en.type, en.cx + 0.5, en.cz + 0.5, this.rng() * Math.PI * 2, ci++, en.variant);
    }
  }

  // Per-tank parameters: difficulty base values scaled by the variant.
  paramsFor(variantKey) {
    const d = this.diff;
    const v = VARIANTS[variantKey] || VARIANTS.standard;
    return {
      ...d,
      variant: variantKey,
      tankSpeed: d.tankSpeed * v.speed,
      fireCd: d.fireCd * v.cd,
      bulletSpeed: d.bulletSpeed * v.bs,
      maxBullets: v.bullets == null ? d.maxBullets : v.bullets,
      dodgeChance: Math.min(1, d.dodgeChance * v.dodge),
      reaction: d.reaction * v.react,
      aimRate: d.aimRate * v.aim,
      bullet: v.bullet || null,
    };
  }

  spawn(kind, x, z, facing, colorIdx, variant = null, pn = 0) {
    const isTurret = kind === 'turret';
    const e = {
      id: this.nextId++,
      kind,
      // In a duel the second player is on his own team, so players' bullets hit each other.
      team: kind === 'player' ? (pn === 2 && this.kind === 'duel' ? 'p2' : 'player') : 'enemy',
      pn,
      x,
      z,
      hull: facing,
      turret: facing,
      hp: kind === 'player' ? PLAYER.hp : isTurret ? TURRET.hp : TANK.hp,
      maxHp: kind === 'player' ? PLAYER.hp : isTurret ? TURRET.hp : TANK.hp,
      radius: kind === 'player' ? PLAYER.radius : isTurret ? TURRET.radius : TANK.radius,
      cooldown: 0,
      alive: true,
      flash: 0,
      trav: 0,
      colorIdx,
      variant: kind === 'tank' ? variant || 'standard' : null,
      p: kind === 'tank' ? this.paramsFor(variant || 'standard') : kind === 'turret' ? this.diff : null,
      brain: kind === 'player' ? null : makeBrain(kind, this.rng),
    };
    this.entities.push(e);
    return e;
  }

  // Nearest living player for CPU tanks (players in line of sight are preferred).
  targetFor(e) {
    if (this.outcome === 'won') return null;
    let best = null;
    let bk = Infinity;
    for (const p of this.players) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - e.x, p.z - e.z);
      const k = d + (this.hasLOS(e.x, e.z, p.x, p.z) ? 0 : 100);
      if (k < bk) {
        bk = k;
        best = p;
      }
    }
    return best;
  }

  // ---- grid helpers ----
  cellValue(i, j) {
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return CELL.SOLID;
    return this.grid[j * this.w + i];
  }

  isSolid(i, j) {
    return this.cellValue(i, j) !== CELL.EMPTY;
  }

  hasLOS(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    const n = Math.ceil(dist / 0.1);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (this.isSolid(Math.floor(ax + dx * t), Math.floor(az + dz * t))) return false;
    }
    return true;
  }

  enemies() {
    return this.entities.filter((e) => e.team === 'enemy' && e.alive);
  }

  // ---- pathfinding (cells that are empty and not occupied by a turret) ----
  bfs(sx, sz) {
    const { w, h } = this;
    const dist = new Int16Array(w * h).fill(-1);
    const prev = new Int16Array(w * h).fill(-1);
    const blocked = new Uint8Array(w * h);
    for (let i = 0; i < blocked.length; i++) blocked[i] = this.grid[i] !== CELL.EMPTY ? 1 : 0;
    for (const e of this.entities) {
      if (e.kind === 'turret' && e.alive) blocked[Math.floor(e.z) * w + Math.floor(e.x)] = 1;
    }
    if (sx < 0 || sz < 0 || sx >= w || sz >= h) return { dist, prev };
    const queue = [sz * w + sx];
    dist[queue[0]] = 0;
    for (let qi = 0; qi < queue.length; qi++) {
      const k = queue[qi];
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
        if (dist[nk] !== -1) continue;
        // allow the target cell even if it is the player's (empty) cell; blocked cells never
        if (blocked[nk]) continue;
        dist[nk] = dist[k] + 1;
        prev[nk] = k;
        queue.push(nk);
      }
    }
    return { dist, prev };
  }

  pathFromBfs(bfs, tx, tz) {
    const { w } = this;
    let k = tz * w + tx;
    if (tx < 0 || tz < 0 || tx >= w || tz >= this.h || bfs.dist[k] < 0) return null;
    const path = [];
    while (bfs.dist[k] > 0) {
      path.push({ x: (k % w) + 0.5, z: Math.floor(k / w) + 0.5 });
      k = bfs.prev[k];
    }
    path.reverse();
    return path;
  }

  // ---- collision ----
  blockedAt(e, x, z) {
    const r = e.radius;
    const i0 = Math.floor(x - r);
    const i1 = Math.floor(x + r);
    const j0 = Math.floor(z - r);
    const j1 = Math.floor(z + r);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (!this.isSolid(i, j)) continue;
        const cx = Math.max(i, Math.min(x, i + 1));
        const cz = Math.max(j, Math.min(z, j + 1));
        const dx = x - cx;
        const dz = z - cz;
        if (dx * dx + dz * dz < r * r) return true;
      }
    }
    for (const o of this.entities) {
      if (o === e || !o.alive) continue;
      const rr = e.radius + o.radius;
      const d2 = (x - o.x) * (x - o.x) + (z - o.z) * (z - o.z);
      if (d2 < rr * rr) {
        const cur = (e.x - o.x) * (e.x - o.x) + (e.z - o.z) * (e.z - o.z);
        if (d2 < cur) return true;
      }
    }
    return false;
  }

  moveEntity(e, dx, dz) {
    const ox = e.x;
    const oz = e.z;
    if (dx !== 0 && !this.blockedAt(e, e.x + dx, e.z)) e.x += dx;
    if (dz !== 0 && !this.blockedAt(e, e.x, e.z + dz)) e.z += dz;
    return Math.hypot(e.x - ox, e.z - oz);
  }

  drive(e, dx, dz, speed, dt, turn, allowReverse = false) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return 0;
    let target = Math.atan2(dz, dx);
    let dir = 1;
    if (allowReverse && Math.abs(angleDiff(e.hull, target)) > Math.PI * 0.6) {
      target += Math.PI;
      dir = -1;
    }
    e.hull = rotateToward(e.hull, target, turn * dt);
    const f = Math.max(0, Math.cos(angleDiff(e.hull, target)));
    const sp = speed * this.speedMul * f * (dir < 0 ? 0.75 : 1) * dt * dir;
    const moved = this.moveEntity(e, Math.cos(e.hull) * sp, Math.sin(e.hull) * sp);
    e.trav += moved;
    if (e.trav > 0.34) {
      e.trav -= 0.34;
      this.events.push({ type: 'click', x: e.x, z: e.z, team: e.team });
    }
    return moved;
  }

  // ---- shooting ----
  tryFire(e) {
    const isP = e.kind === 'player';
    if (e.cooldown > 0 || !e.alive) return false;
    const prm = isP ? null : e.p || this.diff;
    const maxB = isP ? PLAYER.maxBullets : prm.maxBullets;
    let n = 0;
    for (const b of this.bullets) if (b.alive && b.owner === e.id) n++;
    if (n >= maxB) return false;
    const speed = isP ? PLAYER.bulletSpeed : prm.bulletSpeed;
    const heavy = isP ? null : prm.bullet;
    const dx = Math.cos(e.turret);
    const dz = Math.sin(e.turret);
    let off = 0.45;
    if (this.isSolid(Math.floor(e.x + dx * off), Math.floor(e.z + dz * off))) off = 0.25;
    this.bullets.push({
      id: this.nextId++,
      owner: e.id,
      team: e.team,
      x: e.x + dx * off,
      z: e.z + dz * off,
      vx: dx * speed,
      vz: dz * speed,
      speed,
      r: heavy ? heavy.radius : BULLET.radius,
      dmg: heavy ? heavy.dmg : 1,
      blockDmg: heavy ? heavy.blockDmg : 1,
      pn: e.pn,
      bounces: 0,
      age: 0,
      alive: true,
    });
    e.cooldown = isP ? PLAYER.cooldown : prm.fireCd;
    this.events.push({ type: 'shot', x: e.x + dx * 0.5, z: e.z + dz * 0.5, team: e.team, heavy: !!heavy });
    return true;
  }

  damageBlock(i, j, amount = 1) {
    const k = j * this.w + i;
    this.blockHp[k] -= amount;
    if (this.blockHp[k] <= 0) {
      const kind = this.grid[k];
      this.grid[k] = CELL.EMPTY;
      this.events.push({ type: 'blockBreak', i, j, kind });
    } else {
      this.events.push({ type: 'blockDamage', i, j, kind: this.grid[k] });
    }
  }

  hitEntity(e, b) {
    let dmg = 1;
    let side = 'turret';
    if (e.kind !== 'turret') {
      const dot = (b.vx * Math.cos(e.hull) + b.vz * Math.sin(e.hull)) / b.speed;
      if (dot < -Math.SQRT1_2) {
        dmg = DAMAGE.front;
        side = 'front';
      } else if (dot > Math.SQRT1_2) {
        dmg = DAMAGE.rear;
        side = 'rear';
      } else {
        dmg = DAMAGE.side;
        side = 'side';
      }
    }
    if (e.kind !== 'turret') dmg *= b.dmg || 1;
    else dmg = Math.min(e.hp, dmg * (b.dmg || 1));
    e.hp = Math.max(0, e.hp - dmg);
    e.flash = 0.18;
    if (b.team === 'player' && e.team === 'enemy') this.stats.hits++;
    this.events.push({ type: 'hit', id: e.id, x: e.x, z: e.z, dmg, side, team: e.team, hp: e.hp, pn: e.pn });
    if (e.hp <= 0) {
      e.alive = false;
      if (e.team === 'enemy') this.stats.kills++;
      this.events.push({ type: 'kill', id: e.id, kind: e.kind, x: e.x, z: e.z, team: e.team, colorIdx: e.colorIdx, variant: e.variant, pn: e.pn });
    }
  }

  stepBullets(dt) {
    const out = {};
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.age += dt;
      const n = Math.max(1, Math.ceil((b.speed * dt) / 0.08));
      const h = dt / n;
      for (let s = 0; s < n && b.alive; s++) {
        const r = moveBullet(this, b, h, out);
        if (r === 1) {
          if (b.bounces >= BULLET.maxBounces) {
            b.alive = false;
            this.events.push({ type: 'pling', x: b.x, z: b.z, final: true });
          } else {
            b.bounces++;
            this.events.push({ type: 'pling', x: b.x, z: b.z, final: false });
          }
          continue;
        }
        if (r === 2) {
          b.alive = false;
          this.damageBlock(out.i, out.j, b.blockDmg || 1);
          continue;
        }
        for (const e of this.entities) {
          if (!e.alive) continue;
          if (e.kind === 'player' && this.outcome === 'won') continue;
          // Co-op: no friendly fire between the two human players (own bounces still hurt).
          if (this.kind === 'coop' && b.team === 'player' && e.kind === 'player' && e.id !== b.owner) continue;
          // A shooter is only vulnerable to its own bullets after the first bounce.
          if (e.id === b.owner && (b.bounces < 1 || b.age < 0.15)) continue;
          const rr = e.radius + b.r;
          const dx = b.x - e.x;
          const dz = b.z - e.z;
          if (dx * dx + dz * dz < rr * rr) {
            b.alive = false;
            this.hitEntity(e, b);
            break;
          }
        }
      }
    }
    // bullet vs bullet (opposing teams)
    for (let i = 0; i < this.bullets.length; i++) {
      const a = this.bullets[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.bullets.length; j++) {
        const c = this.bullets[j];
        if (!c.alive || a.team === c.team) continue;
        if ((a.x - c.x) ** 2 + (a.z - c.z) ** 2 < 0.2 * 0.2) {
          a.alive = false;
          c.alive = false;
          this.events.push({ type: 'clash', x: (a.x + c.x) / 2, z: (a.z + c.z) / 2 });
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.alive);
  }

  // ---- main step ----
  // input: one object (solo) or an array with one object per player.
  step(dt, input = {}) {
    if (this.state !== 'playing') return;
    this.clock += dt;
    const inputs = Array.isArray(input) ? input : [input];
    const active = this.startDelay <= 0;
    if (!active) this.startDelay -= dt;
    else if (!this.idle && !this.outcome) this.stats.time += dt;

    for (const e of this.entities) {
      if (e.cooldown > 0) e.cooldown -= dt;
      if (e.flash > 0) e.flash -= dt;
    }

    if (this.idle) {
      for (const e of this.entities) if (e.kind === 'turret') scanTurret(e, dt);
      return;
    }

    this.players.forEach((P, i) => {
      const inp = inputs[i] || {};
      if (!P.alive) return;
      if (inp.moveX || inp.moveZ) this.drive(P, inp.moveX, inp.moveZ, PLAYER.speed, dt, PLAYER.hullTurn);
      if (inp.aimAngle != null) P.turret = inp.aimAngle;
      if (inp.turretTurn) P.turret += inp.turretTurn * PLAYER.turretTurn * dt;
      if (inp.fire) this.tryFire(P);
    });

    if (active) {
      for (const e of this.entities) {
        if (!e.alive || e.kind === 'player') continue;
        if (e.kind === 'turret') updateTurret(this, e, dt);
        else updateTank(this, e, dt);
      }
    }

    this.predTimer -= dt;
    if (this.predTimer <= 0) {
      this.predTimer = 0.1;
      this.predicted = predictBullets(this);
    }

    this.stepBullets(dt);
    this.entities = this.entities.filter((e) => e.alive);

    if (!this.outcome) {
      const alive = this.players.filter((p) => p.alive);
      if (this.kind === 'duel') {
        if (alive.length <= 1) {
          this.outcome = alive.length === 0 ? 'draw' : alive[0] === this.players[0] ? 'p1win' : 'p2win';
          this.endTimer = 1.1;
        }
      } else if (alive.length === 0) {
        this.outcome = 'lost';
        this.endTimer = 1.0;
      } else if (this.enemies().length === 0) {
        this.outcome = 'won';
        this.endTimer = 0.9;
      }
    } else {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.state = this.outcome;
        this.events.push({ type: this.outcome });
      }
    }
  }
}

// Full score for a cleared level.
export function levelScore(stats, heartsLeft) {
  const timeBonus = Math.max(0, Math.round(90 - stats.time)) * 5;
  return stats.kills * 100 + stats.hits * 50 + heartsLeft * 100 + timeBonus;
}

// Points for an unfinished level (hits and kills only).
export function partialScore(stats) {
  return stats.kills * 100 + stats.hits * 50;
}

import assert from 'node:assert/strict';
import { generateLevel, CELL, variantPool } from '../src/level.js';
import { World, partialScore, levelScore } from '../src/sim.js';
import { VARIANTS } from '../src/config.js';

// --- variants per level
for (let level = 1; level <= 8; level++) {
  for (let seed = 1; seed <= 30; seed++) {
    const lv = generateLevel({ seed, orientation: 'landscape', level });
    const pool = variantPool(level);
    for (const e of lv.enemies) {
      if (e.type === 'tank') assert.ok(pool.includes(e.variant), `variant ${e.variant} allowed on L${level}`);
      else assert.equal(e.variant, null);
    }
  }
}

function emptyWorld(diff = 'mittel') {
  const lv = generateLevel({ seed: 7, orientation: 'landscape', level: 4 });
  lv.grid.fill(CELL.EMPTY);
  lv.enemies = [
    { type: 'tank', cx: 8, cz: 5, variant: 'standard' },
    { type: 'tank', cx: 12, cz: 5, variant: 'heavy' },
  ];
  lv.player = { cx: 1, cz: 10, facing: 0 };
  const w = new World(lv, diff, { speed: 'normal' });
  w.startDelay = 0;
  return w;
}

// --- friendly fire: bullet of enemy A hits enemy B
{
  const w = emptyWorld();
  const [a, b] = w.entities.filter((e) => e.team === 'enemy');
  a.x = 4.5; a.z = 5.5; b.x = 9.5; b.z = 5.5;
  b.hull = Math.PI; // facing the shooter => front hit
  a.turret = 0;
  assert.ok(w.tryFire(a), 'enemy fires');
  const before = b.hp;
  for (let i = 0; i < 120; i++) w.stepBullets(1 / 60);
  assert.ok(b.hp < before, 'enemy bullet damages other enemy (friendly fire)');
}

// --- shooter safe from own fresh bullet, hit by own bounced bullet
{
  const w = emptyWorld();
  const a = w.entities.filter((e) => e.team === 'enemy')[0];
  a.x = 2.5; a.z = 5.5; a.turret = Math.PI; // shoot at the left wall, bullet comes back
  w.entities.filter((e) => e !== a && e.team === 'enemy').forEach((e) => { e.x = 15.5; e.z = 1.5; });
  w.tryFire(a);
  const hp = a.hp;
  for (let i = 0; i < 240; i++) w.stepBullets(1 / 60);
  assert.ok(a.hp < hp, 'own bounced bullet hits the shooter');
}

// --- heavy bullet: bigger, destroys stone in one hit
{
  const w = emptyWorld();
  const heavy = w.entities.find((e) => e.variant === 'heavy');
  heavy.x = 4.5; heavy.z = 5.5; heavy.turret = 0;
  w.grid[5 * w.w + 8] = CELL.STONE;
  w.blockHp[5 * w.w + 8] = 2;
  w.entities.filter((e) => e !== heavy && e.team === 'enemy').forEach((e) => { e.x = 15.5; e.z = 1.5; });
  w.tryFire(heavy);
  const b = w.bullets[0];
  assert.ok(b.r > 0.12 && b.dmg === 2 && b.blockDmg === 2, 'heavy bullet properties');
  for (let i = 0; i < 120; i++) w.stepBullets(1 / 60);
  assert.equal(w.grid[5 * w.w + 8], CELL.EMPTY, 'stone destroyed in one heavy hit');
}

// --- normal bullet needs 2 hits on stone
{
  const w = emptyWorld();
  const std = w.entities.find((e) => e.variant === 'standard');
  std.x = 4.5; std.z = 5.5; std.turret = 0;
  w.entities.filter((e) => e !== std && e.team === 'enemy').forEach((e) => { e.x = 15.5; e.z = 1.5; });
  w.grid[5 * w.w + 8] = CELL.STONE;
  w.blockHp[5 * w.w + 8] = 2;
  w.tryFire(std);
  for (let i = 0; i < 120; i++) w.stepBullets(1 / 60);
  assert.equal(w.grid[5 * w.w + 8], CELL.STONE, 'stone survives first hit');
}

// --- speed setting scales driving
{
  const speeds = {};
  for (const sp of ['langsam', 'normal', 'schnell']) {
    const lv = generateLevel({ seed: 3, orientation: 'landscape', level: 1 });
    lv.grid.fill(CELL.EMPTY);
    const w = new World(lv, 'mittel', { speed: sp });
    const p = w.player;
    p.x = 5; p.z = 5; w.moveEntity(p, 0, 0);
    const x0 = p.x;
    for (let i = 0; i < 60; i++) w.drive(p, 1, 0, 2.4, 1 / 60, 20);
    speeds[sp] = p.x - x0;
  }
  assert.ok(speeds.langsam < speeds.normal && speeds.normal < speeds.schnell, 'speed option scales movement ' + JSON.stringify(speeds));
}

// --- scoring
assert.equal(partialScore({ kills: 1, hits: 3 }), 250);
assert.ok(levelScore({ kills: 2, hits: 5, time: 30 }, 4) > partialScore({ kills: 2, hits: 5 }));

// --- highscore upsert (fake localStorage)
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
const { upsertScore, loadScores } = await import('../src/storage.js');
assert.equal(upsertScore('mittel', { id: 1, score: 100, level: 1, date: 1 }), 0);
assert.equal(upsertScore('mittel', { id: 2, score: 300, level: 2, date: 2 }), 0);
assert.equal(upsertScore('mittel', { id: 1, score: 500, level: 3, date: 3 }), 0, 'same run updated in place');
const list = loadScores().mittel;
assert.equal(list.length, 2);
assert.deepEqual(list.map((e) => e.score), [500, 300]);
assert.equal(upsertScore('mittel', { id: 9, score: 0, level: 1, date: 9 }), -1, 'zero score not stored');
for (let i = 0; i < 15; i++) upsertScore('leicht', { id: 100 + i, score: 10 + i, level: 1, date: i });
assert.equal(loadScores().leicht.length, 10, 'top 10 only');

console.log('rules tests ok');

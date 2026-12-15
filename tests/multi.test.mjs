import assert from 'node:assert/strict';
import { generateLevel, CELL } from '../src/level.js';
import { World } from '../src/sim.js';

// --- generator: 2 starts, reachable, duel arenas point-symmetric and enemy-free
for (const kind of ['coop', 'duel']) {
  for (const orientation of ['landscape', 'portrait']) {
    for (let level = 1; level <= 8; level++) {
      for (let seed = 1; seed <= 60; seed++) {
        const lv = generateLevel({ seed, orientation, level, kind });
        const { w, h, grid } = lv;
        assert.ok(lv.player2, 'second start exists');
        const a = lv.player;
        const b = lv.player2;
        assert.notDeepEqual([a.cx, a.cz], [b.cx, b.cz]);
        assert.equal(grid[a.cz * w + a.cx], CELL.EMPTY);
        assert.equal(grid[b.cz * w + b.cx], CELL.EMPTY);
        // P2 reachable from P1 (destructible blocks passable)
        const seen = new Uint8Array(w * h);
        const st = [a.cz * w + a.cx];
        seen[st[0]] = 1;
        while (st.length) {
          const k = st.pop();
          const x = k % w;
          const z = (k - x) / w;
          for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const nk = nz * w + nx;
            if (seen[nk] || grid[nk] === CELL.SOLID) continue;
            seen[nk] = 1;
            st.push(nk);
          }
        }
        assert.ok(seen[b.cz * w + b.cx], `P2 reachable (${kind} ${orientation} L${level} s${seed})`);
        if (kind === 'duel') {
          assert.equal(lv.enemies.length, 0, 'no enemies in duel');
          const N = w * h;
          for (let k = 0; k < N; k++) assert.equal(grid[k], grid[N - 1 - k], 'point symmetric');
          assert.deepEqual([b.cx, b.cz], [w - 1 - a.cx, h - 1 - a.cz]);
        } else {
          for (const e of lv.enemies) {
            assert.ok(seen[e.cz * w + e.cx], 'enemy reachable');
            assert.equal(grid[e.cz * w + e.cx], CELL.EMPTY);
          }
          assert.ok(lv.enemies.length >= 2, 'coop has enemies');
        }
      }
    }
  }
}

function arena(kind) {
  const lv = generateLevel({ seed: 5, orientation: 'landscape', level: 1, kind });
  lv.grid.fill(CELL.EMPTY);
  lv.enemies = [];
  lv.player = { cx: 2, cz: 5, facing: 0 };
  lv.player2 = { cx: 12, cz: 5, facing: Math.PI };
  const w = new World(lv, 'mittel', { kind });
  w.startDelay = 0;
  return w;
}

// --- two players get inputs independently
{
  const w = arena('coop');
  const [p1, p2] = w.players;
  const x1 = p1.x;
  const x2 = p2.x;
  for (let i = 0; i < 60; i++) w.step(1 / 60, [{ moveX: 1, moveZ: 0 }, { moveX: 0, moveZ: 0 }]);
  assert.ok(p1.x > x1 + 0.5, 'P1 moved by its own input');
  assert.equal(p2.x, x2, 'P2 untouched');
  assert.equal(p1.pn, 1);
  assert.equal(p2.pn, 2);
  assert.equal(p1.team, 'player');
  assert.equal(p2.team, 'player', 'coop: same team');
}

// --- turret rotation keys
{
  const w = arena('coop');
  const p = w.players[1];
  const t0 = p.turret;
  for (let i = 0; i < 30; i++) w.step(1 / 60, [{}, { turretTurn: 1 }]);
  assert.ok(Math.abs(p.turret - t0) > 1, 'turret rotated by key input');
}

// --- coop: partner bullets pass through, no friendly fire
{
  const w = arena('coop');
  const [p1, p2] = w.players;
  p1.turret = 0;
  w.tryFire(p1);
  const hp = p2.hp;
  for (let i = 0; i < 160; i++) w.stepBullets(1 / 60);
  assert.equal(p2.hp, hp, 'partner not hurt in co-op');
}

// --- duel: players hurt each other, round ends with a winner
{
  const w = arena('duel');
  const [p1, p2] = w.players;
  assert.equal(p2.team, 'p2');
  p1.turret = 0;
  p2.hull = 0; // facing away from P1 => rear hit (3 hearts)
  w.tryFire(p1);
  for (let i = 0; i < 160; i++) w.stepBullets(1 / 60);
  assert.equal(p2.hp, 3, 'rear hit costs 3 hearts');
  w.tryFire((p1.cooldown = 0, p1));
  for (let i = 0; i < 160; i++) w.stepBullets(1 / 60);
  assert.equal(p2.alive, false);
  for (let i = 0; i < 200 && w.state === 'playing'; i++) w.step(1 / 60, [{}, {}]);
  assert.equal(w.outcome, 'p1win');
  assert.ok(w.events.some((e) => e.type === 'p1win'));
}

// --- duel: mutual kill in the same step is a draw
{
  const w = arena('duel');
  w.players.forEach((p) => { p.hp = 0; p.alive = false; });
  w.step(1 / 60, [{}, {}]);
  assert.equal(w.outcome, 'draw');
}

// --- duel: bullets of the two players collide
{
  const w = arena('duel');
  const [p1, p2] = w.players;
  p1.turret = 0;
  p2.turret = Math.PI;
  w.tryFire(p1);
  w.tryFire(p2);
  for (let i = 0; i < 90; i++) w.stepBullets(1 / 60);
  assert.equal(w.bullets.length, 0, 'bullets cancel out');
  assert.equal(p1.hp, 6);
  assert.equal(p2.hp, 6);
}

// --- CPU targets the nearest living player; coop lost only when both are dead
{
  const lv = generateLevel({ seed: 9, orientation: 'landscape', level: 3, kind: 'coop' });
  const w = new World(lv, 'mittel', { kind: 'coop' });
  w.startDelay = 0;
  const tank = w.entities.find((e) => e.kind === 'tank');
  const [p1, p2] = w.players;
  const t = w.targetFor(tank);
  assert.ok(t === p1 || t === p2);
  const other = t === p1 ? p2 : p1;
  t.alive = false;
  assert.equal(w.targetFor(tank), other, 'falls back to the other player');
  w.step(1 / 60, [{}, {}]);
  assert.equal(w.outcome, null, 'one player left: not lost');
  other.alive = false;
  w.step(1 / 60, [{}, {}]);
  assert.equal(w.outcome, 'lost');
}

console.log('multi tests ok');

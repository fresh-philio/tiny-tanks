import assert from 'node:assert/strict';
import { generateLevel } from '../src/level.js';
import { World } from '../src/sim.js';
import { SIM_DT, BULLET } from '../src/config.js';
import { mulberry32 } from '../src/rng.js';

const dts = SIM_DT;
let worlds = 0;
const summary = {};
for (const diff of ['leicht', 'mittel', 'schwer']) {
  summary[diff] = { hitsOnEnemies: 0, hitsOnPlayer: 0, shotsPlayer: 0, shotsEnemy: 0, plings: 0, kills: 0, clicks: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const orientation = seed % 2 ? 'landscape' : 'portrait';
    const level = generateLevel({ seed, orientation, level: 1 + (seed % 5) });
    const w = new World(level, diff);
    const rng = mulberry32(seed * 31);
    let dirTimer = 0;
    let mx = 0;
    let mz = 0;
    for (let step = 0; step < 60 * 60; step++) {
      dirTimer -= dts;
      if (dirTimer <= 0) {
        dirTimer = 0.4 + rng();
        const a = Math.floor(rng() * 8) * (Math.PI / 4);
        mx = rng() < 0.2 ? 0 : Math.cos(a);
        mz = rng() < 0.2 ? 0 : Math.sin(a);
      }
      // aim at nearest enemy and fire
      let aim = null;
      let best = 1e9;
      for (const e of w.enemies()) {
        const d = Math.hypot(e.x - w.player.x, e.z - w.player.z);
        if (d < best) {
          best = d;
          aim = Math.atan2(e.z - w.player.z, e.x - w.player.x);
        }
      }
      w.step(dts, { moveX: mx, moveZ: mz, aimAngle: aim, fire: true });
      for (const ev of w.events) {
        const s = summary[diff];
        if (ev.type === 'shot') ev.team === 'player' ? s.shotsPlayer++ : s.shotsEnemy++;
        if (ev.type === 'hit') ev.team === 'player' ? s.hitsOnPlayer++ : s.hitsOnEnemies++;
        if (ev.type === 'pling') s.plings++;
        if (ev.type === 'kill' && ev.team === 'enemy') s.kills++;
        if (ev.type === 'click') s.clicks++;
      }
      w.events.length = 0;
      // invariants
      for (const b of w.bullets) {
        assert.ok(b.bounces <= BULLET.maxBounces, 'bounces <= 3');
        assert.ok(b.x > -0.5 && b.x < w.w + 0.5 && b.z > -0.5 && b.z < w.h + 0.5, 'bullet in bounds');
      }
      for (const e of w.entities) {
        assert.ok(e.x > 0 && e.x < w.w && e.z > 0 && e.z < w.h, 'entity in bounds');
        assert.ok(!w.blockedAt({ ...e, id: -1, x: e.x, z: e.z }, e.x, e.z) || w.entities.some((o) => o !== e && Math.hypot(o.x - e.x, o.z - e.z) < o.radius + e.radius),
          'entity not inside wall');
      }
      const mine = w.bullets.filter((b) => b.owner === w.player.id).length;
      assert.ok(mine <= 3, 'max 3 player bullets');
      if (w.state !== 'playing') break;
    }
    worlds++;
  }
}
console.log('sim tests ok:', worlds, 'worlds');
console.table(summary);

import assert from 'node:assert/strict';
import { generateLevel, CELL, enemyCounts, levelDims } from '../src/level.js';

let total = 0;
let fallbacks = 0;
for (const orientation of ['landscape', 'portrait']) {
  for (let level = 1; level <= 10; level++) {
    for (let seed = 1; seed <= 150; seed++) {
      const lv = generateLevel({ seed, orientation, level });
      total++;
      if (lv.attempt >= 400) fallbacks++;
      const { w, h, grid } = lv;
      assert.deepEqual({ w, h }, levelDims(orientation));
      const { tanks, turrets } = enemyCounts(level);
      assert.equal(lv.enemies.filter((e) => e.type === 'tank').length, tanks);
      assert.equal(lv.enemies.filter((e) => e.type === 'turret').length, turrets);
      const px = lv.player.cx;
      const pz = lv.player.cz;
      assert.equal(grid[pz * w + px], CELL.EMPTY, 'player cell empty');
      if (orientation === 'portrait') assert.equal(pz, h - 2, 'portrait: player at bottom');
      else assert.ok((px === 1 || px === w - 2) && (pz === 1 || pz === h - 2), 'landscape: corner start');
      // reachability (destructible passable)
      const seen = new Uint8Array(w * h);
      const stack = [pz * w + px];
      seen[stack[0]] = 1;
      while (stack.length) {
        const k = stack.pop();
        const x = k % w;
        const z = (k - x) / w;
        for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
          if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
          const nk = nz * w + nx;
          if (seen[nk] || grid[nk] === CELL.SOLID) continue;
          seen[nk] = 1;
          stack.push(nk);
        }
      }
      for (const e of lv.enemies) {
        assert.equal(grid[e.cz * w + e.cx], CELL.EMPTY, 'enemy cell empty');
        assert.ok(seen[e.cz * w + e.cx], `enemy reachable (seed ${seed}, ${orientation}, L${level})`);
        const d = Math.hypot(e.cx - px, e.cz - pz);
        assert.ok(d >= (e.type === 'turret' ? 11 : 8) || lv.attempt >= 400, 'min distance');
        if (orientation === 'portrait') assert.ok(e.cz < pz, 'portrait: enemies above player');
      }
      // determinism
      const again = generateLevel({ seed, orientation, level });
      assert.deepEqual(Array.from(again.grid), Array.from(grid));
    }
  }
}
console.log(`level tests ok: ${total} levels, ${fallbacks} used fallback`);

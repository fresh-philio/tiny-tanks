import { CELL } from './level.js';

// Advances a bullet-like object {x,z,vx,vz} by time h against the world grid.
// Returns 0 = moved, 1 = bounced (position unchanged, velocity reflected),
// 2 = hit a destructible block (cell stored in out.i/out.j).
export function moveBullet(world, b, h, out) {
  const nx = b.x + b.vx * h;
  const nz = b.z + b.vz * h;
  const ci = Math.floor(nx);
  const cj = Math.floor(nz);
  if (!world.isSolid(ci, cj)) {
    b.x = nx;
    b.z = nz;
    return 0;
  }
  const c = world.cellValue(ci, cj);
  if (c === CELL.WOOD || c === CELL.STONE) {
    out.i = ci;
    out.j = cj;
    return 2;
  }
  const xs = world.isSolid(ci, Math.floor(b.z));
  const zs = world.isSolid(Math.floor(b.x), cj);
  if (xs && !zs) b.vx = -b.vx;
  else if (zs && !xs) b.vz = -b.vz;
  else {
    b.vx = -b.vx;
    b.vz = -b.vz;
  }
  return 1;
}

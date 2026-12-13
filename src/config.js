export const VERSION = '0.1.0';

export const SIM_DT = 1 / 60;
export const START_DELAY = 1.4;

export const PLAYER = {
  speed: 3.0,
  hullTurn: 9,
  radius: 0.36,
  hp: 6,
  bulletSpeed: 9,
  cooldown: 1.1,
  maxBullets: 3,
};

export const TANK = { hp: 6, radius: 0.36, hullTurn: 5.5 };
export const TURRET = { hp: 2, radius: 0.4 };
export const BULLET = { radius: 0.09, maxBounces: 3, y: 0.32 };

// Damage by hit side relative to the hull: front 1, side (tracks) 2, rear 3.
export const DAMAGE = { front: 1, side: 2, rear: 3 };

export const DIFFICULTIES = {
  leicht: {
    label: 'Leicht',
    tankSpeed: 1.8,
    bulletSpeed: 7,
    reaction: 0.8,
    horizon: 0.7,
    bounceDepth: 0,
    turretRate: 1.1,
    aimRate: 1.6,
    turretRange: 6,
    fireCd: 2.6,
    maxBullets: 2,
  },
  mittel: {
    label: 'Mittel',
    tankSpeed: 2.3,
    bulletSpeed: 8.5,
    reaction: 0.45,
    horizon: 1.1,
    bounceDepth: 1,
    turretRate: 1.7,
    aimRate: 2.5,
    turretRange: 8,
    fireCd: 2.0,
    maxBullets: 3,
  },
  schwer: {
    label: 'Schwer',
    tankSpeed: 2.7,
    bulletSpeed: 9.5,
    reaction: 0.18,
    horizon: 1.6,
    bounceDepth: 3,
    turretRate: 2.6,
    aimRate: 3.8,
    turretRange: 10,
    fireCd: 1.5,
    maxBullets: 3,
  },
};

export const DIFFICULTY_KEYS = ['leicht', 'mittel', 'schwer'];

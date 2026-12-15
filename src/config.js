export const VERSION = '0.2.0';

export const SIM_DT = 1 / 60;
export const START_DELAY = 1.4;

export const PLAYER = {
  speed: 2.4,
  hullTurn: 9,
  radius: 0.36,
  hp: 6,
  bulletSpeed: 8,
  cooldown: 1.1,
  maxBullets: 3,
  turretTurn: 3.4, // rad/s when the turret is rotated with keys (two-player mode)
};

export const TANK = { hp: 6, radius: 0.36, hullTurn: 5.5 };
export const TURRET = { hp: 2, radius: 0.4 };
export const BULLET = { radius: 0.09, maxBounces: 3, y: 0.32 };

// Damage by hit side relative to the hull: front 1, side (tracks) 2, rear 3.
export const DAMAGE = { front: 1, side: 2, rear: 3 };

// Base values for the "standard" tank per difficulty. Variants scale these (see VARIANTS).
export const DIFFICULTIES = {
  leicht: {
    label: 'Leicht',
    tankSpeed: 1.2,
    bulletSpeed: 5.5,
    reaction: 1.1,
    horizon: 0.6,
    bounceDepth: 0,
    dodgeChance: 0.1,
    turretRate: 0.9,
    aimRate: 1.2,
    turretRange: 6,
    fireCd: 3.0,
    maxBullets: 1,
  },
  mittel: {
    label: 'Mittel',
    tankSpeed: 1.6,
    bulletSpeed: 6.5,
    reaction: 0.7,
    horizon: 0.8,
    bounceDepth: 1,
    dodgeChance: 0.4,
    turretRate: 1.3,
    aimRate: 1.8,
    turretRange: 8,
    fireCd: 2.4,
    maxBullets: 2,
  },
  schwer: {
    label: 'Schwer',
    tankSpeed: 2.0,
    bulletSpeed: 7.5,
    reaction: 0.35,
    horizon: 1.2,
    bounceDepth: 2,
    dodgeChance: 0.8,
    turretRate: 2.0,
    aimRate: 2.8,
    turretRange: 10,
    fireCd: 1.8,
    maxBullets: 3,
  },
};

export const DIFFICULTY_KEYS = ['leicht', 'mittel', 'schwer'];

// Enemy tank variants. Multipliers apply on top of the difficulty's base values.
//  speed: driving speed, cd: fire cooldown, bs: bullet speed,
//  bullets: max simultaneous bullets (null = difficulty default, number = fixed),
//  dodge: multiplier for the dodge chance, bullet: heavy-bullet settings.
export const VARIANTS = {
  rookie: {
    label: 'Anfänger', color: 0x8d6e63, speed: 0.5, cd: 1.3, bs: 1, bullets: 1, dodge: 0, react: 1.3, aim: 0.7,
  },
  standard: {
    label: 'Standard', color: 0x9aa0a6, speed: 1, cd: 1, bs: 1, bullets: null, dodge: 1, react: 1, aim: 1,
  },
  rapid: {
    label: 'Flitzer', color: 0x43a047, speed: 1.55, cd: 0.65, bs: 1.15, bullets: 3, dodge: 1.1, react: 0.9, aim: 1.2,
  },
  heavy: {
    label: 'Schwer', color: 0xe53935, speed: 0.7, cd: 1.5, bs: 0.8, bullets: 1, dodge: 0.4, react: 1.1, aim: 0.9,
    bullet: { radius: 0.17, dmg: 2, blockDmg: 2 },
  },
};
export const VARIANT_KEYS = Object.keys(VARIANTS);

export const SPEED_OPTIONS = {
  langsam: { label: 'Langsam', mul: 0.75 },
  normal: { label: 'Normal', mul: 1 },
  schnell: { label: 'Schnell', mul: 1.25 },
};

// Duel: first to this many round wins takes the match.
export const DUEL_WINS = 3;

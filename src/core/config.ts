import type { TopSpec } from '../contracts';

export const FIXED_DT = 1 / 120;
export const STADIUM_RADIUS = 1;
export const TOP_RADIUS = 0.14;
export const WALL_LIMIT = STADIUM_RADIUS - TOP_RADIUS;

export const COUNTDOWN_SEC = 2.2;
export const MAX_FIGHT_SEC = 60;
export const MAX_SPIN = 100;
export const MIN_LAUNCH_POWER = 0.7;
export const MAX_LAUNCH_POWER = 1.0;

export const DEFAULT_P1_SPEC: TopSpec = {
  ring: ['👆', '👉', '👇', '👈'],
  core: '😁',
};

export const DEFAULT_P2_SPEC: TopSpec = {
  ring: ['🔥', '🔥', '🔥', '🔥'],
  core: '😈',
};

export const PHYSICS_CONFIG = {
  spawnOffsetX: 0.6,
  spawnVelY: 1.08,
  bowlSlope: 2.32,
  swirlForce: 0.88,
  steerForce: 3.1,
  steerMinSpinFactor: 0.42,
  wobbleFreq: 9.0,
  wobbleAmp: 1.4,
  frictionBase: 0.54,
  outDampingBase: 0.25,
  maxSpeed: 2.4,
  minAngularVel: 4,
  spinAngularVel: 26,
  wallRestitution: 0.72,
  wallRingOutVn: 1.4,
  wallOutBoost: 1.22,
  wallSpinScrape: 0.9,
  baseSpinDrain: 1.7,
  staDrainPerMissingPoint: 0.24,
  clashBaseImpact: 0.25,
  clashRelWeight: 0.38,
  clashLowSpinVulnerableWeight: 0.62,
  clashTangentialSlip: 0.34,
  clashDamageScale: 0.52,
} as const;

export { computeCpuIntent } from './ai';
export {
  COUNTDOWN_SEC,
  DEFAULT_P1_SPEC,
  DEFAULT_P2_SPEC,
  FIXED_DT,
  MAX_FIGHT_SEC,
  MAX_LAUNCH_POWER,
  MAX_SPIN,
  MIN_LAUNCH_POWER,
  PHYSICS_CONFIG,
  STADIUM_RADIUS,
  TOP_RADIUS,
  WALL_LIMIT,
} from './config';
export {
  firstGrapheme,
  firstGraphemeFallback,
  isValidEmoji,
  normalizeTopSpec,
} from './emoji';
export { createEngine } from './engine';
export { createRng, type Rng } from './rng';
export { computeStats, describeType, isUniformRing } from './stats';

export type TopTypeLabel = '攻撃型' | '防御型' | '持久型' | 'バランス型';

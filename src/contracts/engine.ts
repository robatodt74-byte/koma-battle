import type { GameEvent, InputIntent, MatchConfig, WorldState } from './types';

// engine.ts —— core が実装、battle が利用
export interface Engine {
  readonly state: Readonly<WorldState>;
  step(dt: number, intents: [InputIntent, InputIntent]): GameEvent[]; // dt は固定 1/120
  reset(config: MatchConfig): void;
}

export type CreateEngine = (config: MatchConfig) => Engine;

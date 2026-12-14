import type { MatchConfig, MatchResult, Settings, WorldState } from './types';

// battle.ts —— battle が実装、ui/app が利用
export interface BattleHandle {
  pause(): void;
  resume(): void;
  destroy(): void;
}

export interface BattleOptions {
  container: HTMLElement;
  config: Omit<MatchConfig, 'launchPower' | 'seed'>;
  settings: Settings;
  onHud(state: Readonly<WorldState>): void; // HUD更新は ui 側で描く
  onFinish(result: MatchResult): void;
}

export type MountBattle = (opts: BattleOptions) => BattleHandle;

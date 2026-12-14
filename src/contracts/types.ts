// types.ts —— 座標はすべて「スタジアム半径 = 1」の正規化単位。px は描画側だけが扱う
export type Emoji = string; // 1書記素
export interface TopSpec {
  ring: [Emoji, Emoji, Emoji, Emoji];
  core: Emoji;
} // 上・右・下・左
export interface Stats {
  atk: number;
  def: number;
  sta: number;
} // 合計20、各3〜10程度
export type PlayerId = 0 | 1;
export interface Vec {
  x: number;
  y: number;
}
export interface TopState {
  id: PlayerId;
  spec: TopSpec;
  stats: Stats;
  pos: Vec;
  vel: Vec;
  angle: number;
  spinDir: 1 | -1;
  spin: number;
  maxSpin: number;
  out: boolean;
  fallT: number;
}
export interface InputIntent {
  x: number;
  y: number;
} // 長さ0〜1
export type FinishKind = 'spin' | 'over' | 'draw' | 'timeout';
export interface MatchResult {
  winner: PlayerId | null;
  kind: FinishKind;
  durationSec: number;
}
export type GameEvent =
  | { type: 'hit'; at: Vec; strength: number } // strength 0〜1
  | { type: 'wall'; id: PlayerId; at: Vec; strength: number }
  | { type: 'ringOut'; id: PlayerId }
  | { type: 'finish'; result: MatchResult };
export type Phase = 'launch' | 'countdown' | 'fight' | 'finished';
export interface WorldState {
  t: number;
  phase: Phase;
  tops: [TopState, TopState];
}
export type Difficulty = 'easy' | 'normal' | 'hard';
export type Mode =
  { kind: 'cpu'; difficulty: Difficulty } | { kind: 'local2p' };
export interface MatchConfig {
  mode: Mode;
  specs: [TopSpec, TopSpec];
  launchPower: [number, number];
  seed: number;
}
export interface Settings {
  sound: boolean;
  haptics: boolean;
  reducedMotion: boolean;
}

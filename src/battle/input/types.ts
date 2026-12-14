import type { InputIntent, PlayerId, Vec, WorldState } from '../../contracts';

export interface Controller {
  read(state: Readonly<WorldState>): InputIntent;
  destroy(): void;
}

export interface PointerGuide {
  playerId: PlayerId;
  fromNorm: Vec;
  toNorm: Vec;
  kind: 'pull' | 'delta';
}

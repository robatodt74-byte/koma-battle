import type {
  Difficulty,
  InputIntent,
  PlayerId,
  WorldState,
} from '../../contracts';
import { computeCpuIntent } from '../../core';
import type { Controller } from './types';

export function createCpuController(
  id: PlayerId,
  difficulty: Difficulty,
): Controller {
  return {
    read(state: Readonly<WorldState>): InputIntent {
      const intent = computeCpuIntent(state, id, difficulty);
      const len = Math.hypot(intent.x, intent.y);
      if (!Number.isFinite(len) || len === 0) {
        return { x: 0, y: 0 };
      }
      if (len > 1) {
        return { x: intent.x / len, y: intent.y / len };
      }
      return intent;
    },
    destroy() {
      // Stateless wrapper; nothing to dispose.
    },
  };
}

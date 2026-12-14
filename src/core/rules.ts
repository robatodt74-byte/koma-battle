import type { MatchResult, TopState } from '../contracts';
import { MAX_FIGHT_SEC } from './config';

function isEliminated(top: TopState): boolean {
  return top.out || top.spin <= 0;
}

/**
 * Evaluates win/loss/draw/timeout rules during the `'fight'` phase.
 * Returns `null` when the match should continue.
 */
export function evaluateMatchResult(
  tops: readonly [TopState, TopState],
  fightElapsedSec: number,
): MatchResult | null {
  const [p0, p1] = tops;
  const e0 = isEliminated(p0);
  const e1 = isEliminated(p1);

  if (e0 && e1) {
    return {
      winner: null,
      kind: 'draw',
      durationSec: fightElapsedSec,
    };
  }

  if (e0) {
    return {
      winner: 1,
      kind: p0.out ? 'over' : 'spin',
      durationSec: fightElapsedSec,
    };
  }

  if (e1) {
    return {
      winner: 0,
      kind: p1.out ? 'over' : 'spin',
      durationSec: fightElapsedSec,
    };
  }

  if (fightElapsedSec >= MAX_FIGHT_SEC) {
    const diff = p0.spin - p1.spin;
    if (Math.abs(diff) < 1e-6) {
      return {
        winner: null,
        kind: 'draw',
        durationSec: MAX_FIGHT_SEC,
      };
    }
    return {
      winner: diff > 0 ? 0 : 1,
      kind: 'timeout',
      durationSec: MAX_FIGHT_SEC,
    };
  }

  return null;
}

import type {
  Difficulty,
  InputIntent,
  PlayerId,
  WorldState,
} from '../contracts';

function normalizeAndCap(x: number, y: number, throttle: number): InputIntent {
  const len = Math.hypot(x, y);
  if (len <= 1e-6) return { x: 0, y: 0 };
  const scale = Math.min(1, throttle) / len;
  return { x: x * scale, y: y * scale };
}

/**
 * Pure deterministic CPU steering intent in normalized coordinates (`length <= 1`).
 */
export function computeCpuIntent(
  state: Readonly<WorldState>,
  id: PlayerId,
  difficulty: Difficulty,
): InputIntent {
  if (state.phase !== 'fight') return { x: 0, y: 0 };

  const self = state.tops[id];
  const opp = state.tops[id === 0 ? 1 : 0];
  if (self.out) return { x: 0, y: 0 };

  const selfDist = Math.hypot(self.pos.x, self.pos.y);

  // If opponent is already out, stay centered
  if (opp.out) {
    return selfDist > 0.08
      ? normalizeAndCap(-self.pos.x, -self.pos.y, 0.7)
      : { x: 0, y: 0 };
  }

  if (difficulty === 'easy') {
    // Easy: aims near opponent's current position with lower throttle and late rim recovery
    let dx = opp.pos.x - self.pos.x + Math.cos(state.t * 2.1 + id) * 0.22;
    let dy = opp.pos.y - self.pos.y + Math.sin(state.t * 1.7 + id) * 0.22;
    if (selfDist > 0.78) {
      dx -= (self.pos.x / selfDist) * 1.25;
      dy -= (self.pos.y / selfDist) * 1.25;
    }
    return normalizeAndCap(dx, dy, 0.52);
  }

  if (difficulty === 'normal') {
    // Normal: leads target velocity and pulls back cleanly when approaching rim
    const leadX = opp.pos.x + opp.vel.x * 0.24;
    const leadY = opp.pos.y + opp.vel.y * 0.24;
    let dx = leadX - self.pos.x;
    let dy = leadY - self.pos.y;
    if (selfDist > 0.68) {
      const urg = 1.4 + (selfDist - 0.68) * 3.0;
      dx -= (self.pos.x / selfDist) * urg;
      dy -= (self.pos.y / selfDist) * urg;
    }
    return normalizeAndCap(dx, dy, 0.85);
  }

  // Hard: predictive strike from center-side to push opponent outward, plus low-spin evasion
  const selfSpinRatio = self.maxSpin > 0 ? self.spin / self.maxSpin : 0;
  const oppSpinRatio = opp.maxSpin > 0 ? opp.spin / opp.maxSpin : 0;
  const isLowSpin = self.spin < 38 && selfSpinRatio + 0.06 < oppSpinRatio;

  if (isLowSpin) {
    // Evade perpendicular to opponent while maintaining safe inner orbit
    const awayX = self.pos.x - opp.pos.x;
    const awayY = self.pos.y - opp.pos.y;
    const awayLen = Math.hypot(awayX, awayY) || 1;
    const tangX = -awayY / awayLen;
    const tangY = awayX / awayLen;
    let dx = (awayX / awayLen) * 0.75 + tangX * 0.55 - self.pos.x * 0.85;
    let dy = (awayY / awayLen) * 0.75 + tangY * 0.55 - self.pos.y * 0.85;
    if (selfDist > 0.62) {
      dx -= (self.pos.x / selfDist) * 1.8;
      dy -= (self.pos.y / selfDist) * 1.8;
    }
    return normalizeAndCap(dx, dy, 0.96);
  }

  // Offensive strike: aim slightly behind opponent relative to stadium center to drive them toward the rim
  const predX = opp.pos.x + opp.vel.x * 0.28;
  const predY = opp.pos.y + opp.vel.y * 0.28;
  const oppDist = Math.hypot(predX, predY);
  const strikeOffsetX = oppDist > 0.08 ? (-predX / oppDist) * 0.14 : 0;
  const strikeOffsetY = oppDist > 0.08 ? (-predY / oppDist) * 0.14 : 0;

  let dx = predX + strikeOffsetX - self.pos.x;
  let dy = predY + strikeOffsetY - self.pos.y;

  if (selfDist > 0.64) {
    const urg = 1.6 + (selfDist - 0.64) * 3.5;
    dx -= (self.pos.x / selfDist) * urg;
    dy -= (self.pos.y / selfDist) * urg;
  }

  return normalizeAndCap(dx, dy, 1.0);
}

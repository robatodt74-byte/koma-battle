import type { InputIntent, PlayerId, WorldState } from '../../contracts';
import type { Controller } from './types';

export const GAMEPAD_DEADZONE = 0.15;

export function applyRadialDeadzone(
  rawX: number,
  rawY: number,
  deadzone = GAMEPAD_DEADZONE,
): InputIntent {
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
    return { x: 0, y: 0 };
  }
  const mag = Math.hypot(rawX, rawY);
  if (mag <= deadzone || mag === 0) {
    return { x: 0, y: 0 };
  }
  const rescaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  return {
    x: (rawX / mag) * rescaled,
    y: (rawY / mag) * rescaled,
  };
}

export function createGamepadController(padIndex: PlayerId): Controller {
  return {
    read(_state: Readonly<WorldState>): InputIntent {
      if (
        typeof navigator === 'undefined' ||
        typeof navigator.getGamepads !== 'function'
      ) {
        return { x: 0, y: 0 };
      }

      let pads: (Gamepad | null)[];
      try {
        pads = navigator.getGamepads();
      } catch {
        return { x: 0, y: 0 };
      }

      const pad = pads?.[padIndex];
      if (!pad?.connected) {
        return { x: 0, y: 0 };
      }

      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      return applyRadialDeadzone(ax, ay);
    },
    destroy() {
      // Polling only; no listeners to clean up.
    },
  };
}

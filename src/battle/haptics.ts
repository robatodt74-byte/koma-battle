import type { GameEvent } from '../contracts';

export const DEFAULT_HAPTICS_THROTTLE_MS = 55;

export interface HapticsOptions {
  throttleMs?: number;
  vibrate?: (pattern: number | number[]) => boolean;
  now?: () => number;
}

function defaultVibrate(pattern: number | number[]): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.vibrate !== 'function'
  ) {
    return false;
  }
  try {
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

export class HapticsController {
  private enabled: boolean;
  private readonly throttleMs: number;
  private readonly vibrateFn: (pattern: number | number[]) => boolean;
  private readonly now: () => number;
  private lastTriggeredAt = -Infinity;

  constructor(enabled: boolean, options: HapticsOptions = {}) {
    this.enabled = enabled;
    this.throttleMs = options.throttleMs ?? DEFAULT_HAPTICS_THROTTLE_MS;
    this.vibrateFn = options.vibrate ?? defaultVibrate;
    this.now = options.now ?? (() => Date.now());
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  trigger(pattern: number | number[]): boolean {
    if (!this.enabled) return false;
    const t = this.now();
    if (t - this.lastTriggeredAt < this.throttleMs) {
      return false;
    }
    this.lastTriggeredAt = t;
    return this.vibrateFn(pattern);
  }

  launch(): boolean {
    return this.trigger(20);
  }

  handleEvents(events: readonly GameEvent[]): void {
    if (!this.enabled || events.length === 0) return;

    // Prioritize strongest impact event within the batch
    let ringOut = false;
    let finished = false;
    let hitStrength = 0;
    let wallStrength = 0;

    for (const ev of events) {
      switch (ev.type) {
        case 'ringOut':
          ringOut = true;
          break;
        case 'finish':
          finished = true;
          break;
        case 'hit':
          hitStrength = Math.max(hitStrength, ev.strength);
          break;
        case 'wall':
          wallStrength = Math.max(wallStrength, ev.strength);
          break;
      }
    }

    if (ringOut) {
      this.trigger([35, 25, 65]);
    } else if (finished) {
      this.trigger([25, 30, 45]);
    } else if (hitStrength >= 0.2) {
      const clamped = Math.max(0, Math.min(1, hitStrength));
      this.trigger(Math.round(12 + clamped * 28));
    } else if (wallStrength >= 0.35) {
      this.trigger(12);
    }
  }
}

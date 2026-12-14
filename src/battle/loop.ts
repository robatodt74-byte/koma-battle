import { FIXED_DT } from '../core';

export const MAX_FRAME_DT = 0.05;
export const DEFAULT_MAX_SUBSTEPS = 8;

export interface AdvanceResult {
  substeps: number;
  frameDt: number;
  hitStopActive: boolean;
}

export interface AccumulatorOptions {
  fixedDt?: number;
  maxFrameDt?: number;
  maxSubsteps?: number;
}

/**
 * Pure fixed-timestep accumulator with frame-delta clamping, hit-stop support,
 * and pause/visibility delta discarding so tops never warp.
 */
export class FixedStepAccumulator {
  readonly fixedDt: number;
  readonly maxFrameDt: number;
  readonly maxSubsteps: number;

  private accumulator = 0;
  private hitStopSec = 0;
  private lastTimestampMs: number | null = null;
  private paused = false;
  private hidden = false;

  constructor(options: AccumulatorOptions = {}) {
    this.fixedDt = options.fixedDt ?? FIXED_DT;
    this.maxFrameDt = options.maxFrameDt ?? MAX_FRAME_DT;
    this.maxSubsteps = options.maxSubsteps ?? DEFAULT_MAX_SUBSTEPS;
  }

  get isPaused(): boolean {
    return this.paused || this.hidden;
  }

  get isManuallyPaused(): boolean {
    return this.paused;
  }

  get isHidden(): boolean {
    return this.hidden;
  }

  get remainingHitStopMs(): number {
    return this.hitStopSec * 1000;
  }

  pause(): void {
    this.paused = true;
    this.lastTimestampMs = null;
  }

  resume(): void {
    this.paused = false;
    this.lastTimestampMs = null;
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.lastTimestampMs = null;
  }

  triggerHitStop(ms: number): void {
    if (ms <= 0 || !Number.isFinite(ms)) return;
    this.hitStopSec = Math.max(this.hitStopSec, ms / 1000);
  }

  reset(): void {
    this.accumulator = 0;
    this.hitStopSec = 0;
    this.lastTimestampMs = null;
  }

  advance(nowMs: number): AdvanceResult {
    if (this.isPaused) {
      this.lastTimestampMs = null;
      return {
        substeps: 0,
        frameDt: 0,
        hitStopActive: this.hitStopSec > 0,
      };
    }

    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = nowMs;
      return {
        substeps: 0,
        frameDt: 0,
        hitStopActive: this.hitStopSec > 0,
      };
    }

    const rawDt = Math.max(0, (nowMs - this.lastTimestampMs) / 1000);
    this.lastTimestampMs = nowMs;
    const frameDt = Math.min(this.maxFrameDt, rawDt);

    const wasHitStopped = this.hitStopSec > 0;
    let remainingDt = frameDt;
    if (this.hitStopSec > 0) {
      const consumed = Math.min(this.hitStopSec, frameDt);
      this.hitStopSec -= consumed;
      remainingDt = frameDt - consumed;
    }

    this.accumulator += remainingDt;

    let substeps = 0;
    while (this.accumulator >= this.fixedDt && substeps < this.maxSubsteps) {
      this.accumulator -= this.fixedDt;
      substeps += 1;
    }

    if (substeps >= this.maxSubsteps && this.accumulator >= this.fixedDt) {
      this.accumulator = 0;
    }

    return {
      substeps,
      frameDt,
      hitStopActive: wasHitStopped && substeps === 0,
    };
  }
}

export interface BattleLoopOptions {
  onStep: (dt: number) => void;
  onRender: (frameDt: number, hitStopActive: boolean) => void;
  onVisibilityChange?: (hidden: boolean) => void;
}

export interface BattleLoop {
  start(): void;
  pause(): void;
  resume(): void;
  triggerHitStop(ms: number): void;
  destroy(): void;
}

/**
 * Browser animation loop combining FixedStepAccumulator, requestAnimationFrame,
 * and automatic document.visibilitychange pause/resume.
 */
export function createBattleLoop(options: BattleLoopOptions): BattleLoop {
  const accumulator = new FixedStepAccumulator();
  let rafId = 0;
  let running = false;
  let destroyed = false;

  const scheduleNext = (): void => {
    if (destroyed || !running || accumulator.isPaused) return;
    if (typeof requestAnimationFrame !== 'function') return;
    rafId = requestAnimationFrame(tick);
  };

  const cancelScheduled = (): void => {
    if (rafId !== 0 && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = 0;
  };

  const tick = (nowMs: number): void => {
    rafId = 0;
    if (destroyed || !running || accumulator.isPaused) return;

    const { substeps, frameDt, hitStopActive } = accumulator.advance(nowMs);
    for (let i = 0; i < substeps; i++) {
      if (destroyed || accumulator.isPaused) return;
      options.onStep(accumulator.fixedDt);
    }

    if (!destroyed && !accumulator.isPaused) {
      options.onRender(frameDt, hitStopActive);
    }

    scheduleNext();
  };

  const handleVisibilityChange = (): void => {
    if (destroyed || typeof document === 'undefined') return;
    const hidden = document.visibilityState === 'hidden';
    accumulator.setHidden(hidden);
    options.onVisibilityChange?.(hidden);
    if (hidden) {
      cancelScheduled();
    } else if (running && !accumulator.isPaused) {
      scheduleNext();
    }
  };

  if (typeof document !== 'undefined') {
    accumulator.setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  return {
    start() {
      if (destroyed || running) return;
      running = true;
      if (!accumulator.isPaused) {
        scheduleNext();
      }
    },
    pause() {
      if (destroyed) return;
      accumulator.pause();
      cancelScheduled();
    },
    resume() {
      if (destroyed) return;
      accumulator.resume();
      if (running && !accumulator.isPaused) {
        scheduleNext();
      }
    },
    triggerHitStop(ms: number) {
      if (destroyed) return;
      accumulator.triggerHitStop(ms);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      running = false;
      cancelScheduled();
      if (typeof document !== 'undefined') {
        document.removeEventListener(
          'visibilitychange',
          handleVisibilityChange,
        );
      }
    },
  };
}

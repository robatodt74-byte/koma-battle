import { describe, expect, it, vi } from 'vitest';
import type { GameEvent, WorldState } from '../contracts';
import { DEFAULT_P1_SPEC, DEFAULT_P2_SPEC, FIXED_DT } from '../core';
import { AudioController } from './audio';
import { HapticsController } from './haptics';
import { combineIntents } from './input';
import { applyRadialDeadzone } from './input/gamepad';
import {
  computeCpuLaunchPower,
  LAUNCH_MAX_POWER,
  LAUNCH_MIN_POWER,
  LAUNCH_TIMEOUT_POWER,
  LAUNCH_TIMEOUT_SEC,
  LaunchController,
  oscillatePower,
} from './launch';
import { FixedStepAccumulator } from './loop';
import {
  computeViewportMetrics,
  MAX_DPR,
  toNorm,
  toPx,
} from './renderer/coords';
import { EffectsManager } from './renderer/effects';

function makeDummyWorldState(): WorldState {
  return {
    t: 1,
    phase: 'fight',
    tops: [
      {
        id: 0,
        spec: DEFAULT_P1_SPEC,
        stats: { atk: 7, def: 7, sta: 6 },
        pos: { x: -0.2, y: 0 },
        vel: { x: 0.4, y: 0 },
        angle: 0,
        spinDir: 1,
        spin: 80,
        maxSpin: 100,
        out: false,
        fallT: 0,
      },
      {
        id: 1,
        spec: DEFAULT_P2_SPEC,
        stats: { atk: 6, def: 7, sta: 7 },
        pos: { x: 0.2, y: 0 },
        vel: { x: -0.4, y: 0 },
        angle: 0,
        spinDir: -1,
        spin: 80,
        maxSpin: 100,
        out: false,
        fallT: 0,
      },
    ],
  };
}

describe('FixedStepAccumulator', () => {
  it('accumulates fixed 1/120 steps and clamps large frame gaps', () => {
    const acc = new FixedStepAccumulator({ fixedDt: FIXED_DT });
    expect(acc.advance(1000).substeps).toBe(0);

    // 1/60s = 16.67ms -> 2 substeps
    const r1 = acc.advance(1016.7);
    expect(r1.substeps).toBe(2);
    expect(r1.frameDt).toBeCloseTo(0.0167, 4);

    // Huge 5-second gap is clamped to maxFrameDt (0.05s = 6 steps)
    const r2 = acc.advance(6016.7);
    expect(r2.frameDt).toBeLessThanOrEqual(acc.maxFrameDt);
    expect(r2.substeps).toBeLessThanOrEqual(acc.maxSubsteps);
    expect(r2.substeps).toBe(6);
  });

  it('discards elapsed time across pause/resume and hidden/visible transitions', () => {
    const acc = new FixedStepAccumulator({ fixedDt: FIXED_DT });
    acc.advance(1000);
    acc.pause();
    expect(acc.advance(1050).substeps).toBe(0);
    acc.resume();
    // First tick after resume establishes baseline -> 0 warp substeps
    expect(acc.advance(9000).substeps).toBe(0);
    expect(acc.advance(9017).substeps).toBe(2);

    acc.setHidden(true);
    expect(acc.isPaused).toBe(true);
    expect(acc.advance(9050).substeps).toBe(0);
    acc.setHidden(false);
    expect(acc.advance(15000).substeps).toBe(0);
  });

  it('freezes simulation substeps during hit-stop and resumes cleanly afterwards', () => {
    const acc = new FixedStepAccumulator({ fixedDt: FIXED_DT });
    acc.advance(1000);
    acc.triggerHitStop(80);
    const during = acc.advance(1040);
    expect(during.hitStopActive).toBe(true);
    expect(during.substeps).toBe(0);

    // Remaining 40ms consumed; next 10ms leaks into physics (>= 1/120)
    const after = acc.advance(1090);
    expect(after.substeps).toBeGreaterThanOrEqual(1);
  });
});

describe('LaunchController', () => {
  it('oscillates strictly within [0.70, 1.00]', () => {
    for (let t = 0; t <= 3.5; t += 0.05) {
      const p = oscillatePower(t);
      expect(p).toBeGreaterThanOrEqual(LAUNCH_MIN_POWER);
      expect(p).toBeLessThanOrEqual(LAUNCH_MAX_POWER);
    }
  });

  it('scales CPU launch power by difficulty and supports pause + 3s timeout', () => {
    const easy = computeCpuLaunchPower('easy', () => 0.5);
    const normal = computeCpuLaunchPower('normal', () => 0.5);
    const hard = computeCpuLaunchPower('hard', () => 0.5);
    expect(easy).toBeLessThan(normal);
    expect(normal).toBeLessThan(hard);

    const ctrl = new LaunchController({
      mode: { kind: 'cpu', difficulty: 'normal' },
      rng: () => 0.5,
    });
    ctrl.pause();
    expect(ctrl.tick(5)).toBe(false);
    expect(ctrl.elapsedSec).toBe(0);

    ctrl.resume();
    expect(ctrl.tick(LAUNCH_TIMEOUT_SEC)).toBe(true);
    expect(ctrl.isCompleted).toBe(true);
    expect(ctrl.result?.[0]).toBe(LAUNCH_TIMEOUT_POWER);
    expect(ctrl.result?.[1]).toBeCloseTo(0.88, 4);
  });

  it('supports independent P1 and P2 locking in local2p mode', () => {
    const ctrl = new LaunchController({ mode: { kind: 'local2p' } });
    ctrl.tick(0.25);
    expect(ctrl.lockPlayer(0)).toBe(false);
    expect(ctrl.isCompleted).toBe(false);
    ctrl.tick(0.25);
    expect(ctrl.lockPlayer(1)).toBe(true);
    expect(ctrl.isCompleted).toBe(true);
    expect(ctrl.result?.[0]).not.toBeNull();
    expect(ctrl.result?.[1]).not.toBeNull();
  });
});

describe('AudioController and HapticsController', () => {
  it('safely no-ops when sound/haptics are disabled or browser APIs are absent', () => {
    const audioOff = new AudioController(false);
    audioOff.unlock();
    audioOff.updateSpinHum(makeDummyWorldState());
    audioOff.handleEvents([{ type: 'hit', at: { x: 0, y: 0 }, strength: 0.9 }]);
    expect(audioOff.hasContext).toBe(false);
    audioOff.destroy();

    const audioMissingApi = new AudioController(true, {
      createContext: () => null,
    });
    audioMissingApi.unlock();
    audioMissingApi.playLaunchChord();
    expect(audioMissingApi.hasContext).toBe(false);
    audioMissingApi.destroy();

    let nowMs = 1000;
    const vibrateMock = vi.fn(() => true);
    const haptics = new HapticsController(true, {
      vibrate: vibrateMock,
      now: () => nowMs,
      throttleMs: 50,
    });
    expect(haptics.launch()).toBe(true);
    expect(haptics.trigger(25)).toBe(false); // throttled within 50ms
    nowMs += 60;
    haptics.handleEvents([{ type: 'ringOut', id: 1 }]);
    expect(vibrateMock).toHaveBeenCalledTimes(2);

    haptics.setEnabled(false);
    nowMs += 100;
    expect(haptics.trigger(25)).toBe(false);
  });
});

describe('Viewport, EffectsManager, and Input helpers', () => {
  it('caps DPR at 2 and round-trips normalized <-> pixel coordinates', () => {
    const desktop = computeViewportMetrics(1280, 800, 3);
    expect(desktop.dpr).toBe(MAX_DPR);
    const mobile = computeViewportMetrics(320, 568, 2);
    expect(mobile.radius).toBeGreaterThan(100);

    const pt = { x: -0.45, y: 0.3 };
    const px = toPx(desktop, pt);
    const back = toNorm(desktop, px);
    expect(back.x).toBeCloseTo(pt.x, 6);
    expect(back.y).toBeCloseTo(pt.y, 6);
  });

  it('triggers hit-stop only when reducedMotion is false and clamps combined input', () => {
    const fx = new EffectsManager();
    const state = makeDummyWorldState();
    const hitEvent: GameEvent[] = [
      { type: 'hit', at: { x: 0, y: 0 }, strength: 0.8 },
    ];

    const msNormal = fx.handleEvents(hitEvent, state, false);
    expect(msNormal).toBeGreaterThanOrEqual(60);
    expect(msNormal).toBeLessThanOrEqual(100);
    expect(fx.shake).toBeGreaterThan(0);

    fx.reset();
    const msReduced = fx.handleEvents(hitEvent, state, true);
    expect(msReduced).toBe(0);
    expect(fx.shake).toBe(0);

    expect(applyRadialDeadzone(0.1, 0.05)).toEqual({ x: 0, y: 0 });
    const combined = combineIntents([
      { x: 0.9, y: 0.6 },
      { x: 0.8, y: 0.8 },
    ]);
    expect(Math.hypot(combined.x, combined.y)).toBeLessThanOrEqual(1.000001);
  });
});

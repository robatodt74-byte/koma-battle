import type {
  CreateEngine,
  Engine,
  GameEvent,
  InputIntent,
  MatchConfig,
  PlayerId,
  TopSpec,
  TopState,
  WorldState,
} from '../contracts';
import {
  COUNTDOWN_SEC,
  DEFAULT_P1_SPEC,
  DEFAULT_P2_SPEC,
  FIXED_DT,
  MAX_LAUNCH_POWER,
  MAX_SPIN,
  MIN_LAUNCH_POWER,
  PHYSICS_CONFIG,
} from './config';
import { normalizeTopSpec } from './emoji';
import { stepPhysics } from './physics';
import { createRng } from './rng';
import { evaluateMatchResult } from './rules';
import { computeStats } from './stats';

function clampLaunchPower(raw: number): number {
  if (!Number.isFinite(raw)) return 0.85;
  return Math.max(MIN_LAUNCH_POWER, Math.min(MAX_LAUNCH_POWER, raw));
}

function makeTop(
  id: PlayerId,
  spec: TopSpec,
  launchPower: number,
  rngNext: () => number,
): TopState {
  const safeSpec = normalizeTopSpec(
    spec,
    id === 0 ? DEFAULT_P1_SPEC : DEFAULT_P2_SPEC,
  );
  const power = clampLaunchPower(launchPower);
  const side = id === 0 ? -1 : 1;
  const jitterX = (rngNext() - 0.5) * 0.04;
  const jitterY = (rngNext() - 0.5) * 0.06;
  const speedScale = 0.88 + power * 0.22;

  return {
    id,
    spec: safeSpec,
    stats: computeStats(safeSpec),
    pos: {
      x: side * PHYSICS_CONFIG.spawnOffsetX + jitterX,
      y: jitterY,
    },
    vel: {
      x: 0,
      y: side * -PHYSICS_CONFIG.spawnVelY * speedScale,
    },
    angle: rngNext() * Math.PI * 2,
    spinDir: id === 0 ? 1 : -1,
    spin: MAX_SPIN * power,
    maxSpin: MAX_SPIN,
    out: false,
    fallT: 0,
  };
}

/**
 * Creates a deterministic pure-TypeScript battle engine instance.
 */
export const createEngine: CreateEngine = (
  initialConfig: MatchConfig,
): Engine => {
  let state: WorldState;
  let fightElapsed = 0;
  let wobblePhases: [number, number] = [0, Math.PI];

  const init = (config: MatchConfig): void => {
    const rng = createRng(config.seed);
    fightElapsed = 0;
    wobblePhases = [rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2)];
    state = {
      t: 0,
      phase: 'countdown',
      tops: [
        makeTop(0, config.specs[0], config.launchPower[0], rng.next),
        makeTop(1, config.specs[1], config.launchPower[1], rng.next),
      ],
    };
  };

  init(initialConfig);

  return {
    get state(): Readonly<WorldState> {
      return state;
    },

    step(dt: number, intents: [InputIntent, InputIntent]): GameEvent[] {
      const stepDt = Number.isFinite(dt) && dt > 0 ? dt : FIXED_DT;
      state.t += stepDt;

      if (state.phase === 'countdown' && state.t >= COUNTDOWN_SEC) {
        state.phase = 'fight';
      }

      const live = state.phase === 'fight';
      if (live) {
        fightElapsed += stepDt;
      }

      const events = stepPhysics({
        dt: stepDt,
        timeSec: state.t,
        live,
        tops: state.tops,
        intents,
        wobblePhases,
      });

      if (state.phase === 'fight') {
        const result = evaluateMatchResult(state.tops, fightElapsed);
        if (result) {
          state.phase = 'finished';
          events.push({ type: 'finish', result });
        }
      }

      return events;
    },

    reset(nextConfig: MatchConfig): void {
      init(nextConfig);
    },
  };
};

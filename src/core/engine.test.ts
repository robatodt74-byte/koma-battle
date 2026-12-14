import { describe, expect, it } from 'vitest';
import type {
  GameEvent,
  MatchConfig,
  MatchResult,
  TopSpec,
} from '../contracts';
import {
  computeCpuIntent,
  computeStats,
  createEngine,
  describeType,
  FIXED_DT,
  isUniformRing,
  type TopTypeLabel,
} from './index';

const ARCHETYPE_SPECS = (() => {
  const pool = [
    '👆',
    '👉',
    '👇',
    '👈',
    '🔥',
    '⚡',
    '💀',
    '🍣',
    '🌀',
    '⭐',
    '🗡️',
    '🛡️',
    '🍌',
    '🐟',
    '🦀',
    '💎',
    '🌪️',
    '🍕',
    '👊',
    '🍙',
    '😁',
    '😈',
    '🤖',
    '👹',
    '🐸',
    '😎',
    '🤡',
    '👻',
    '🐱',
    '🗿',
  ];
  const found: Record<TopTypeLabel, TopSpec[]> = {
    攻撃型: [],
    防御型: [],
    持久型: [],
    バランス型: [],
  };

  for (let i = 0; i < 2000; i++) {
    const spec: TopSpec = {
      ring: [
        pool[i % pool.length],
        pool[(i * 3 + 1) % pool.length],
        pool[(i * 7 + 2) % pool.length],
        pool[(i * 11 + 3) % pool.length],
      ],
      core: pool[(i * 13 + 5) % pool.length],
    };
    if (isUniformRing(spec)) continue;
    const label = describeType(computeStats(spec));
    if (found[label].length < 10) {
      found[label].push(spec);
    }
    if (
      found.攻撃型.length >= 10 &&
      found.防御型.length >= 10 &&
      found.持久型.length >= 10 &&
      found.バランス型.length >= 10
    ) {
      break;
    }
  }
  return found;
})();

function runCpuMatch(config: MatchConfig): {
  result: MatchResult;
  events: GameEvent[];
} {
  const engine = createEngine(config);
  const events: GameEvent[] = [];
  let finish: MatchResult | null = null;
  const maxSteps = Math.ceil(65 / FIXED_DT);

  for (let step = 0; step < maxSteps; step++) {
    const d0 =
      config.mode.kind === 'cpu' ? config.mode.difficulty : ('normal' as const);
    const d1 =
      config.mode.kind === 'cpu' ? config.mode.difficulty : ('normal' as const);
    const i0 = computeCpuIntent(engine.state, 0, d0);
    const i1 = computeCpuIntent(engine.state, 1, d1);
    const stepEvents = engine.step(FIXED_DT, [i0, i1]);
    events.push(...stepEvents);
    for (const ev of stepEvents) {
      if (ev.type === 'finish') {
        finish = ev.result;
      }
    }
    if (finish) break;
  }

  if (!finish) {
    throw new Error('Match did not finish within 65 seconds');
  }
  return { result: finish, events };
}

describe('engine, AI, and simulation balance', () => {
  it('is strictly deterministic for identical seeds and inputs', () => {
    const cfg: MatchConfig = {
      mode: { kind: 'cpu', difficulty: 'normal' },
      specs: [ARCHETYPE_SPECS.攻撃型[0], ARCHETYPE_SPECS.防御型[0]],
      launchPower: [0.91, 0.87],
      seed: 12345,
    };

    const runA = runCpuMatch(cfg);
    const runB = runCpuMatch(cfg);
    expect(runA.result).toEqual(runB.result);
    expect(runA.events).toEqual(runB.events);
  });

  it('produces all four finish kinds: spin, over, draw, and timeout', () => {
    // 1. spin finish: idle tops drain down
    const spinEngine = createEngine({
      mode: { kind: 'local2p' },
      specs: [ARCHETYPE_SPECS.持久型[0], ARCHETYPE_SPECS.攻撃型[0]],
      launchPower: [1.0, 0.7],
      seed: 101,
    });
    let spinResult: MatchResult | null = null;
    for (let i = 0; i < 65 / FIXED_DT; i++) {
      const evs = spinEngine.step(FIXED_DT, [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ]);
      const fin = evs.find((e) => e.type === 'finish');
      if (fin && fin.type === 'finish') {
        spinResult = fin.result;
        break;
      }
    }
    expect(spinResult?.kind).toBe('spin');

    // 2. over finish: accelerate P0 across the bowl / collide with P1 into the outer rim
    const overEngine = createEngine({
      mode: { kind: 'local2p' },
      specs: [ARCHETYPE_SPECS.攻撃型[0], ARCHETYPE_SPECS.防御型[0]],
      launchPower: [0.85, 1.0],
      seed: 202,
    });
    while (overEngine.state.phase === 'countdown') {
      overEngine.step(FIXED_DT, [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ]);
    }
    // Position P0 near rim moving outward and drive radially out (simulating heavy ring-out blow)
    overEngine.state.tops[0].pos = { x: -0.72, y: 0 };
    overEngine.state.tops[0].vel = { x: -1.65, y: 0 };
    let overResult: MatchResult | null = null;
    for (let i = 0; i < 5 / FIXED_DT; i++) {
      const evs = overEngine.step(FIXED_DT, [
        { x: -1, y: 0 },
        { x: 0, y: 0 },
      ]);
      const fin = evs.find((e) => e.type === 'finish');
      if (fin && fin.type === 'finish') {
        overResult = fin.result;
        break;
      }
    }
    expect(overResult).toMatchObject({ kind: 'over', winner: 1 });

    // 3. draw finish: symmetric identical specs pushed outward symmetrically
    const drawEngine = createEngine({
      mode: { kind: 'local2p' },
      specs: [ARCHETYPE_SPECS.バランス型[0], ARCHETYPE_SPECS.バランス型[0]],
      launchPower: [0.85, 0.85],
      seed: 303,
    });
    // Step into fight, then set symmetric states to confirm simultaneous draw handling
    while (drawEngine.state.phase === 'countdown') {
      drawEngine.step(FIXED_DT, [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ]);
    }
    const [t0, t1] = drawEngine.state.tops;
    t0.pos = { x: -0.84, y: 0 };
    t0.vel = { x: -1.8, y: 0 };
    t1.pos = { x: 0.84, y: 0 };
    t1.vel = { x: 1.8, y: 0 };
    let drawResult: MatchResult | null = null;
    for (let i = 0; i < 60; i++) {
      const evs = drawEngine.step(FIXED_DT, [
        { x: -1, y: 0 },
        { x: 1, y: 0 },
      ]);
      const fin = evs.find((e) => e.type === 'finish');
      if (fin && fin.type === 'finish') {
        drawResult = fin.result;
        break;
      }
    }
    expect(drawResult).toMatchObject({ kind: 'draw', winner: null });

    // 4. timeout finish: keep tops alive near 60s with full spin right before 60s
    const timeoutEngine = createEngine({
      mode: { kind: 'local2p' },
      specs: [ARCHETYPE_SPECS.持久型[0], ARCHETYPE_SPECS.攻撃型[0]],
      launchPower: [1.0, 0.9],
      seed: 404,
    });
    let timeoutResult: MatchResult | null = null;
    const totalSteps = Math.ceil(63 / FIXED_DT);
    for (let i = 0; i < totalSteps; i++) {
      if (timeoutEngine.state.phase === 'fight') {
        timeoutEngine.state.tops[0].spin = 80;
        timeoutEngine.state.tops[1].spin = 60;
      }
      const evs = timeoutEngine.step(FIXED_DT, [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ]);
      const fin = evs.find((e) => e.type === 'finish');
      if (fin && fin.type === 'finish') {
        timeoutResult = fin.result;
        break;
      }
    }
    expect(timeoutResult).toMatchObject({ kind: 'timeout', winner: 0 });
  });

  it('has hard CPU outperforming easy CPU and pulling inward near wall', () => {
    const engine = createEngine({
      mode: { kind: 'cpu', difficulty: 'normal' },
      specs: [ARCHETYPE_SPECS.バランス型[0], ARCHETYPE_SPECS.バランス型[0]],
      launchPower: [0.9, 0.9],
      seed: 77,
    });
    while (engine.state.phase === 'countdown') {
      engine.step(FIXED_DT, [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ]);
    }
    engine.state.tops[1].pos = { x: 0.82, y: 0 };
    engine.state.tops[0].pos = { x: 0, y: 0 };
    const rimIntent = computeCpuIntent(engine.state, 1, 'normal');
    expect(rimIntent.x).toBeLessThan(0);

    // Hard beats Easy across 20 seeded matches
    let hardWins = 0;
    for (let s = 1; s <= 20; s++) {
      const e = createEngine({
        mode: { kind: 'cpu', difficulty: 'hard' },
        specs: [ARCHETYPE_SPECS.バランス型[0], ARCHETYPE_SPECS.バランス型[0]],
        launchPower: [0.92, 0.78],
        seed: 900 + s,
      });
      let res: MatchResult | null = null;
      for (let step = 0; step < 65 / FIXED_DT; step++) {
        const i0 = computeCpuIntent(e.state, 0, 'hard');
        const i1 = computeCpuIntent(e.state, 1, 'easy');
        const evs = e.step(FIXED_DT, [i0, i1]);
        const fin = evs.find((ev) => ev.type === 'finish');
        if (fin && fin.type === 'finish') {
          res = fin.result;
          break;
        }
      }
      if (res?.winner === 0) hardWins += 1;
    }
    expect(hardWins).toBeGreaterThanOrEqual(14);
  });

  it('meets PLAN.md 120-match seeded balance simulation targets', () => {
    const types: TopTypeLabel[] = ['攻撃型', '防御型', '持久型', 'バランス型'];
    const pairs: [TopTypeLabel, TopTypeLabel][] = [];
    for (let i = 0; i < types.length; i++) {
      for (let j = i + 1; j < types.length; j++) {
        pairs.push([types[i], types[j]]);
        pairs.push([types[j], types[i]]);
      }
    }

    const totalMatches = 120;
    let totalDuration = 0;
    let ringOuts = 0;
    const typeWins: Record<TopTypeLabel, number> = {
      攻撃型: 0,
      防御型: 0,
      持久型: 0,
      バランス型: 0,
    };
    const typeDecided: Record<TopTypeLabel, number> = {
      攻撃型: 0,
      防御型: 0,
      持久型: 0,
      バランス型: 0,
    };

    for (let m = 0; m < totalMatches; m++) {
      const [t0, t1] = pairs[m % pairs.length];
      const spec0 = ARCHETYPE_SPECS[t0][m % ARCHETYPE_SPECS[t0].length];
      const spec1 = ARCHETYPE_SPECS[t1][(m + 1) % ARCHETYPE_SPECS[t1].length];
      const power0 = 0.84 + ((m * 17) % 11) * 0.008;
      const power1 = 0.84 + ((m * 23) % 11) * 0.008;

      const { result } = runCpuMatch({
        mode: { kind: 'cpu', difficulty: 'normal' },
        specs: [spec0, spec1],
        launchPower: [power0, power1],
        seed: 5000 + m,
      });

      totalDuration += result.durationSec;
      if (result.kind === 'over') ringOuts += 1;
      if (result.winner === 0) {
        typeWins[t0] += 1;
        typeDecided[t0] += 1;
        typeDecided[t1] += 1;
      } else if (result.winner === 1) {
        typeWins[t1] += 1;
        typeDecided[t0] += 1;
        typeDecided[t1] += 1;
      }
    }

    const avgDuration = totalDuration / totalMatches;
    const ringOutRate = ringOuts / totalMatches;
    const winRates = Object.fromEntries(
      types.map((t) => [
        t,
        typeDecided[t] > 0 ? typeWins[t] / typeDecided[t] : 0,
      ]),
    ) as Record<TopTypeLabel, number>;

    console.info(
      `[Simulation 120 matches] avgDuration=${avgDuration.toFixed(2)}s ringOutRate=${(ringOutRate * 100).toFixed(1)}% winRates=${JSON.stringify(
        Object.fromEntries(
          types.map((t) => [t, `${(winRates[t] * 100).toFixed(1)}%`]),
        ),
      )}`,
    );

    expect(avgDuration).toBeGreaterThanOrEqual(10);
    expect(avgDuration).toBeLessThanOrEqual(25);
    expect(ringOutRate).toBeGreaterThanOrEqual(0.15);
    expect(ringOutRate).toBeLessThanOrEqual(0.4);
    for (const t of types) {
      expect(winRates[t]).toBeGreaterThanOrEqual(0.35);
      expect(winRates[t]).toBeLessThanOrEqual(0.65);
    }
  });
});

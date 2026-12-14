import type {
  CreateEngine,
  Difficulty,
  Emoji,
  InputIntent,
  MatchConfig,
  PlayerId,
  Stats,
  TopSpec,
  TopState,
  WorldState,
} from '../contracts';

export const FIXED_DT = 1 / 120;
export const STADIUM_RADIUS = 1;
export const TOP_RADIUS = 0.14;

export const DEFAULT_P1_SPEC: TopSpec = {
  ring: ['👆', '👉', '👇', '👈'],
  core: '😁',
};

export const DEFAULT_P2_SPEC: TopSpec = {
  ring: ['🔥', '🔥', '🔥', '🔥'],
  core: '😈',
};

export type TopTypeLabel = '攻撃型' | '防御型' | '持久型' | 'バランス型';

export function firstGrapheme(input: string): Emoji {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const seg = new Intl.Segmenter('ja', { granularity: 'grapheme' });
    for (const part of seg.segment(trimmed)) {
      return part.segment;
    }
  }
  return Array.from(trimmed)[0] ?? '';
}

export function isValidEmoji(input: string): boolean {
  return firstGrapheme(input).length > 0;
}

export function normalizeTopSpec(
  spec: Partial<TopSpec> | null | undefined,
  fallback: TopSpec = DEFAULT_P1_SPEC,
): TopSpec {
  const ring: [Emoji, Emoji, Emoji, Emoji] = [
    firstGrapheme(spec?.ring?.[0] ?? '') || fallback.ring[0],
    firstGrapheme(spec?.ring?.[1] ?? '') || fallback.ring[1],
    firstGrapheme(spec?.ring?.[2] ?? '') || fallback.ring[2],
    firstGrapheme(spec?.ring?.[3] ?? '') || fallback.ring[3],
  ];
  const core = firstGrapheme(spec?.core ?? '') || fallback.core;
  return { ring, core };
}

export function isUniformRing(spec: TopSpec): boolean {
  return spec.ring.every((e) => e === spec.ring[0]);
}

export function computeStats(_spec: TopSpec): Stats {
  return { atk: 6.7, def: 6.7, sta: 6.6 };
}

export function describeType(stats: Stats): TopTypeLabel {
  const max = Math.max(stats.atk, stats.def, stats.sta);
  const min = Math.min(stats.atk, stats.def, stats.sta);
  if (max - min < 1.2) return 'バランス型';
  if (stats.atk >= stats.def && stats.atk >= stats.sta) return '攻撃型';
  if (stats.def >= stats.atk && stats.def >= stats.sta) return '防御型';
  return '持久型';
}

export function computeCpuIntent(
  _state: Readonly<WorldState>,
  _id: PlayerId,
  _difficulty: Difficulty,
): InputIntent {
  return { x: 0, y: 0 };
}

function makeStubTop(id: PlayerId, spec: TopSpec): TopState {
  return {
    id,
    spec,
    stats: computeStats(spec),
    pos: { x: id === 0 ? -0.6 : 0.6, y: 0 },
    vel: { x: 0, y: 0 },
    angle: 0,
    spinDir: id === 0 ? 1 : -1,
    spin: 100,
    maxSpin: 100,
    out: false,
    fallT: 0,
  };
}

export const createEngine: CreateEngine = (config: MatchConfig) => {
  let state: WorldState = {
    t: 0,
    phase: 'countdown',
    tops: [makeStubTop(0, config.specs[0]), makeStubTop(1, config.specs[1])],
  };
  return {
    get state() {
      return state;
    },
    step(dt: number, _intents: [InputIntent, InputIntent]) {
      state = { ...state, t: state.t + dt };
      return [];
    },
    reset(nextConfig: MatchConfig) {
      state = {
        t: 0,
        phase: 'countdown',
        tops: [
          makeStubTop(0, nextConfig.specs[0]),
          makeStubTop(1, nextConfig.specs[1]),
        ],
      };
    },
  };
};

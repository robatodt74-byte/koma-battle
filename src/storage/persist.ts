import type { Difficulty, Emoji, Mode, Settings, TopSpec } from '../contracts';
import {
  DEFAULT_P1_SPEC,
  DEFAULT_P2_SPEC,
  firstGrapheme,
  isValidEmoji,
  normalizeTopSpec,
} from '../core';

export const STORAGE_KEY = 'koma-battle:v1';
export const STORAGE_VERSION = 1;
export const MAX_RECENT_EMOJIS = 16;

export interface MatchRecord {
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
}

export interface PersistedState {
  version: typeof STORAGE_VERSION;
  specs: [TopSpec, TopSpec];
  mode: Mode;
  settings: Settings;
  record: MatchRecord;
  recentEmojis: Emoji[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function detectSystemReducedMotion(): boolean {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch {
    return false;
  }
  return false;
}

export function createDefaultRecord(): MatchRecord {
  return { wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 };
}

export function createDefaultPersistedState(): PersistedState {
  return {
    version: STORAGE_VERSION,
    specs: [
      { ring: [...DEFAULT_P1_SPEC.ring], core: DEFAULT_P1_SPEC.core },
      { ring: [...DEFAULT_P2_SPEC.ring], core: DEFAULT_P2_SPEC.core },
    ],
    mode: { kind: 'cpu', difficulty: 'normal' },
    settings: {
      sound: true,
      haptics: true,
      reducedMotion: detectSystemReducedMotion(),
    },
    record: createDefaultRecord(),
    recentEmojis: [],
  };
}

function isDifficulty(v: unknown): v is Difficulty {
  return v === 'easy' || v === 'normal' || v === 'hard';
}

function sanitizeMode(raw: unknown): Mode {
  if (!raw || typeof raw !== 'object') {
    return { kind: 'cpu', difficulty: 'normal' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'local2p') return { kind: 'local2p' };
  if (obj.kind === 'cpu' && isDifficulty(obj.difficulty)) {
    return { kind: 'cpu', difficulty: obj.difficulty };
  }
  return { kind: 'cpu', difficulty: 'normal' };
}

function sanitizeSettings(raw: unknown, fallback: Settings): Settings {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  return {
    sound: typeof obj.sound === 'boolean' ? obj.sound : fallback.sound,
    haptics: typeof obj.haptics === 'boolean' ? obj.haptics : fallback.haptics,
    reducedMotion:
      typeof obj.reducedMotion === 'boolean'
        ? obj.reducedMotion
        : fallback.reducedMotion,
  };
}

function nonNegInt(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  return Math.floor(v);
}

function sanitizeRecord(raw: unknown): MatchRecord {
  if (!raw || typeof raw !== 'object') return createDefaultRecord();
  const obj = raw as Record<string, unknown>;
  const streak = nonNegInt(obj.streak);
  const bestStreak = Math.max(streak, nonNegInt(obj.bestStreak));
  return {
    wins: nonNegInt(obj.wins),
    losses: nonNegInt(obj.losses),
    draws: nonNegInt(obj.draws),
    streak,
    bestStreak,
  };
}

function sanitizeRecentEmojis(raw: unknown): Emoji[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Emoji[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const g = firstGrapheme(item);
    if (!g || !isValidEmoji(g) || seen.has(g)) continue;
    seen.add(g);
    out.push(g);
    if (out.length >= MAX_RECENT_EMOJIS) break;
  }
  return out;
}

function sanitizeSpecInput(raw: unknown, fallback: TopSpec): TopSpec {
  if (!raw || typeof raw !== 'object') {
    return normalizeTopSpec(null, fallback);
  }
  const obj = raw as Record<string, unknown>;
  const ringRaw = Array.isArray(obj.ring) ? obj.ring : [];
  return normalizeTopSpec(
    {
      ring: [
        typeof ringRaw[0] === 'string' ? ringRaw[0] : '',
        typeof ringRaw[1] === 'string' ? ringRaw[1] : '',
        typeof ringRaw[2] === 'string' ? ringRaw[2] : '',
        typeof ringRaw[3] === 'string' ? ringRaw[3] : '',
      ],
      core: typeof obj.core === 'string' ? obj.core : '',
    },
    fallback,
  );
}

export function loadPersistedState(
  storage: StorageLike | null = getDefaultStorage(),
): PersistedState {
  const defaults = createDefaultPersistedState();
  if (!storage) return defaults;

  let rawJson: string | null = null;
  try {
    rawJson = storage.getItem(STORAGE_KEY);
  } catch {
    return defaults;
  }
  if (!rawJson) return defaults;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return defaults;
  }

  if (!parsed || typeof parsed !== 'object') return defaults;
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== STORAGE_VERSION) return defaults;

  const rawSpecs = Array.isArray(obj.specs) ? obj.specs : [];
  return {
    version: STORAGE_VERSION,
    specs: [
      sanitizeSpecInput(rawSpecs[0], defaults.specs[0]),
      sanitizeSpecInput(rawSpecs[1], defaults.specs[1]),
    ],
    mode: sanitizeMode(obj.mode),
    settings: sanitizeSettings(obj.settings, defaults.settings),
    record: sanitizeRecord(obj.record),
    recentEmojis: sanitizeRecentEmojis(obj.recentEmojis),
  };
}

export function savePersistedState(
  state: PersistedState,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

import { describe, expect, it } from 'vitest';
import type { TopSpec } from '../contracts';
import {
  createDefaultPersistedState,
  decodeShareHash,
  encodeShareHash,
  loadPersistedState,
  STORAGE_KEY,
  type StorageLike,
  savePersistedState,
} from './index';

function makeMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(k) {
      return map.get(k) ?? null;
    },
    setItem(k, v) {
      map.set(k, v);
    },
  };
}

describe('storage/persist', () => {
  it('round-trips valid persisted state cleanly', () => {
    const storage = makeMemoryStorage();
    const state = createDefaultPersistedState();
    state.specs[0] = { ring: ['⚔️', '⚔️', '⚔️', '⚔️'], core: '🤖' };
    state.mode = { kind: 'cpu', difficulty: 'hard' };
    state.settings = { sound: false, haptics: false, reducedMotion: true };
    state.record = { wins: 3, losses: 1, draws: 1, streak: 2, bestStreak: 2 };
    state.recentEmojis = ['⚔️', '🤖'];

    expect(savePersistedState(state, storage)).toBe(true);
    expect(loadPersistedState(storage)).toEqual(state);
  });

  it('falls back safely on corrupt JSON, wrong version, or throwing storage', () => {
    const defaults = createDefaultPersistedState();

    const corrupt = makeMemoryStorage({ [STORAGE_KEY]: '{not-valid-json' });
    expect(loadPersistedState(corrupt)).toEqual(defaults);

    const wrongVer = makeMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({ version: 99, specs: [] }),
    });
    expect(loadPersistedState(wrongVer)).toEqual(defaults);

    const throwing: StorageLike = {
      getItem() {
        throw new Error('Quota / security error');
      },
      setItem() {
        throw new Error('Quota exceeded');
      },
    };
    expect(loadPersistedState(throwing)).toEqual(defaults);
    expect(savePersistedState(defaults, throwing)).toBe(false);
  });
});

describe('storage/share', () => {
  it('round-trips multi-codepoint ZWJ, skin-tone, and flag emojis via URL hash', () => {
    const specs: [TopSpec, TopSpec] = [
      { ring: ['👨‍👩‍👧', '👍🏽', '🇯🇵', '⚔️'], core: '😁' },
      { ring: ['🔥', '🛡️', '🌪️', '💎'], core: '😈' },
    ];
    const hash = encodeShareHash(specs);
    expect(hash.startsWith('#p1=')).toBe(true);
    expect(decodeShareHash(hash)).toEqual(specs);
  });

  it('returns null on invalid, partial, or malformed URL hashes', () => {
    expect(decodeShareHash('')).toBeNull();
    expect(decodeShareHash('#p1=a,b,c')).toBeNull();
    expect(decodeShareHash('#p1=🔥,🔥,🔥,🔥,😈')).toBeNull();
    expect(
      decodeShareHash('#p1=%E0%A4%A,🔥,🔥,🔥,😈&p2=🔥,🔥,🔥,🔥,😈'),
    ).toBeNull();
    expect(decodeShareHash('#p1=   ,🔥,🔥,🔥,😈&p2=🔥,🔥,🔥,🔥,😈')).toBeNull();
  });
});

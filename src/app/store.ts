import type {
  Emoji,
  MatchResult,
  Mode,
  PlayerId,
  Settings,
  TopSpec,
} from '../contracts';
import {
  DEFAULT_P1_SPEC,
  DEFAULT_P2_SPEC,
  firstGrapheme,
  isValidEmoji,
  normalizeTopSpec,
} from '../core';
import {
  createDefaultRecord,
  decodeShareHash,
  loadPersistedState,
  MAX_RECENT_EMOJIS,
  type MatchRecord,
  savePersistedState,
} from '../storage';

export type SlotIndex = 0 | 1 | 2 | 3 | 4;

export interface AppState {
  specs: [TopSpec, TopSpec];
  mode: Mode;
  settings: Settings;
  record: MatchRecord;
  recentEmojis: Emoji[];
  lastResult: MatchResult | null;
}

export type StoreListener = (state: Readonly<AppState>) => void;

function applyReducedMotionAttr(reducedMotion: boolean): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.reducedMotion = reducedMotion
      ? 'true'
      : 'false';
  }
}

function cloneSpec(spec: TopSpec): TopSpec {
  return {
    ring: [spec.ring[0], spec.ring[1], spec.ring[2], spec.ring[3]],
    core: spec.core,
  };
}

export class AppStore {
  private state: AppState;
  private readonly listeners = new Set<StoreListener>();

  constructor() {
    const persisted = loadPersistedState();
    const shared =
      typeof window !== 'undefined'
        ? decodeShareHash(window.location.hash)
        : null;

    this.state = {
      specs: shared
        ? [cloneSpec(shared[0]), cloneSpec(shared[1])]
        : [cloneSpec(persisted.specs[0]), cloneSpec(persisted.specs[1])],
      mode: persisted.mode,
      settings: { ...persisted.settings },
      record: { ...persisted.record },
      recentEmojis: [...persisted.recentEmojis],
      lastResult: null,
    };

    applyReducedMotionAttr(this.state.settings.reducedMotion);
  }

  getState(): Readonly<AppState> {
    return this.state;
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private persistAndNotify(shouldSave = true): void {
    applyReducedMotionAttr(this.state.settings.reducedMotion);
    if (shouldSave) {
      savePersistedState({
        version: 1,
        specs: this.state.specs,
        mode: this.state.mode,
        settings: this.state.settings,
        record: this.state.record,
        recentEmojis: this.state.recentEmojis,
      });
    }
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private addRecent(emoji: Emoji): Emoji[] {
    const g = firstGrapheme(emoji);
    if (!g || !isValidEmoji(g)) return this.state.recentEmojis;
    const filtered = this.state.recentEmojis.filter((e) => e !== g);
    return [g, ...filtered].slice(0, MAX_RECENT_EMOJIS);
  }

  setSlot(
    player: PlayerId,
    slot: SlotIndex,
    rawEmoji: string,
    recordRecent = true,
  ): void {
    const fallback = player === 0 ? DEFAULT_P1_SPEC : DEFAULT_P2_SPEC;
    const parsed = firstGrapheme(rawEmoji);
    const nextEmoji =
      parsed && isValidEmoji(parsed)
        ? parsed
        : slot === 4
          ? fallback.core
          : fallback.ring[slot];

    const current = this.state.specs[player];
    const nextSpec = cloneSpec(current);
    if (slot === 4) {
      nextSpec.core = nextEmoji;
    } else {
      nextSpec.ring[slot] = nextEmoji;
    }

    const specs: [TopSpec, TopSpec] =
      player === 0
        ? [nextSpec, this.state.specs[1]]
        : [this.state.specs[0], nextSpec];

    this.state = {
      ...this.state,
      specs,
      recentEmojis:
        recordRecent && parsed && isValidEmoji(parsed)
          ? this.addRecent(parsed)
          : this.state.recentEmojis,
    };
    this.persistAndNotify();
  }

  setSpec(player: PlayerId, rawSpec: TopSpec): void {
    const fallback = player === 0 ? DEFAULT_P1_SPEC : DEFAULT_P2_SPEC;
    const nextSpec = normalizeTopSpec(rawSpec, fallback);
    const specs: [TopSpec, TopSpec] =
      player === 0
        ? [nextSpec, this.state.specs[1]]
        : [this.state.specs[0], nextSpec];
    this.state = { ...this.state, specs };
    this.persistAndNotify();
  }

  applyShareHash(hash: string): boolean {
    const shared = decodeShareHash(hash);
    if (!shared) return false;
    this.state = {
      ...this.state,
      specs: [cloneSpec(shared[0]), cloneSpec(shared[1])],
    };
    this.persistAndNotify();
    return true;
  }

  setMode(mode: Mode): void {
    this.state = { ...this.state, mode };
    this.persistAndNotify();
  }

  updateSettings(patch: Partial<Settings>): void {
    this.state = {
      ...this.state,
      settings: { ...this.state.settings, ...patch },
    };
    this.persistAndNotify();
  }

  recordMatch(result: MatchResult): void {
    const prev = this.state.record;
    const next: MatchRecord = { ...prev };
    if (result.winner === 0) {
      next.wins += 1;
      next.streak += 1;
      next.bestStreak = Math.max(next.bestStreak, next.streak);
    } else if (result.winner === 1) {
      next.losses += 1;
      next.streak = 0;
    } else {
      next.draws += 1;
    }
    this.state = {
      ...this.state,
      record: next,
      lastResult: result,
    };
    this.persistAndNotify();
  }

  resetRecord(): void {
    this.state = {
      ...this.state,
      record: createDefaultRecord(),
    };
    this.persistAndNotify();
  }
}

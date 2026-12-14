import type { Stats, TopSpec } from '../contracts';
import type { TopTypeLabel } from './index';

const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

function fnv1a32(input: string, salt: number): number {
  let hash = (FNV_OFFSET ^ salt) >>> 0;
  for (const ch of input) {
    const cp = ch.codePointAt(0) ?? 0;
    hash ^= cp & 0xff;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
    hash ^= (cp >>> 8) & 0xff;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
    hash ^= (cp >>> 16) & 0xff;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  // Avalanche mix
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  return hash >>> 0;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * True when all 4 ring emojis on the top match identically.
 */
export function isUniformRing(spec: TopSpec): boolean {
  return (
    spec.ring[0] !== '' &&
    spec.ring[0] === spec.ring[1] &&
    spec.ring[0] === spec.ring[2] &&
    spec.ring[0] === spec.ring[3]
  );
}

/**
 * Deterministic stats derived from the 5 emojis.
 * Base stats sum to 20 (each ~3..10); uniform 4-ring gets a genuine +0.4 bonus per stat.
 */
export function computeStats(spec: TopSpec): Stats {
  const key = `${spec.ring.join('|')}#${spec.core}`;
  const hA = fnv1a32(key, 0x13579bdf);
  const hD = fnv1a32(key, 0x2468ace0);
  const hS = fnv1a32(key, 0x9e3779b9);

  // Raw weights in [3.0, 10.0]
  const rawA = 3 + (hA % 701) / 100;
  const rawD = 3 + (hD % 701) / 100;
  const rawS = 3 + (hS % 701) / 100;

  const scale = 20 / (rawA + rawD + rawS);
  let atk = Math.max(3, Math.min(10, round1(rawA * scale)));
  let def = Math.max(3, Math.min(10, round1(rawD * scale)));
  let sta = round1(20 - atk - def);

  // Clamp sta cleanly into [3, 10] by adjusting the largest other stat if needed.
  if (sta < 3) {
    const diff = round1(3 - sta);
    if (atk >= def) atk = round1(atk - diff);
    else def = round1(def - diff);
    sta = 3;
  } else if (sta > 10) {
    const diff = round1(sta - 10);
    if (atk <= def) atk = round1(atk + diff);
    else def = round1(def + diff);
    sta = 10;
  }

  if (isUniformRing(spec)) {
    atk = round1(Math.min(10.5, atk + 0.4));
    def = round1(Math.min(10.5, def + 0.4));
    sta = round1(Math.min(10.5, sta + 0.4));
  }

  return { atk, def, sta };
}

/**
 * Classifies a stat block into one of the four archetypes.
 */
export function describeType(stats: Stats): TopTypeLabel {
  const max = Math.max(stats.atk, stats.def, stats.sta);
  const min = Math.min(stats.atk, stats.def, stats.sta);
  if (max - min < 1.2) return 'バランス型';
  if (stats.atk >= stats.def && stats.atk >= stats.sta) return '攻撃型';
  if (stats.def >= stats.atk && stats.def >= stats.sta) return '防御型';
  return '持久型';
}

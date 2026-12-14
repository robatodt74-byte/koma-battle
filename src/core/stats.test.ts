import { describe, expect, it } from 'vitest';
import type { TopSpec } from '../contracts';
import { computeStats, describeType, isUniformRing } from './index';

const EMOJI_BANK = [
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

describe('stats computation', () => {
  it('is deterministic and keeps base stats within bounds summing to 20', () => {
    const spec: TopSpec = { ring: ['👆', '👉', '👇', '👈'], core: '😁' };
    const s1 = computeStats(spec);
    const s2 = computeStats(spec);
    expect(s1).toEqual(s2);
    expect(isUniformRing(spec)).toBe(false);

    const sum = Number((s1.atk + s1.def + s1.sta).toFixed(1));
    expect(sum).toBe(20);
    expect(s1.atk).toBeGreaterThanOrEqual(3);
    expect(s1.atk).toBeLessThanOrEqual(10);
    expect(s1.def).toBeGreaterThanOrEqual(3);
    expect(s1.def).toBeLessThanOrEqual(10);
    expect(s1.sta).toBeGreaterThanOrEqual(3);
    expect(s1.sta).toBeLessThanOrEqual(10);
  });

  it('gives a real stat bonus when all 4 ring emojis are identical', () => {
    const uniform: TopSpec = { ring: ['🔥', '🔥', '🔥', '🔥'], core: '😈' };
    expect(isUniformRing(uniform)).toBe(true);
    const stats = computeStats(uniform);
    const total = stats.atk + stats.def + stats.sta;
    expect(total).toBeGreaterThan(20.5);
    expect(total).toBeLessThanOrEqual(22);
  });

  it('produces all four archetypes across emoji combinations', () => {
    const seen = new Set<string>();
    for (let i = 0; i < EMOJI_BANK.length; i++) {
      for (let j = 0; j < 6; j++) {
        const a = EMOJI_BANK[(i + j) % EMOJI_BANK.length];
        const b = EMOJI_BANK[(i * 3 + j) % EMOJI_BANK.length];
        const c = EMOJI_BANK[(i * 5 + j) % EMOJI_BANK.length];
        const d = EMOJI_BANK[(i * 7 + j) % EMOJI_BANK.length];
        const core = EMOJI_BANK[(i * 11 + j) % EMOJI_BANK.length];
        const stats = computeStats({ ring: [a, b, c, d], core });
        seen.add(describeType(stats));
      }
    }
    expect(seen.has('攻撃型')).toBe(true);
    expect(seen.has('防御型')).toBe(true);
    expect(seen.has('持久型')).toBe(true);
    expect(seen.has('バランス型')).toBe(true);
  });
});

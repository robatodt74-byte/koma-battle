import { describe, expect, it } from 'vitest';
import {
  DEFAULT_P1_SPEC,
  firstGrapheme,
  firstGraphemeFallback,
  isValidEmoji,
  normalizeTopSpec,
} from './index';

describe('emoji utilities', () => {
  it('treats ZWJ, skin tone, flags, and variation selectors as one grapheme', () => {
    expect(firstGrapheme('👨‍👩‍👧🔥')).toBe('👨‍👩‍👧');
    expect(firstGrapheme('👍🏽😎')).toBe('👍🏽');
    expect(firstGrapheme('🇯🇵🇺🇸')).toBe('🇯🇵');
    expect(firstGrapheme('⚔️🛡️')).toBe('⚔️');
    expect(firstGrapheme('🛡️🔥')).toBe('🛡️');

    expect(firstGraphemeFallback('👨‍👩‍👧🔥')).toBe('👨‍👩‍👧');
    expect(firstGraphemeFallback('👍🏽😎')).toBe('👍🏽');
    expect(firstGraphemeFallback('🇯🇵🇺🇸')).toBe('🇯🇵');
    expect(firstGraphemeFallback('⚔️🛡️')).toBe('⚔️');
  });

  it('rejects empty, whitespace-only, and control/format-only strings', () => {
    for (const bad of [
      '',
      '   ',
      '\t\n',
      '\u200b',
      '\u200d',
      '\u0007',
      '\u0000',
    ]) {
      expect(firstGrapheme(bad)).toBe('');
      expect(firstGraphemeFallback(bad)).toBe('');
      expect(isValidEmoji(bad)).toBe(false);
    }
    expect(isValidEmoji('  🔥  ')).toBe(true);
    expect(firstGrapheme('  \u200b🔥  ')).toBe('🔥');
  });

  it('normalizes partial specs with fallback values', () => {
    const normalized = normalizeTopSpec(
      { ring: ['🔥', '   ', '⚡⚡', ''], core: '  🤖 ' },
      DEFAULT_P1_SPEC,
    );
    expect(normalized).toEqual({
      ring: ['🔥', DEFAULT_P1_SPEC.ring[1], '⚡', DEFAULT_P1_SPEC.ring[3]],
      core: '🤖',
    });

    expect(normalizeTopSpec(null, DEFAULT_P1_SPEC)).toEqual(DEFAULT_P1_SPEC);
  });
});

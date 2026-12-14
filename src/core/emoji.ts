import type { Emoji, TopSpec } from '../contracts';
import { DEFAULT_P1_SPEC } from './config';

const HAS_VISIBLE_CHAR_RE = /[^\s\p{C}\p{M}]/u;
const COMBINING_OR_VS_RE = /\p{M}/u;

function isRegionalIndicator(cp: number): boolean {
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

function isSkinToneModifier(cp: number): boolean {
  return cp >= 0x1f3fb && cp <= 0x1f3ff;
}

function isTagChar(cp: number): boolean {
  return cp >= 0xe0020 && cp <= 0xe007f;
}

function isExtender(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return COMBINING_OR_VS_RE.test(ch) || isSkinToneModifier(cp) || isTagChar(cp);
}

/**
 * Fallback grapheme cluster extractor used when `Intl.Segmenter` is unavailable.
 */
export function firstGraphemeFallback(input: string): Emoji {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  const cps = Array.from(trimmed);
  let i = 0;
  while (i < cps.length && !HAS_VISIBLE_CHAR_RE.test(cps[i])) {
    i += 1;
  }
  if (i >= cps.length) return '';

  let cluster = cps[i];
  const firstCp = cps[i].codePointAt(0) ?? 0;
  i += 1;

  if (isRegionalIndicator(firstCp)) {
    if (i < cps.length && isRegionalIndicator(cps[i].codePointAt(0) ?? 0)) {
      cluster += cps[i];
    }
    return cluster;
  }

  while (i < cps.length) {
    while (i < cps.length && isExtender(cps[i])) {
      cluster += cps[i];
      i += 1;
    }
    if (
      i + 1 < cps.length &&
      cps[i] === '\u200d' &&
      HAS_VISIBLE_CHAR_RE.test(cps[i + 1])
    ) {
      cluster += cps[i] + cps[i + 1];
      i += 2;
      continue;
    }
    break;
  }

  return HAS_VISIBLE_CHAR_RE.test(cluster) ? cluster : '';
}

/**
 * Extracts the first visible grapheme cluster from `input`.
 * Returns `''` for empty, whitespace-only, or control/format-only input.
 */
export function firstGrapheme(input: string): Emoji {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter('ja', { granularity: 'grapheme' });
    for (const part of seg.segment(trimmed)) {
      if (HAS_VISIBLE_CHAR_RE.test(part.segment)) {
        return part.segment;
      }
    }
    return '';
  }

  return firstGraphemeFallback(trimmed);
}

/**
 * Returns `true` when `input` yields a valid non-empty visible grapheme.
 */
export function isValidEmoji(input: string): boolean {
  return firstGrapheme(input).length > 0;
}

/**
 * Normalizes a partial or untrusted `TopSpec` using `firstGrapheme` and `fallback`.
 */
export function normalizeTopSpec(
  spec: Partial<TopSpec> | null | undefined,
  fallback: TopSpec = DEFAULT_P1_SPEC,
): TopSpec {
  const safeSlot = (raw: unknown, fb: Emoji): Emoji => {
    const parsed = typeof raw === 'string' ? firstGrapheme(raw) : '';
    if (parsed) return parsed;
    return firstGrapheme(fb) || '❔';
  };

  const ring: [Emoji, Emoji, Emoji, Emoji] = [
    safeSlot(spec?.ring?.[0], fallback.ring[0]),
    safeSlot(spec?.ring?.[1], fallback.ring[1]),
    safeSlot(spec?.ring?.[2], fallback.ring[2]),
    safeSlot(spec?.ring?.[3], fallback.ring[3]),
  ];
  const core = safeSlot(spec?.core, fallback.core);
  return { ring, core };
}

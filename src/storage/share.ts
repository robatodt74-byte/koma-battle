import type { Emoji, TopSpec } from '../contracts';
import { firstGrapheme, isValidEmoji } from '../core';

function encodeSpec(spec: TopSpec): string {
  const parts = [...spec.ring, spec.core].map((g) => encodeURIComponent(g));
  return parts.join(',');
}

function decodeSpec(rawParam: string): TopSpec | null {
  if (!rawParam) return null;
  const segments = rawParam.split(',');
  if (segments.length !== 5) return null;

  const emojis: Emoji[] = [];
  for (const seg of segments) {
    if (!seg) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return null;
    }
    const grapheme = firstGrapheme(decoded);
    if (!grapheme || grapheme !== decoded.trim() || !isValidEmoji(grapheme)) {
      return null;
    }
    emojis.push(grapheme);
  }

  return {
    ring: [emojis[0], emojis[1], emojis[2], emojis[3]],
    core: emojis[4],
  };
}

/**
 * Encodes both players' tops into a `#p1=...&p2=...` URL hash fragment.
 */
export function encodeShareHash(specs: readonly [TopSpec, TopSpec]): string {
  return `#p1=${encodeSpec(specs[0])}&p2=${encodeSpec(specs[1])}`;
}

/**
 * Decodes `#p1=...&p2=...` from `window.location.hash`.
 * Returns `null` if either player spec is missing or invalid.
 */
export function decodeShareHash(hash: string): [TopSpec, TopSpec] | null {
  if (typeof hash !== 'string' || !hash) return null;
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!trimmed) return null;

  let rawP1: string | null = null;
  let rawP2: string | null = null;

  for (const pair of trimmed.split('&')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const key = pair.slice(0, eq);
    const val = pair.slice(eq + 1);
    if (key === 'p1') rawP1 = val;
    else if (key === 'p2') rawP2 = val;
  }

  if (rawP1 === null || rawP2 === null) return null;
  const p1 = decodeSpec(rawP1);
  const p2 = decodeSpec(rawP2);
  if (!p1 || !p2) return null;
  return [p1, p2];
}

export function buildShareUrl(
  specs: readonly [TopSpec, TopSpec],
  baseUrl?: string,
): string {
  const hash = encodeShareHash(specs);
  if (baseUrl) {
    return `${baseUrl.split('#')[0]}${hash}`;
  }
  if (typeof window !== 'undefined') {
    return `${window.location.href.split('#')[0]}${hash}`;
  }
  return hash;
}

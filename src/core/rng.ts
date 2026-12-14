export interface Rng {
  next(): number;
  range(min: number, max: number): number;
}

/**
 * Deterministic Mulberry32 PRNG seeded by a 32-bit unsigned integer.
 */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function range(min: number, max: number): number {
    return min + (max - min) * next();
  }

  return { next, range };
}

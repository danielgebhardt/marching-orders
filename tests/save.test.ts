import { describe, expect, it } from 'vitest';
import { isOpen, regrade, type Save } from '../src/game/save';

const save = (stars: Record<string, number>, best: Record<string, number>): Save => ({
  v: 1,
  stars,
  best,
  sound: true,
  haptics: true,
  symbols: false,
});

describe('regrade', () => {
  it('raises clears that now earn more under the grace rule, once', () => {
    const s = save({ a: 2, b: 1, c: 2, d: 3, e: 1 }, { a: 11, b: 13, c: 12, d: 10, e: 11 });
    // a: 1 over par, was 2 -> 3. b: 3 over, was 1 -> 2. c: 2 over, stays 2.
    // d: at par, stays 3. e: 1 over but only 1 star (a hint was used) -> stays 1.
    expect(regrade(s, { a: 10, b: 10, c: 10, d: 10, e: 10 })).toBe(true);
    expect(s.stars).toEqual({ a: 3, b: 2, c: 2, d: 3, e: 1 });
    expect(regrade(s, { a: 10, b: 10, c: 10, d: 10, e: 10 })).toBe(false);
  });

  it('marks a fresh save as done and keeps unlocking intact', () => {
    const s = save({}, {});
    expect(regrade(s, { a: 3 })).toBe(true);
    expect(s.grace).toBe(true);
    expect(isOpen(s, ['a', 'b', 'c'], 1)).toBe(true);
  });
});

describe('sets', () => {
  const ids = Array.from({ length: 90 }, (_, i) => `l${i}`);
  it('opens a set after five clears in the one before, each from its first level', () => {
    const s = save({}, {});
    expect(isOpen(s, ids, 0)).toBe(true);
    expect(isOpen(s, ids, 1)).toBe(true);
    expect(isOpen(s, ids, 2)).toBe(false);
    expect(isOpen(s, ids, 30)).toBe(false);
    for (const i of [0, 3, 6, 9]) s.stars[ids[i]] = 3;
    expect(isOpen(s, ids, 11)).toBe(true);
    expect(isOpen(s, ids, 12)).toBe(false);
    expect(isOpen(s, ids, 30)).toBe(false);
    s.stars[ids[27]] = 1;
    expect(isOpen(s, ids, 29)).toBe(true);
    expect(isOpen(s, ids, 30)).toBe(true);
    expect(isOpen(s, ids, 31)).toBe(true);
    expect(isOpen(s, ids, 32)).toBe(false);
    expect(isOpen(s, ids, 60)).toBe(false);
    expect(isOpen(s, ids, 75, true)).toBe(true);
  });
});

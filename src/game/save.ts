/** Progress, keyed by permanent level id. */
import { stars } from '../core/game';
import { OPEN_AFTER, SETS, SET_START, setOf } from '../core/sets';
import { storeGet, storeSet } from './platform';

export interface Save {
  v: 1;
  stars: Record<string, number>;
  best: Record<string, number>;
  sound: boolean;
  haptics: boolean;
  symbols: boolean;
  /** Set once stars were re-graded for the one-tap grace (Dec 2026). */
  grace?: boolean;
}

const KEY = 'marching-orders-save';

export function loadSave(): Save {
  const blank: Save = { v: 1, stars: {}, best: {}, sound: true, haptics: true, symbols: false };
  try {
    const raw = storeGet(KEY);
    if (!raw) return blank;
    const s = JSON.parse(raw);
    return { ...blank, ...s, stars: { ...s.stars }, best: { ...s.best } };
  } catch {
    return blank;
  }
}

export function writeSave(s: Save) {
  storeSet(KEY, JSON.stringify(s));
}

/**
 * One-time re-grade when the star thresholds gained a tap of grace. A saved
 * grade is raised only when it matches the old grade of the best tap count,
 * so clears whose stars were cut by hints or spare chambers keep theirs.
 */
export function regrade(s: Save, par: Record<string, number>): boolean {
  if (s.grace) return false;
  s.grace = true;
  for (const [id, got] of Object.entries(s.stars)) {
    const best = s.best[id];
    const p = par[id];
    if (best === undefined || p === undefined) continue;
    const old = best <= p ? 3 : best <= p + 2 ? 2 : 1;
    if (got === old) s.stars[id] = Math.max(got, stars(best, p, 0));
  }
  return true;
}

/** How many levels of set k are cleared. */
export function clearedIn(s: Save, ids: string[], k: number): number {
  let n = 0;
  for (let i = SET_START[k]; i < SET_START[k] + SETS[k].count && i < ids.length; i++) if (s.stars[ids[i]]) n++;
  return n;
}

/** A set opens once OPEN_AFTER levels of the set before it are cleared. */
export function setOpen(s: Save, ids: string[], k: number, all = false): boolean {
  return all || k === 0 || clearedIn(s, ids, k - 1) >= OPEN_AFTER;
}

/** Within an open set, a level opens once a level at most two before it is cleared. */
export function isOpen(s: Save, ids: string[], i: number, all = false): boolean {
  if (all) return true;
  const k = setOf(i);
  if (!setOpen(s, ids, k)) return false;
  const start = SET_START[k];
  if (i === start) return true;
  let furthest = start - 1;
  for (let j = start; j < start + SETS[k].count && j < ids.length; j++) if (s.stars[ids[j]]) furthest = j;
  return i <= furthest + 2;
}

/** A fingerprint of everything that decides how a level plays (not its name or tip). */
import type { LevelDef } from './types';

export function levelHash(lv: Pick<LevelDef, 'art' | 'slots' | 'columns' | 'par' | 'solution'>): string {
  const key = JSON.stringify([lv.art, lv.slots, lv.columns.map((c) => c.map((s) => [s.c, s.n, s.hidden ? 1 : 0])), lv.par, lv.solution]);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const k = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ k, 16777619) >>> 0;
    h2 = Math.imul(h2 + k, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

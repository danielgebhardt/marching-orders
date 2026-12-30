/** A fingerprint of everything that decides how a level plays (not its name or tip). */
import type { LevelDef, Playable } from './types';

export function levelHash(lv: Playable & Pick<LevelDef, 'par' | 'solution'>): string {
  const parts: unknown[] = [lv.art, lv.slots, lv.columns.map((c) => c.map((s) => s.then ? [s.c, s.n, s.hidden ? 1 : 0, s.then.c, s.then.n] : [s.c, s.n, s.hidden ? 1 : 0])), lv.par, lv.solution];
  // newer fields only when present, so older levels keep their hashes
  if (lv.under) parts.push({ under: lv.under });
  if (lv.locks) parts.push({ locks: lv.locks.map((l) => [l.t, l.x, l.y]) });
  if (lv.ice) parts.push({ ice: lv.ice.map((f) => [f.x, f.y, f.n]) });
  if (lv.picks) parts.push({ picks: lv.picks.map((p) => [p.x, p.y, p.d, p.n]) });
  if (lv.seats) parts.push({ seats: lv.seats });
  const key = JSON.stringify(parts);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const k = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ k, 16777619) >>> 0;
    h2 = Math.imul(h2 + k, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** Shared by the mechanic tests: a small level, and a brute-force check on the solver. */
import { EMPTY, rulesOf } from '../src/core/board';
import { moves } from '../src/core/solver';
import type { LevelDef } from '../src/core/types';

export const lv = (o: Partial<LevelDef> & Pick<LevelDef, 'art' | 'columns'>): LevelDef => ({
  id: 't',
  name: 't',
  slots: 2,
  par: 0,
  solution: [],
  ...o,
});

/** Breadth-first search over the same moves: the true shortest tap count. */
export function bfs(level: LevelDef): number | null {
  const r = rulesOf(level);
  type S = { cells: Int8Array; heads: number[]; rest: [number, number][] };
  const key = (s: S) => `${[...s.cells].join(',')}|${s.heads}|${JSON.stringify(s.rest)}`;
  let front: S[] = [{ cells: r.cells, heads: level.columns.map(() => 0), rest: [] }];
  const seen = new Set(front.map(key));
  for (let d = 0; d < 40 && front.length; d++) {
    const next: S[] = [];
    for (const s of front) {
      if (s.cells.every((c) => c === EMPTY)) return d;
      for (const m of moves(s, r)) {
        const k = key(m);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push(m);
      }
    }
    front = next;
  }
  return null;
}

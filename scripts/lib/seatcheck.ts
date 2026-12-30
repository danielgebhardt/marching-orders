import { Game } from '../../src/core/game';
import { chamberOf } from '../../src/core/moves';
import { randomClearRate, solve } from '../../src/core/solver';
import type { LevelDef } from '../../src/core/types';

type Lv = Omit<LevelDef, 'id' | 'name' | 'tip'>;

/** Does this run of taps clear the level, one squad at a time? */
export function clears(lv: Lv, solution: string[]): boolean {
  const g = new Game({ id: '', name: '', ...lv });
  for (const mv of solution) {
    if (mv[0] === 't') {
      if (!g.sendTunnel(Number(mv.slice(1)))) return false;
    } else {
      if (!g.sendRest(chamberOf(mv, g.slots))) return false;
    }
    g.settle();
  }
  return g.status === 'won';
}

/**
 * Does the paint on a level's chambers matter, both ways?
 * - used: without the painted chambers, the stored solution jams.
 * - restricts: open to everyone, the shortest solution found would jam once
 *   they are painted; or, on gentle levels with few ways to go wrong, clearly
 *   more random players would get through (at least 1 in 10 more).
 * - saves: how much lower par would be with them open to everyone.
 */
export function paintMatters(lv: Lv, maxNodes = 400000): { used: boolean; restricts: boolean; saves: number } {
  const { seats, ...plain } = lv;
  const used = !clears({ ...plain, slots: lv.slots - (seats?.length ?? 0) }, lv.solution);
  const open = solve(plain, maxNodes);
  if (!open || open === 'limit') return { used, restricts: false, saves: 0 };
  return { used, restricts: !clears(lv, open.solution) || randomClearRate(plain, 400, 5) - randomClearRate(lv, 400, 5) >= 0.1, saves: lv.par - open.par };
}

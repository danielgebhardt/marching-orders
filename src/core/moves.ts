/**
 * Moves as text, the way solutions and hints are stored: "t<tunnel>" sends a
 * tunnel's front squad, "r<colour>:<crumbs>" re-sends a resting one. A resting
 * squad with a second helping still to come adds ":<colour>:<crumbs>" for it.
 */
import { packed } from './board';
import type { Game } from './game';
import type { SolveFrom } from './solver';

/** What a move needs to know about a resting squad. */
export interface Resting {
  c: number;
  n: number;
  then?: { c: number; n: number };
}

export const restMove = (r: Resting) => `r${packed(r).join(':')}`;

/** The tunnel a move sends from, or -1 if it re-sends a resting squad. */
export const tunnelOf = (mv: string) => (mv[0] === 't' ? Number(mv.slice(1)) : -1);

/** The chamber whose squad a move re-sends, or -1. */
export const chamberOf = (mv: string, slots: (Resting | null | undefined)[]) =>
  slots.findIndex((r) => !!r && restMove(r) === mv);

/** Where a game stands, for the solver. Only meaningful while nothing is marching. */
export const positionOf = (g: Game): SolveFrom => ({
  cells: g.cells,
  heads: g.level.columns.map((c, i) => c.length - g.tunnels[i].length),
  rest: g.slots.flatMap((r) => (r ? [packed(r)] : [])),
});

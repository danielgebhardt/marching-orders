/// <reference lib="webworker" />
import { solve, type SolveFrom } from '../core/solver';
import type { LevelDef } from '../core/types';

self.onmessage = (e: MessageEvent<{ level: LevelDef; slots: number; from: SolveFrom }>) => {
  const { level, slots, from } = e.data;
  // the shortest way on, or failing that quickly, any way on that still clears it
  let sol = solve({ ...level, slots }, 40000, from);
  if (sol === 'limit') sol = solve({ ...level, slots }, 150000, from, 3);
  self.postMessage(sol === 'limit' ? 'limit' : sol ? (sol.solution[0] ?? null) : null);
};

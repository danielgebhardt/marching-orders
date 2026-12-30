/** Placing toothpicks (levels 151-180), and checking that each one earns its place. */
import { EMPTY, crumbCount, geometry, lap, parsePlate, pickEdges, shutIn } from '../../src/core/board';
import { solve } from '../../src/core/solver';
import type { LevelDef, Pick as Toothpick } from '../../src/core/types';

/** Toothpicks for the k-th level of the set (0-29). */
export const pickCount = (k: number) => (k < 2 ? 1 : k < 6 ? 2 : k < 12 ? 3 : k < 18 ? 4 : k < 24 ? 5 : 6);

/** n toothpicks between crumbs, never touching each other, and never shutting a crumb in. */
export function placePicks(pic: { art: string[]; under?: string[] }, n: number, rnd: () => number): Toothpick[] {
  const { w, h, cells } = parsePlate(pic);
  const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const picks: Toothpick[] = [];
  const used = new Set<string>();
  for (let guard = 0; guard < 400 && picks.length < n; guard++) {
    const d = rnd() < 0.5 ? 'h' : 'v';
    const len = ri(2, Math.max(w, h) >= 10 ? 5 : 4);
    const p: Toothpick = d === 'v' ? { x: ri(1, w - 1), y: ri(0, h - len), d, n: len } : { x: ri(0, w - len), y: ri(1, h - 1), d, n: len };
    const points = Array.from({ length: len + 1 }, (_, k) => (d === 'v' ? `${p.x},${p.y + k}` : `${p.x + k},${p.y}`));
    if (points.some((q) => used.has(q))) continue;
    // stuck into the food: crumbs on both sides nearly all along it
    const edges = [...pickEdges(w, [p])].map((e) => e.split(',').map(Number));
    if (edges.filter(([a, b]) => cells[a] !== EMPTY && cells[b] !== EMPTY).length < len - (len > 2 ? 1 : 0)) continue;
    if (shutIn(cells, geometry(w, h, [...picks, p])).length) continue;
    picks.push(p);
    for (const q of points) used.add(q);
  }
  return picks;
}

type Solved = Pick<LevelDef, 'art' | 'under' | 'columns' | 'slots' | 'picks' | 'par' | 'solution'>;

/** Does this order of taps clear the plate with a different set of toothpicks? */
function clears(lv: Solved, picks: Toothpick[]): boolean {
  const { w, h, cells } = parsePlate(lv);
  const g = geometry(w, h, picks);
  const heads = lv.columns.map(() => 0);
  const rest: string[] = [];
  for (const mv of lv.solution) {
    let c: number;
    let n: number;
    if (mv[0] === 't') {
      const t = Number(mv.slice(1));
      ({ c, n } = lv.columns[t][heads[t]++]);
    } else {
      const j = rest.indexOf(mv.slice(1));
      if (j < 0) return false;
      rest.splice(j, 1);
      [c, n] = mv.slice(1).split(':').map(Number);
    }
    const left = lap(cells, g, c, n);
    if (left > 0) {
      if (rest.length >= lv.slots) return false;
      rest.push(`${c}:${left}`);
    }
  }
  return crumbCount(cells) === 0;
}

/** Taking these toothpicks away breaks the stored solution, or changes par. */
export function matters(lv: Solved, without: Toothpick[], maxNodes = 120000): boolean {
  const picks = (lv.picks ?? []).filter((p) => !without.includes(p));
  if (!clears(lv, picks)) return true;
  const s = solve({ ...lv, picks }, maxNodes);
  return s !== null && s !== 'limit' && s.par !== lv.par;
}

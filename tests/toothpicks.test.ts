import { describe, expect, it } from 'vitest';
import { checkLevel, firstVisible, geometry, lap, parsePlate, pickEdges, shutIn } from '../src/core/board';
import { Game } from '../src/core/game';
import { levelHash } from '../src/core/levelhash';
import { SETS, SET_START } from '../src/core/sets';
import { solve } from '../src/core/solver';
import type { LevelDef, Pick as Toothpick } from '../src/core/types';
import data from '../src/levels/levels.json';
import { matters } from '../scripts/lib/toothpicks';
import { bfs, lv } from './helpers';

const station = (g: ReturnType<typeof geometry>, side: string, line0: number) => g.stations.find((s) => s.side === side && s.line[0] === line0)!;

describe('toothpicks', () => {
  it('cut the view from both sides, and only across the toothpick', () => {
    // a toothpick between columns 0 and 1, beside the top row only
    const g = geometry(3, 2, [{ x: 1, y: 0, d: 'v', n: 1 }]);
    expect(station(g, 'left', 0).line).toEqual([0]);
    expect(station(g, 'right', 2).line).toEqual([2, 1]);
    expect(station(g, 'left', 3).line).toEqual([3, 4, 5]);
    expect(station(g, 'top', 0).line).toEqual([0, 3]);
  });

  it('a horizontal toothpick cuts columns', () => {
    const g = geometry(2, 3, [{ x: 0, y: 1, d: 'h', n: 2 }]);
    expect(station(g, 'top', 0).line).toEqual([0]);
    expect(station(g, 'bottom', 4).line).toEqual([4, 2]);
    expect(station(g, 'left', 0).line).toEqual([0, 1]);
    expect([...pickEdges(2, [{ x: 0, y: 1, d: 'h', n: 2 }])]).toEqual(['0,2', '1,3']);
  });

  it('do not leak into other levels of the same size', () => {
    geometry(3, 2, [{ x: 1, y: 0, d: 'v', n: 2 }]);
    for (const s of geometry(3, 2).stations) expect(s.line.length).toBe(s.side === 'left' || s.side === 'right' ? 3 : 2);
  });

  it('still block the view once the crumbs beside them are gone', () => {
    const { cells } = parsePlate({ art: ['.R.'] });
    const g = geometry(3, 1, [{ x: 1, y: 0, d: 'v', n: 1 }]);
    expect(firstVisible(cells, station(g, 'left', 0))).toBe(-1);
    expect(firstVisible(cells, station(g, 'right', 2))).toBe(1);
  });

  it('change what a squad can carry in one lap', () => {
    // the red in the middle is only open to the left, behind the green one, once the other three sides are shut
    const art = ['GGG', 'GRG', 'GGG'];
    const picks: Toothpick[] = [{ x: 1, y: 1, d: 'h', n: 1 }, { x: 1, y: 2, d: 'h', n: 1 }, { x: 2, y: 1, d: 'v', n: 1 }];
    const { cells } = parsePlate({ art });
    cells[1] = cells[5] = cells[7] = -1;
    expect(lap(cells.slice(), { g: geometry(3, 3), ice: [] }, 0, 1)).toBe(0);
    expect(lap(cells.slice(), { g: geometry(3, 3, picks), ice: [] }, 0, 1)).toBe(1);
    cells[3] = -1;
    expect(lap(cells, { g: geometry(3, 3, picks), ice: [] }, 0, 1)).toBe(0);
  });

  it('the live game uses them too', () => {
    const level = lv({ art: ['RRR'], columns: [[{ c: 0, n: 3 }]], picks: [{ x: 1, y: 0, d: 'v', n: 1 }] });
    checkLevel(level);
    const g = new Game(level);
    expect(g.g.stations.some((s) => s.side === 'left' && s.line.length === 1)).toBe(true);
    g.sendTunnel(0);
    g.settle();
    expect(g.status).toBe('won');
  });

  it('checkLevel rejects toothpicks on the rim, overlapping ones and shut-in crumbs', () => {
    const base = { art: ['RRR', 'RRR', 'RRR'], columns: [[{ c: 0, n: 9 }]], slots: 1 };
    const bad = (picks: Toothpick[]) => expect(() => checkLevel({ ...base, picks })).toThrow();
    checkLevel({ ...base, picks: [{ x: 1, y: 0, d: 'v', n: 3 }] });
    bad([{ x: 0, y: 0, d: 'v', n: 2 }]);
    bad([{ x: 3, y: 0, d: 'v', n: 2 }]);
    bad([{ x: 0, y: 3, d: 'h', n: 2 }]);
    bad([{ x: 1, y: 2, d: 'v', n: 2 }]);
    bad([{ x: 1, y: 0, d: 'v', n: 2 }, { x: 1, y: 1, d: 'v', n: 2 }]);
    const box: Toothpick[] = [{ x: 1, y: 1, d: 'v', n: 1 }, { x: 2, y: 1, d: 'v', n: 1 }, { x: 1, y: 1, d: 'h', n: 1 }, { x: 1, y: 2, d: 'h', n: 1 }];
    bad(box);
    expect(shutIn(parsePlate(base).cells, geometry(3, 3, box))).toEqual([4]);
  });

  it('are hashed only when present', () => {
    const plain = lv({ art: ['RR'], columns: [[{ c: 0, n: 2 }]] });
    expect(levelHash({ ...plain, picks: undefined })).toBe(levelHash(plain));
    expect(levelHash({ ...plain, picks: [{ x: 1, y: 0, d: 'v', n: 1 }] })).not.toBe(levelHash(plain));
  });
});

describe('solver vs brute force on random plates with toothpicks', () => {
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const ri = (n: number) => Math.floor(rnd() * n);
  let made = 0;
  let felt = 0;
  while (made < 120) {
    const W = 3 + ri(2);
    const H = 3 + ri(2);
    const art = Array.from({ length: H }, () => Array.from({ length: W }, () => 'RGB'[ri(3)]).join(''));
    const picks: Toothpick[] = Array.from({ length: 2 + ri(3) }, () =>
      rnd() < 0.5 ? { x: 1 + ri(W - 1), y: ri(H - 1), d: 'v', n: 2 } : { x: ri(W - 1), y: 1 + ri(H - 1), d: 'h', n: 2 },
    );
    const counts = [0, 0, 0];
    for (const ch of art.join('')) counts['RGB'.indexOf(ch)]++;
    const columns: LevelDef['columns'] = [[], []];
    counts.forEach((k, i) => {
      const c = [0, 3, 4][i];
      if (k > 2) columns[ri(2)].push({ c, n: k - 2 }, { c, n: 2 });
      else if (k) columns[ri(2)].push({ c, n: k });
    });
    const level = lv({ art, columns, picks, slots: 1 + ri(2) });
    try {
      checkLevel(level);
    } catch {
      continue; // overlapping toothpicks or a shut-in crumb
    }
    const t = made++;
    const b = bfs(level);
    if (b !== bfs({ ...level, picks: undefined })) felt++;
    it(`case ${t}`, () => {
      const s = solve(level);
      expect(s === null ? null : s === 'limit' ? 'limit' : s.par).toBe(b);
    });
  }
  it('the sample includes plates where the toothpicks change the answer', () => expect(felt).toBeGreaterThan(10));
});

describe('levels 151-180', () => {
  const k = SETS.findIndex((s) => s.id === 'picks');
  const mine = (data as LevelDef[]).slice(SET_START[k], SET_START[k] + SETS[k].count);

  it('is a full set, and only this set has toothpicks', () => {
    expect(SET_START[k]).toBe(150);
    expect(mine.length).toBe(30);
    expect((data as LevelDef[]).filter((l) => l.picks?.length).map((l) => l.id)).toEqual(mine.map((l) => l.id));
  });

  for (const l of mine)
    it(`${l.name}: every toothpick matters`, () => {
      expect(matters(l, l.picks!)).toBe(true);
      for (const p of l.picks!) expect(matters(l, [p])).toBe(true);
    });
});

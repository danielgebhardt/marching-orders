/** Second Helpings: squads that carry one colour, then another. */
import { describe, expect, it } from 'vitest';
import { checkLevel, countColours, march, parsePlate, rulesOf } from '../src/core/board';
import { Game } from '../src/core/game';
import { levelHash } from '../src/core/levelhash';
import { chamberOf, positionOf, restMove } from '../src/core/moves';
import { solve } from '../src/core/solver';
import type { LevelDef, Squad } from '../src/core/types';
import data from '../src/levels/levels.json';
import { helpingsMatter } from '../scripts/lib/second';
import { bfs, lv } from './helpers';

const R = 0;
const G = 3;
const play = (g: Game, mv: string) => {
  if (mv[0] === 't') g.sendTunnel(Number(mv.slice(1)));
  else g.sendRest(chamberOf(mv, g.slots));
  return g.settle();
};

describe('second helpings', () => {
  it('moves on to the second colour on the same lap, then goes home', () => {
    const level = lv({ art: ['RG'], columns: [[{ c: R, n: 1, then: { c: G, n: 1 } }]] });
    checkLevel(level);
    const g = new Game(level);
    const ev = play(g, 't0');
    expect(ev.filter((e) => ['take', 'switch', 'home', 'won'].includes(e.t)).map((e) => e.t)).toEqual(['take', 'switch', 'take', 'home', 'won']);
    expect(g.taps).toBe(1);
    expect(solve(level)).toMatchObject({ par: 1, solution: ['t0'] });
  });

  it('takes nothing of the second colour until the first is done', () => {
    // red is walled in by green, so the squad comes home with both helpings to go
    const level = lv({ art: ['GGG', 'GRG', 'GGG'], columns: [[{ c: R, n: 1, then: { c: G, n: 2 } }, { c: G, n: 6 }]] });
    const g = new Game(level);
    play(g, 't0');
    expect(g.crumbsLeft).toBe(9);
    expect(g.slots[0]).toMatchObject({ c: R, n: 1, then: { c: G, n: 2 } });
    expect(restMove(g.slots[0]!)).toBe('r0:1:3:2');
    expect(positionOf(g).rest).toEqual([[R, 1, G, 2]]);
  });

  it('looks for the second colour only from the next station on', () => {
    // one station sees red with green behind it: the green has to wait for a later station
    const { cells } = parsePlate({ art: ['G', 'R'] });
    const r = rulesOf(lv({ art: ['G', 'R'], columns: [] }));
    expect(r.g.stations[0].line).toEqual([1, 0]);
    expect(march(cells, { g: { ...r.g, stations: r.g.stations.slice(0, 1) }, ice: [] }, [R, 1, G, 1])).toEqual([G, 1]);
  });

  it('rests as an ordinary squad once it is on its second colour', () => {
    // red goes at the first station; the greens behind the blues stay out of sight
    const level = lv({
      art: ['BBBBB', 'BBGBB', 'BBRBB'],
      columns: [[{ c: R, n: 1, then: { c: G, n: 1 } }, { c: 4, n: 13 }]],
    });
    const g = new Game(level);
    g.cells[7] = 4; // cover the green for this lap
    play(g, 't0');
    expect(g.slots[0]).toMatchObject({ c: G, n: 1 });
    expect(g.slots[0]!.then).toBeUndefined();
    expect(restMove(g.slots[0]!)).toBe('r3:1');
  });

  it('checkLevel counts both helpings and rejects bad ones', () => {
    const with2 = (then: Squad['then'], n = 1) => lv({ art: ['RG'], columns: [[{ c: R, n, then }]] });
    expect(() => checkLevel(with2({ c: G, n: 1 }))).not.toThrow();
    expect(() => checkLevel(with2({ c: G, n: 2 }))).toThrow();
    expect(() => checkLevel(with2({ c: R, n: 1 }))).toThrow();
    expect(() => checkLevel(with2({ c: 10, n: 1 }))).toThrow();
    expect(() => checkLevel(with2({ c: G, n: 0 }))).toThrow();
  });

  it('is part of the level hash, and only when present', () => {
    const a = lv({ art: ['RG'], columns: [[{ c: R, n: 1, then: { c: G, n: 1 } }]] });
    const plain = lv({ art: ['RG'], columns: [[{ c: R, n: 1 }]] });
    expect(levelHash(a)).not.toBe(levelHash(plain));
    expect(levelHash(lv({ art: ['RG'], columns: [[{ c: R, n: 1, then: undefined }]] }))).toBe(levelHash(plain));
  });

  it('starting again gives every squad both helpings back', () => {
    const level = lv({ art: ['RG'], columns: [[{ c: R, n: 1, then: { c: G, n: 1 } }]] });
    play(new Game(level), 't0');
    expect(level.columns).toEqual([[{ c: R, n: 1, then: { c: G, n: 1 } }]]);
  });

  it('the stuck check counts a double that can finish both helpings as a way out', () => {
    const level = lv({
      art: ['RRR', 'RGR', 'RRR', 'BBB'],
      slots: 1,
      columns: [[{ c: G, n: 1 }, { c: 4, n: 3, then: { c: R, n: 1 } }, { c: R, n: 7 }]],
    });
    const g = new Game(level);
    const ev = play(g, 't0');
    expect(g.slots[0]).toMatchObject({ c: G, n: 1 });
    expect(ev.some((e) => e.t === 'stuck')).toBe(false);
  });
});

describe('solver vs brute force on random plates with doubles', () => {
  let seed = 777;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const ri = (n: number) => Math.floor(rnd() * n);
  const seen = { solved: 0, doubleRests: 0 };
  for (let t = 0; t < 260; t++) {
    // small plates at first, then ones big enough to wall crumbs in
    const big = t >= 60;
    const W = big ? 4 + ri(2) : 2 + ri(3);
    const H = big ? 4 + ri(2) : 2 + ri(2);
    const art = Array.from({ length: H }, () => Array.from({ length: W }, () => 'RGB'[ri(3)]).join(''));
    const singles = countColours(parsePlate({ art }).cells).flatMap((k, c): Squad[] =>
      !k ? [] : k > 2 ? [{ c, n: k - (k >> 1) }, { c, n: k >> 1 }] : [{ c, n: k }],
    );
    const columns: Squad[][] = [[], []];
    while (singles.length) {
      const [s] = singles.splice(ri(singles.length), 1);
      const j = rnd() < 0.7 ? singles.findIndex((o) => o.c !== s.c) : -1;
      const o = j >= 0 ? singles.splice(j, 1)[0] : undefined;
      columns[ri(2)].push(o ? { ...s, then: o } : s);
    }
    const level = lv({ art, columns, slots: big ? 1 : 1 + ri(2) });
    it(`case ${t}`, () => {
      checkLevel(level);
      const s = solve(level);
      expect(s === null ? null : s === 'limit' ? 'limit' : s.par).toBe(bfs(level));
      if (!s || s === 'limit') return;
      seen.solved++;
      if (s.solution.some((m) => m.split(':').length === 4)) seen.doubleRests++;
      // and the live game agrees with the solver, tap by tap
      const g = new Game(level);
      for (const mv of s.solution) play(g, mv);
      expect(g.status).toBe('won');
      expect(g.taps).toBe(s.par);
    });
  }
  it('covered solvable plates and re-sent doubles', () => {
    
    expect(seen.solved).toBeGreaterThan(80);
    expect(seen.doubleRests).toBeGreaterThan(10);
  });
});

describe('shipped Second Helpings levels', () => {
  it('there are 30, every one with a second helping', () => {
    const mine = (data as LevelDef[]).filter((l) => l.id.startsWith('second-'));
    expect(mine).toHaveLength(30);
    for (const l of mine) expect(l.columns.flat().some((s) => s.then), l.name).toBe(true);
  });
  for (const level of (data as LevelDef[]).filter((l) => l.id.startsWith('second-')))
    it(`${level.name}: the second helpings matter`, () => expect(helpingsMatter(level)).toBe(true));
});

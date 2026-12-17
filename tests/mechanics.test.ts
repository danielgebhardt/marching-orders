import { describe, expect, it } from 'vitest';
import { EMPTY, checkLevel, countColours, crumbCount, geometry, iceCells, lap, lockCells, parsePlate, topOf } from '../src/core/board';
import { Game } from '../src/core/game';
import { levelHash } from '../src/core/levelhash';
import { moves, solve } from '../src/core/solver';
import type { LevelDef } from '../src/core/types';

const lv = (o: Partial<LevelDef> & Pick<LevelDef, 'art' | 'columns'>): LevelDef => ({
  id: 't',
  name: 't',
  slots: 2,
  par: 0,
  solution: [],
  ...o,
});

describe('layered crumbs', () => {
  it('folds the under layer into the plate and counts both', () => {
    const p = parsePlate({ art: ['RG'], under: ['B.'] });
    expect(topOf(p.cells[0])).toBe(0);
    expect(crumbCount(p.cells)).toBe(3);
    expect(countColours(p.cells)).toEqual([1, undefined, undefined, 1, 1]);
    expect(() => parsePlate({ art: ['R.'], under: ['.B'] })).toThrow();
  });

  it('uncovers the crumb underneath, which then blocks the view', () => {
    const { w, h, cells } = parsePlate({ art: ['RR'], under: ['G.'] });
    const left = lap(cells, geometry(w, h), 0, 2);
    // both reds go (each is seen from some side); green is left where red 0 was
    expect(left).toBe(0);
    expect(topOf(cells[0])).toBe(3);
    expect(cells[1]).toBe(EMPTY);
  });

  it('plays through the game, and checkLevel counts the under layer', () => {
    const level = lv({ art: ['R'], under: ['G'], columns: [[{ c: 0, n: 1 }, { c: 3, n: 1 }]] });
    checkLevel(level);
    expect(() => checkLevel({ ...level, columns: [[{ c: 0, n: 1 }]] })).toThrow();
    const g = new Game(level);
    expect(g.crumbsLeft).toBe(2);
    g.sendTunnel(0);
    g.settle();
    expect(g.crumbsLeft).toBe(1);
    g.sendTunnel(0);
    g.settle();
    expect(g.status).toBe('won');
    expect(solve(level)).toMatchObject({ par: 2 });
  });
});

describe('padlocked tunnels', () => {
  // tunnel 1 (green) is locked until the red key at (0,0) is gone
  const level = lv({
    art: ['RG'],
    columns: [[{ c: 0, n: 1 }], [{ c: 3, n: 1 }]],
    locks: [{ t: 1, x: 0, y: 0 }],
  });

  it('refuses to send from a locked tunnel until its key is carried off', () => {
    const g = new Game(level);
    expect(g.canSendTunnel(1)).toBe(false);
    expect(g.sendTunnel(1)).toBeNull();
    expect(g.taps).toBe(0);
    g.sendTunnel(0);
    const ev = g.settle();
    expect(ev.some((e) => e.t === 'unlock' && e.tunnel === 1)).toBe(true);
    expect(g.canSendTunnel(1)).toBe(true);
    g.sendTunnel(1);
    g.settle();
    expect(g.status).toBe('won');
  });

  it('the solver and move list respect locks', () => {
    const { w, h, cells } = parsePlate(level);
    const ms = moves(cells, [0, 0], [], level.columns, level.slots, w, h, lockCells(level));
    expect(ms.map((m) => m.move)).toEqual(['t0']);
    expect(solve(level)).toMatchObject({ par: 2, solution: ['t0', 't1'] });
    // a key only the locked tunnel can fetch: unsolvable
    expect(solve({ ...level, locks: [{ t: 1, x: 1, y: 0 }] })).toBeNull();
  });

  it('checkLevel rejects bad locks', () => {
    expect(() => checkLevel({ ...level, locks: [{ t: 5, x: 0, y: 0 }] })).toThrow();
    expect(() => checkLevel({ ...level, art: ['R.G'], locks: [{ t: 1, x: 1, y: 0 }] })).toThrow();
  });

  it('only hashes new fields when present', () => {
    const plain = lv({ art: ['RG'], columns: [[{ c: 0, n: 1 }], [{ c: 3, n: 1 }]] });
    expect(levelHash({ ...plain, locks: undefined, under: undefined })).toBe(levelHash(plain));
    expect(levelHash(level)).not.toBe(levelHash(plain));
  });
});

describe('ice cubes', () => {
  // the red crumb at (0,0) is frozen until 2 crumbs have been carried off
  const level = lv({
    art: ['RGG'],
    columns: [[{ c: 0, n: 1 }, { c: 3, n: 2 }]],
    ice: [{ x: 0, y: 0, n: 2 }],
  });

  it('blocks the view and refuses to be taken until it thaws', () => {
    checkLevel(level);
    const g = new Game(level);
    expect(g.frozen(0)).toBe(true);
    g.sendTunnel(0); // red: its crumb is frozen, so it rests hungry
    g.settle();
    expect(g.crumbsLeft).toBe(3);
    expect(g.slots.some((r) => r && r.c === 0)).toBe(true);
    g.sendTunnel(0); // green takes two; the ice thaws
    const ev = g.settle();
    expect(ev.some((e) => e.t === 'thaw' && e.cell === 0)).toBe(true);
    expect(g.frozen(0)).toBe(false);
    g.sendRest(g.slots.findIndex((r) => r));
    g.settle();
    expect(g.status).toBe('won');
    expect(solve(level)).toMatchObject({ par: 3 });
  });

  it('a frozen crumb hides what is behind it', () => {
    const { w, h, cells } = parsePlate({ art: ['RG'] });
    const ice = iceCells({ art: ['RG'], ice: [{ x: 0, y: 0, n: 1 }] });
    // green is seen from the right and from above/below anyway; from the left it is behind frozen red
    expect(lap(cells, geometry(w, h), 3, 1, ice)).toBe(0);
    const c2 = parsePlate({ art: ['GR'] }).cells;
    // green at (0,0) is visible; red at (1,0) frozen: a red squad takes nothing
    expect(lap(c2, geometry(2, 1), 0, 1, iceCells({ art: ['GR'], ice: [{ x: 1, y: 0, n: 1 }] }))).toBe(1);
  });

  it('checkLevel rejects ice that never thaws, and hashes it only when present', () => {
    expect(() => checkLevel({ ...level, ice: [{ x: 0, y: 0, n: 3 }] })).toThrow();
    expect(() => checkLevel({ ...level, art: ['R.GG'], ice: [{ x: 1, y: 0, n: 1 }] })).toThrow();
    const { ice: _i, ...plain } = level;
    expect(levelHash(level)).not.toBe(levelHash(plain));
  });
});

describe('sprinkles', () => {
  it('any squad carries them, and they count toward its number', () => {
    const level = lv({ art: ['RSG'], columns: [[{ c: 0, n: 2 }, { c: 3, n: 1 }]] });
    checkLevel(level);
    const g = new Game(level);
    g.sendTunnel(0);
    g.settle();
    expect(crumbCount(g.cells)).toBe(1);
    g.sendTunnel(0);
    g.settle();
    expect(g.status).toBe('won');
  });

  it('checkLevel needs every colour covered and the totals to match', () => {
    expect(() => checkLevel(lv({ art: ['RSG'], columns: [[{ c: 0, n: 1 }, { c: 3, n: 1 }]] }))).toThrow();
    expect(() => checkLevel(lv({ art: ['RSG'], columns: [[{ c: 0, n: 3 }]] }))).toThrow();
    expect(() => checkLevel(lv({ art: ['RS'], columns: [[{ c: 10, n: 2 }]] }))).toThrow();
    checkLevel(lv({ art: ['RS'], columns: [[{ c: 0, n: 2 }]] }));
  });

  it('a squad that eats sprinkles meant for another can leave it stranded', () => {
    // green (2) sees the sprinkle before its second green crumb; red (2) needs that sprinkle
    const level = lv({ art: ['GSR', 'G..'], columns: [[{ c: 3, n: 2 }], [{ c: 0, n: 2 }]], slots: 2 });
    checkLevel(level);
    const g = new Game(level);
    expect(g.isStranded()).toBe(false);
    g.sendTunnel(0);
    const ev = g.settle();
    const heads = [1, 0];
    const rest = g.slots.filter((r) => r).map((r) => [r!.c, r!.n] as [number, number]);
    expect(topOf(g.cells[1])).not.toBe(10); // green ate the sprinkle
    expect(g.isStranded()).toBe(true);
    expect(ev.some((e) => e.t === 'stranded')).toBe(true);
    expect(solve(level, 1000, { cells: g.cells, heads, rest })).toBeNull();
    // the solver finds the order that works
    const sol = solve(level);
    expect(sol).not.toBeNull();
    expect(sol === null || sol === 'limit' ? null : sol.par).toBeGreaterThanOrEqual(2);
  });
});

/** Breadth-first search over the same moves: the true shortest tap count. */
function bfs(level: LevelDef): number | null {
  const { w, h, cells } = parsePlate(level);
  const locks = lockCells(level);
  const ice = iceCells(level);
  type S = { cells: Int8Array; heads: number[]; rest: [number, number][] };
  const key = (s: S) => `${[...s.cells].join(',')}|${s.heads}|${JSON.stringify(s.rest)}`;
  let front: S[] = [{ cells, heads: level.columns.map(() => 0), rest: [] }];
  const seen = new Set(front.map(key));
  for (let d = 0; d < 40 && front.length; d++) {
    const next: S[] = [];
    for (const s of front) {
      if (s.cells.every((c) => c === EMPTY)) return d;
      for (const m of moves(s.cells, s.heads, s.rest, level.columns, level.slots, w, h, locks, ice)) {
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

describe('solver vs brute force on random layered, locked, iced and sprinkled plates', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const ri = (n: number) => Math.floor(rnd() * n);
  const L = 'RGB';
  for (let t = 0; t < 120; t++) {
    const W = 2 + ri(2);
    const H = 2 + ri(2);
    const kind = t % 3; // 0: layers and locks, 1: ice, 2: sprinkles
    const art = Array.from({ length: H }, () =>
      Array.from({ length: W }, () => (kind === 2 && rnd() < 0.25 ? 'S' : L[ri(3)])).join(''),
    );
    const under = Array.from({ length: H }, () =>
      Array.from({ length: W }, () => (kind === 0 && rnd() < 0.3 ? L[ri(3)] : '.')).join(''),
    );
    const counts = countColours(parsePlate({ art, under }).cells);
    const wild = counts[10] ?? 0;
    counts.length = 10;
    const present = counts.map((k, c) => (k ? c : -1)).filter((c) => c >= 0);
    for (let k = 0; k < wild; k++) {
      const c = present.length ? present[ri(present.length)] : 0;
      counts[c] = (counts[c] ?? 0) + 1;
    }
    const squads = counts.flatMap((k, c) => (k ? (k > 2 ? [{ c, n: k - 2 }, { c, n: 2 }] : [{ c, n: k }]) : []));
    const columns: LevelDef['columns'] = [[], []];
    squads.forEach((s) => columns[ri(2)].push(s));
    const locks = kind === 0 && rnd() < 0.5 && columns[1].length ? [{ t: 1, x: ri(W), y: ri(H) }] : undefined;
    const total = crumbCount(parsePlate({ art, under }).cells);
    const ice = kind === 1 ? [{ x: ri(W), y: ri(H), n: 1 + ri(Math.max(1, total - 1)) }] : undefined;
    const level = lv({ art, under, columns, slots: 1 + ri(2), locks, ice });
    it(`case ${t}`, () => {
      const s = solve(level);
      const b = bfs(level);
      expect(s === null ? null : s === 'limit' ? 'limit' : s.par).toBe(b);
    });
  }
});

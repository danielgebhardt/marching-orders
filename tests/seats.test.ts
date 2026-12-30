import { describe, expect, it } from 'vitest';
import { EMPTY, checkLevel, countColours, parsePlate } from '../src/core/board';
import { Game } from '../src/core/game';
import { levelHash } from '../src/core/levelhash';
import { chamberFor, fits } from '../src/core/seats';
import { solve } from '../src/core/solver';
import type { LevelDef } from '../src/core/types';
import data from '../src/levels/levels.json';
import { lv } from './helpers';
import { paintMatters } from '../scripts/lib/seatcheck';

const R = 0;
const G = 3;
const B = 4;

describe('reserved seats', () => {
  it('fits: own seats first, then plain ones', () => {
    expect(fits([R, G], 2)).toBe(true);
    expect(fits([R, G, B], 2)).toBe(false);
    expect(fits([R, G], 2, [R])).toBe(true);
    expect(fits([G, G], 2, [R])).toBe(false);
    expect(fits([R, R], 2, [R])).toBe(true);
    expect(fits([R, R, R], 3, [R, R])).toBe(true);
    expect(fits([B], 1, [R])).toBe(false);
    expect(chamberFor(R, [null, null], [null, R])).toBe(1);
    expect(chamberFor(R, [null, 1], [null, R])).toBe(0);
    expect(chamberFor(G, [1, null], [null, R])).toBe(-1);
  });

  // every squad here comes home hungry: nothing on the plate is its colour within sight
  const hungry = (columns: LevelDef['columns'], seats: number[], slots = 2) => {
    const g = new Game(lv({ art: ['BBB', 'BWB', 'BBB'], columns, seats, slots }));
    return g;
  };

  it('a squad takes its own seat first, and a stranger jams though it is free', () => {
    const g = hungry([[{ c: R, n: 1 }, { c: G, n: 1 }, { c: G, n: 2 }]], [R]);
    g.sendTunnel(0);
    g.settle();
    expect(g.slots.map((s) => s?.c ?? null)).toEqual([R, null]);
    g.sendTunnel(0);
    g.settle();
    expect(g.slots.map((s) => s?.c ?? null)).toEqual([R, G]);

    const j = hungry([[{ c: G, n: 1 }, { c: G, n: 2 }]], [R]);
    j.sendTunnel(0);
    j.settle();
    j.sendTunnel(0);
    j.settle();
    expect(j.slots[0]).toBeNull();
    expect(j.status).toBe('jam');
    // a spare chamber is plain
    j.rescue();
    expect(j.paint).toEqual([R, null, null]);
    expect(j.slots.map((s) => s?.c ?? null)).toEqual([null, G, G]);
    expect(j.status).toBe('play');
  });

  it('a squad in a plain chamber moves over when its own seat frees up', () => {
    const g = hungry([[{ c: R, n: 1 }, { c: R, n: 2 }]], [R]);
    for (let k = 0; k < 2; k++) {
      g.sendTunnel(0);
      g.settle();
    }
    expect(g.slots.map((s) => s?.n ?? null)).toEqual([1, 2]);
    g.sendRest(0);
    expect(g.slots.map((s) => s?.n ?? null)).toEqual([2, null]);
    g.settle();
    expect(g.slots.map((s) => s?.n ?? null)).toEqual([2, 1]);
  });

  it('calls a dead end when only seats of other colours are free', () => {
    const g = hungry([[{ c: G, n: 1 }, { c: G, n: 2 }]], [R]);
    g.sendTunnel(0);
    g.settle();
    expect(g.isStuck()).toBe(true);
    const ok = hungry([[{ c: G, n: 1 }, { c: R, n: 2 }]], [R]);
    ok.sendTunnel(0);
    ok.settle();
    expect(ok.isStuck()).toBe(false);
  });

  it('checkLevel rejects bad paint, and it is hashed only when present', () => {
    const ok = lv({ art: ['RG'], columns: [[{ c: R, n: 1 }, { c: G, n: 1 }]], seats: [R] });
    checkLevel(ok);
    expect(() => checkLevel({ ...ok, seats: [B] })).toThrow();
    expect(() => checkLevel({ ...ok, seats: [R, R, G] })).toThrow();
    const { seats: _s, ...plain } = ok;
    expect(levelHash(ok)).not.toBe(levelHash(plain));
    expect(levelHash({ ...plain, seats: undefined })).toBe(levelHash(plain));
  });
});

/**
 * Breadth-first search that plays the live game itself, so it shares neither
 * the search nor the "does it fit" rule with the solver.
 */
function bfs(level: LevelDef): number | null {
  const replay = (seq: string[]) => {
    const g = new Game(level);
    for (const m of seq) {
      if (m[0] === 't') g.sendTunnel(Number(m.slice(1)));
      else g.sendRest(Number(m.slice(1)));
      g.settle();
    }
    return g;
  };
  const key = (g: Game) => `${g.cells}|${g.tunnels.map((t) => t.length)}|${g.slots.map((s) => (s ? `${s.c}:${s.n}` : '-'))}`;
  let front: string[][] = [[]];
  const seen = new Set<string>();
  for (let d = 0; front.length; d++) {
    const next: string[][] = [];
    for (const seq of front) {
      const g = replay(seq);
      if (g.cells.every((c) => c === EMPTY)) return d;
      const opts = [
        ...g.tunnels.flatMap((t, i) => (t.length ? [`t${i}`] : [])),
        ...g.slots.flatMap((s, i) => (s ? [`r${i}`] : [])),
      ];
      for (const o of opts) {
        const n = replay([...seq, o]);
        if (n.status === 'jam' || seen.has(key(n))) continue;
        seen.add(key(n));
        next.push([...seq, o]);
      }
    }
    front = next;
  }
  return null;
}

describe('solver vs brute force over the live game, with painted chambers', () => {
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const ri = (n: number) => Math.floor(rnd() * n);
  const L = 'RGBY';
  let differ = 0;
  let cases = 0;
  for (let t = 0; t < 150; t++) {
    // rings of colour, so inner crumbs stay buried and squads do come home hungry
    const W = 4 + ri(2);
    const H = 4 + ri(2);
    const ring = Array.from({ length: 3 }, () => L[ri(4)]);
    const art = Array.from({ length: H }, (_, y) =>
      Array.from({ length: W }, (_, x) => (rnd() < 0.2 ? L[ri(4)] : ring[Math.min(x, y, W - 1 - x, H - 1 - y)])).join(''),
    );
    const squads = countColours(parsePlate({ art }).cells).flatMap((k, c) => {
      if (!k) return [];
      const a = Math.ceil(k / 2);
      return k > 2 ? [{ c, n: a }, { c, n: k - a }] : [{ c, n: k }];
    });
    for (let i = squads.length - 1; i > 0; i--) {
      const j = ri(i + 1);
      [squads[i], squads[j]] = [squads[j], squads[i]];
    }
    const columns: LevelDef['columns'] = Array.from({ length: 1 + ri(2) }, () => []);
    for (const s of squads) columns[ri(columns.length)].push(s);
    const slots = 1 + ri(2);
    const seats = Array.from({ length: 1 + ri(slots) }, () => squads[ri(squads.length)].c);
    const level = lv({ art, columns, slots, seats });
    it(`case ${t}`, () => {
      const s = solve(level);
      const par = s === null || s === 'limit' ? s : s.par;
      expect(par).toBe(bfs(level));
      const p = solve({ ...level, seats: undefined });
      cases++;
      if ((p === null || p === 'limit' ? p : p.par) !== par) differ++;
    });
  }
  it('the paint changes the answer in some of them', () => {
    expect(cases).toBe(150);
    expect(differ).toBeGreaterThan(5);
  });
});

describe('shipped Reserved Seats levels', () => {
  const painted = (data as LevelDef[]).filter((l) => l.id.startsWith('seat-'));
  it('there are 30, all with painted chambers', () => {
    expect(painted.length).toBe(30);
    for (const l of painted) expect(l.seats?.length, l.id).toBeGreaterThan(0);
  });
  for (const level of painted) {
    it(`${level.id}: the painted chambers are needed, and the paint gets in the way`, () => {
      expect(paintMatters(level)).toMatchObject({ used: true, restricts: true });
    });
  }
});

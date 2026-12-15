import { describe, expect, it } from 'vitest';
import { checkLevel } from '../src/core/board';
import { levelHash } from '../src/core/levelhash';
import lock from '../src/levels/levels.lock.json';
import { Game } from '../src/core/game';
import { solve } from '../src/core/solver';
import type { LevelDef } from '../src/core/types';
import data from '../src/levels/levels.json';
import { PICTURES } from '../scripts/lib/art';

const LEVELS = data as LevelDef[];

describe('shipped levels', () => {
  it('has every picture, in order, with unique ids', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(PICTURES.map((p) => p.id));
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
  });

  it('never changes a pinned (shipped) level', () => {
    const pins = lock as Record<string, string>;
    for (const [id, hash] of Object.entries(pins)) {
      const lv = LEVELS.find((l) => l.id === id);
      expect(lv, id).toBeDefined();
      expect(levelHash(lv!), id).toBe(hash);
    }
  });

  it('pins every shipped level', () => {
    for (const lv of LEVELS) expect((lock as Record<string, string>)[lv.id], lv.id).toBeDefined();
  });

  for (const [i, lv] of LEVELS.entries()) {
    describe(`${i + 1}. ${lv.name}`, () => {
      it('squads carry exactly the crumbs in the picture', () => checkLevel(lv));

      it('art matches its picture', () => expect(lv.art).toEqual(PICTURES[i].art));

      it('its stored solution clears it in par, one squad at a time', () => {
        const g = new Game(lv);
        for (const mv of lv.solution) {
          if (mv[0] === 't') expect(g.sendTunnel(Number(mv.slice(1)))).not.toBeNull();
          else {
            const [c, n] = mv.slice(1).split(':').map(Number);
            const k = g.slots.findIndex((r) => r && r.c === c && r.n === n);
            expect(k).toBeGreaterThanOrEqual(0);
            g.sendRest(k);
          }
          g.settle();
          expect(g.status).not.toBe('jam');
        }
        expect(g.status).toBe('won');
        expect(g.taps).toBe(lv.par);
      });

      it('par is optimal', () => {
        const s = solve(lv, 400000);
        expect(s).not.toBeNull();
        expect(s).not.toBe('limit');
        if (s && s !== 'limit') expect(s.par).toBe(lv.par);
      });

      it('the front squad of every tunnel is never hidden', () => {
        for (const col of lv.columns) expect(col[0]?.hidden).toBeFalsy();
      });
    });
  }
});

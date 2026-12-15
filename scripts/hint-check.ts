// How long a hint takes (the worker's two-step search) from positions along
// each level's solution and along a random path (dev check):
//   npx tsx scripts/hint-check.ts [id regex]
import { Game } from '../src/core/game';
import { solve } from '../src/core/solver';
import type { LevelDef } from '../src/core/types';
import data from '../src/levels/levels.json';

const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const hint = (lv: LevelDef, g: Game) => {
  const from = {
    cells: g.cells,
    heads: lv.columns.map((c, i) => c.length - g.tunnels[i].length),
    rest: g.slots.filter((r) => r).map((r) => [r!.c, r!.n] as [number, number]),
  };
  const t = performance.now();
  let s = solve({ ...lv, slots: g.slots.length }, 40000, from);
  let exact = true;
  if (s === 'limit') {
    s = solve({ ...lv, slots: g.slots.length }, 150000, from, 3);
    exact = false;
  }
  return { ms: performance.now() - t, s, exact };
};
let seed = 3;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
for (const lv of data as LevelDef[]) {
  if (only && !only.test(lv.id)) continue;
  let worst = 0;
  let inexact = 0;
  let none = 0;
  const probe = (g: Game) => {
    const h = hint(lv, g);
    worst = Math.max(worst, h.ms);
    if (!h.exact) inexact++;
    if (h.s === 'limit') none++;
  };
  // along the solution
  const g = new Game(lv);
  for (const mv of lv.solution) {
    probe(g);
    if (mv[0] === 't') g.sendTunnel(Number(mv.slice(1)));
    else {
      const [c, n] = mv.slice(1).split(':').map(Number);
      g.sendRest(g.slots.findIndex((r) => r && r.c === c && r.n === n));
    }
    g.settle();
  }
  // along random paths (stopping at a jam)
  for (let k = 0; k < 3; k++) {
    const r = new Game(lv);
    for (let step = 0; step < 6 && r.status === 'play'; step++) {
      const opts = r.tunnels.map((_, i) => i).filter((i) => r.canSendTunnel(i));
      if (!opts.length) break;
      r.sendTunnel(opts[Math.floor(rnd() * opts.length)]);
      r.settle();
      if (r.status === 'play') probe(r);
    }
  }
  console.log(lv.id.padEnd(13), `worst ${worst.toFixed(0)} ms`, inexact ? `${inexact} quick-search hints` : '', none ? `${none} NO HINT` : '');
}

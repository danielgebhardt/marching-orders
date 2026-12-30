/**
 * Level search for Second Helpings: random deals first, then small changes to
 * the best one (swap two squads, turn a double round, regroup), keeping what
 * lands closer to the level's difficulty targets.
 */
import { checkLevel, countColours, parsePlate } from '../../src/core/board';
import { Game } from '../../src/core/game';
import { chamberOf } from '../../src/core/moves';
import { greedyClearRate, randomClearRate, solve } from '../../src/core/solver';
import type { LevelDef, Playable, Squad } from '../../src/core/types';
import type { Picture } from './art';

interface SecondSpec {
  tunnels: number;
  slots: number;
  lo: number;
  hi: number;
  hidden: number;
  rate: number;
  greedy: number;
  extra: [number, number];
  doubles: number;
}

/** Does this solution clear the level, one squad at a time? */
export function replays(lv: Playable, solution: string[]): boolean {
  const g = new Game({ id: '', name: '', par: 0, solution, ...lv });
  for (const mv of solution) {
    const r = mv[0] === 't' ? g.sendTunnel(Number(mv.slice(1))) : g.sendRest(chamberOf(mv, g.slots));
    if (!r) return false;
    g.settle();
    if (g.status === 'jam') return false;
  }
  return g.status === 'won';
}

const differs = (lv: LevelDef, columns: Squad[][]) => {
  const other = { ...lv, columns };
  if (!replays(other, lv.solution)) return true;
  const s = solve(other, 120000);
  return s === null || (s !== 'limit' && s.par !== lv.par);
};

/**
 * The second helpings shape the level: it plays differently with each double
 * split into two squads, and with the two colours of each double swapped.
 */
export const helpingsMatter = (lv: LevelDef) =>
  lv.columns.some((c) => c.some((s) => s.then)) &&
  differs(lv, lv.columns.map((c) => c.flatMap(({ then, ...s }) => (then ? [s, { ...then }] : [s])))) &&
  differs(lv, lv.columns.map((c) => c.map((s) => (s.then ? { ...s, ...s.then, then: { c: s.c, n: s.n } } : s))));

export function rollSecond(
  pic: Picture,
  sp: SecondSpec,
  { rnd, seconds, split }: { rnd: () => number; seconds: number; split: (k: number, lo: number, hi: number) => number[] },
): LevelDef {
  const ri = (n: number) => Math.floor(rnd() * n);
  const shuffle = <T>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = ri(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const counts = countColours(parsePlate(pic).cells);

  const deal = (): Squad[][] => {
    const singles: Squad[] = [];
    counts.forEach((k, c) => {
      if (k) for (const n of split(k, sp.lo, sp.hi)) singles.push({ c, n });
    });
    shuffle(singles);
    // d doubles out of (squads - d) that are left after pairing them up
    const want = Math.max(1, Math.round((singles.length * sp.doubles) / (1 + sp.doubles)));
    const squads: Squad[] = [];
    let made = 0;
    while (singles.length) {
      const s = singles.pop()!;
      const j = made < want ? singles.findIndex((o) => o.c !== s.c) : -1;
      if (j >= 0) {
        const [o] = singles.splice(j, 1);
        s.then = { c: o.c, n: o.n };
        made++;
      }
      squads.push(s);
    }
    shuffle(squads);
    const cols: Squad[][] = Array.from({ length: sp.tunnels }, () => []);
    squads.forEach((s, i) => cols[i % sp.tunnels].push(s));
    return cols;
  };

  const vary = (from: Squad[][]): Squad[][] => {
    const cols = from.map((c) => c.map((s) => ({ ...s, ...(s.then ? { then: { ...s.then } } : {}) })));
    const all = cols.flatMap((c, i) => c.map((_, j) => [i, j] as const));
    for (let k = 1 + ri(3); k > 0; k--) {
      const [a, b] = [all[ri(all.length)], all[ri(all.length)]];
      const x = cols[a[0]][a[1]];
      const y = cols[b[0]][b[1]];
      const op = rnd();
      if (op < 0.55) [cols[a[0]][a[1]], cols[b[0]][b[1]]] = [y, x];
      else if (op < 0.75) {
        if (x.then) [x.c, x.n, x.then] = [x.then.c, x.then.n, { c: x.c, n: x.n }];
      } else if (x !== y && x.then && x.then.c !== y.c && (!y.then || y.then.c !== x.c)) {
        // trade first helpings, or hand the second one over
        if (y.then) [x.then, y.then] = [y.then, x.then];
        else {
          y.then = x.then;
          delete x.then;
        }
      } else if (x !== y && x.c === y.c && x.n > sp.lo && y.n < sp.hi) {
        x.n--;
        y.n++;
      }
    }
    return cols;
  };

  const hide = (cols: Squad[][]) => {
    for (const c of cols) for (const s of c) delete s.hidden;
    for (const s of shuffle(cols.flatMap((c) => c.slice(1))).slice(0, sp.hidden)) s.hidden = true;
    return cols;
  };

  let best: { lv: LevelDef; score: number; rate: number; greedy: number } | null = null;
  const t0 = Date.now();
  let n = 0;
  let unsolved = 0;
  const spent = () => (Date.now() - t0) / 1000;
  for (; spent() < seconds && !(best && best.score < 0.03); n++) {
    const columns = hide(best && spent() > seconds * 0.3 && rnd() < 0.85 ? vary(best.lv.columns) : deal());
    const base: Playable = { art: pic.art, ...(pic.under ? { under: pic.under } : {}), columns, slots: sp.slots };
    checkLevel(base);
    const rate = randomClearRate(base, 150, n + 1);
    const miss = Math.abs(rate - sp.rate);
    if (best && miss >= best.score) continue;
    const greedy = greedyClearRate(base, 60, n + 1);
    let score = miss + Math.abs(greedy - sp.greedy);
    if (best && score >= best.score) continue;
    const sol = solve(base, 60000);
    if (!sol || sol === 'limit') {
      unsolved++;
      continue;
    }
    const extra = sol.par - columns.flat().length;
    score += 0.3 * (Math.max(0, sp.extra[0] - extra) + Math.max(0, extra - sp.extra[1]));
    if (best && score >= best.score) continue;
    const lv: LevelDef = { id: pic.id, name: pic.name, ...(pic.tip ? { tip: pic.tip } : {}), ...base, par: sol.par, solution: sol.solution };
    if (!helpingsMatter(lv)) continue;
    best = { score, rate, greedy, lv };
  }
  if (!best) throw new Error(`${pic.id}: no solvable layout`);
  const all = best.lv.columns.flat();
  console.log(
    `${pic.id.padEnd(18)} squads ${String(all.length).padStart(2)} (${all.filter((s) => s.then).length} double)  par ${String(best.lv.par).padStart(2)}  rate ${best.rate.toFixed(2)} (want ${sp.rate})  greedy ${best.greedy.toFixed(2)} (want ${sp.greedy})  score ${best.score.toFixed(2)}  tried ${n}, unsolved ${unsolved}  ${spent().toFixed(0)}s`,
  );
  return best.lv;
}

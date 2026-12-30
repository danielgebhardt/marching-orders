/**
 * Builds src/levels/levels.json from the pictures in scripts/lib/art.ts.
 *
 * For each picture: split every colour's crumbs into squads, deal the squads
 * into tunnels, and keep the layout whose random-player clear rate is closest
 * to the level's target, among layouts the exact solver can clear.
 *
 *   npx tsx scripts/generate.ts [--only <id regex>] [--tries N] [--secs N] [--nodes N] [--seed S] [--force]
 *
 * Levels pinned in src/levels/levels.lock.json (shipped ones) are kept as they
 * are; only their name and tip follow scripts/lib/art.ts. --force re-rolls them.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { EMPTY, checkLevel, countColours, crumbCount, firstVisible, geometry, parsePlate, peel, topOf } from '../src/core/board';
import { WILD } from '../src/core/palette';
import { SETS, SET_START } from '../src/core/sets';
import { greedyClearRate, randomClearRate, solve } from '../src/core/solver';
import type { IceCube, LevelDef, Lock, Squad } from '../src/core/types';
import { PICTURES } from './lib/art';
import { matters, pickCount, placePicks } from './lib/toothpicks';
import { paintMatters } from './lib/seatcheck';
import { rollSecond } from './lib/second';

interface Spec {
  tunnels: number;
  slots: number;
  lo: number;
  hi: number;
  hidden: number;
  /** Wanted share of random players who clear it. */
  rate: number;
  /** Wanted share of sensible players without look-ahead who clear it. */
  greedy: number;
  /** Wanted re-sends in the shortest solution (par minus squads). */
  extra: [number, number];
  /** Padlocked tunnels (Lunchbox Locks). */
  locks?: number;
  /** Ice cubes (Cool Box). */
  ice?: number;
  /** Toothpicks (Toothpicks). */
  picks?: number;
  /** Reserved Seats: [chambers, how many of them painted], one pick per try. */
  seats?: [number, number][];
  /** Share of squads with a second helping (Second Helpings). */
  doubles?: number;
}

/**
 * Sets after Picnic each ramp from gentle to hard on their own. Targets are
 * read off these anchors by position in the set (0-29), interpolating the
 * rates and stepping the rest.
 */
const RAMP: { k: number; rate: number; greedy: number; tunnels: number; slots: number; hidden: number; extra: [number, number]; lo: number; hi: number }[] = [
  { k: 0, rate: 1, greedy: 1, tunnels: 1, slots: 4, hidden: 0, extra: [0, 2], lo: 6, hi: 14 },
  { k: 1, rate: 0.95, greedy: 1, tunnels: 2, slots: 3, hidden: 0, extra: [0, 2], lo: 4, hi: 12 },
  { k: 4, rate: 0.75, greedy: 1, tunnels: 3, slots: 3, hidden: 0, extra: [1, 3], lo: 4, hi: 12 },
  { k: 8, rate: 0.45, greedy: 1, tunnels: 3, slots: 2, hidden: 0, extra: [1, 4], lo: 4, hi: 12 },
  { k: 13, rate: 0.15, greedy: 0.8, tunnels: 3, slots: 2, hidden: 0, extra: [2, 5], lo: 3, hi: 11 },
  { k: 18, rate: 0.05, greedy: 0.4, tunnels: 3, slots: 2, hidden: 2, extra: [2, 6], lo: 3, hi: 10 },
  { k: 23, rate: 0.02, greedy: 0.15, tunnels: 4, slots: 2, hidden: 4, extra: [3, 8], lo: 3, hi: 10 },
  { k: 29, rate: 0, greedy: 0.04, tunnels: 4, slots: 2, hidden: 6, extra: [4, 10], lo: 3, hi: 11 },
];

function rampSpec(set: string, k: number): Spec {
  let a = RAMP[0];
  let b = RAMP[RAMP.length - 1];
  for (let j = 0; j < RAMP.length - 1; j++)
    if (k >= RAMP[j].k && k <= RAMP[j + 1].k) {
      a = RAMP[j];
      b = RAMP[j + 1];
      break;
    }
  const f = b.k === a.k ? 0 : (k - a.k) / (b.k - a.k);
  const lerp = (x: number, y: number) => Math.round((x + (y - x) * f) * 100) / 100;
  const spec: Spec = {
    tunnels: a.tunnels,
    slots: a.slots,
    lo: a.lo,
    hi: a.hi,
    hidden: Math.round(a.hidden + (b.hidden - a.hidden) * f),
    rate: lerp(a.rate, b.rate),
    greedy: lerp(a.greedy, b.greedy),
    extra: a.extra,
  };
  if (set === 'cool') spec.ice = k < 8 ? 1 : k < 18 ? 2 : 3;
  if (set === 'picks') spec.picks = pickCount(k);
  if (set === 'seats') {
    // the paint can only matter when there is a choice of squad, and some way to go wrong
    spec.tunnels = Math.max(spec.tunnels, 2);
    spec.rate = Math.min(spec.rate, 0.9);
    spec.seats = k < 5 ? [[1, 1], [2, 2], [2, 1], [3, 2]] : k < 9 ? [[2, 1], [3, 1], [3, 2]] : [[2, 1], [3, 2]];
  }
  if (set === 'second') {
    spec.doubles = 0.3 + 0.01 * k;
    spec.hi = Math.max(8, spec.hi - 2);
  }
  if (set === 'locks') {
    spec.locks = k < 15 ? 1 : 2;
    // a locked tunnel needs company: at least one more open tunnel
    spec.tunnels = Math.max(spec.tunnels, spec.locks + 1);
  }
  return spec;
}

/** Smaller squads for small pictures, so their difficulty can be tuned finely. */
const SQUAD_SIZE: Record<string, [number, number]> = {
  pretzel: [2, 4],
  croissant: [2, 6],
  riceball: [2, 5],
  gingerbread: [2, 6],
  milkshake: [3, 7],
  springroll: [2, 6],
  'pick-gherkin': [3, 8],
  'pick-meatball': [3, 8],
  'seat-napkin': [3, 8],
  'seat-tumbler': [3, 6],
  'seat-candle': [3, 7],
  'seat-shakers': [3, 7],
  'seat-cutlery': [4, 10],
  'seat-vase': [2, 6],
  'seat-chefhat': [3, 9],
  'seat-restaurant': [4, 12],
};

function specFor(id: string, i: number): Spec | undefined {
  if (SPECS[id]) return SPECS[id];
  const set = SETS.findIndex((_, k) => i >= SET_START[k] && i < SET_START[k] + SETS[k].count);
  if (set <= 0) return undefined;
  const sp = rampSpec(SETS[set].id, i - SET_START[set]);
  if (SQUAD_SIZE[id]) [sp.lo, sp.hi] = SQUAD_SIZE[id];
  return sp;
}

const SPECS: Record<string, Spec> = {
  // pinned (shipped in the 10-level demo); kept for reference and re-rolls with --force
  heart: { tunnels: 1, slots: 5, lo: 10, hi: 14, hidden: 0, rate: 1, greedy: 1, extra: [0, 1] },
  mushroom: { tunnels: 2, slots: 4, lo: 4, hi: 8, hidden: 0, rate: 0.9, greedy: 1, extra: [1, 2] },
  strawberry: { tunnels: 2, slots: 3, lo: 4, hi: 10, hidden: 0, rate: 0.7, greedy: 1, extra: [1, 3] },
  melon: { tunnels: 3, slots: 2, lo: 4, hi: 12, hidden: 0, rate: 0.4, greedy: 1, extra: [1, 4] },
  icecream: { tunnels: 3, slots: 2, lo: 4, hi: 12, hidden: 0, rate: 0.3, greedy: 1, extra: [2, 5] },
  burger: { tunnels: 3, slots: 2, lo: 4, hi: 14, hidden: 0, rate: 0.08, greedy: 1, extra: [2, 6] },
  pizza: { tunnels: 3, slots: 2, lo: 3, hi: 10, hidden: 0, rate: 0.05, greedy: 0.4, extra: [2, 6] },
  cupcake: { tunnels: 3, slots: 2, lo: 3, hi: 9, hidden: 3, rate: 0.03, greedy: 0.25, extra: [2, 7] },
  sushi: { tunnels: 3, slots: 2, lo: 3, hi: 10, hidden: 4, rate: 0.02, greedy: 0.15, extra: [3, 8] },
  donut: { tunnels: 4, slots: 2, lo: 3, hi: 10, hidden: 6, rate: 0.01, greedy: 0.05, extra: [3, 9] },
  // new in the 30-level set: targets interpolate between the pinned levels around them
  cherries: { tunnels: 1, slots: 5, lo: 4, hi: 12, hidden: 0, rate: 1, greedy: 1, extra: [0, 1] },
  lemon: { tunnels: 2, slots: 5, lo: 4, hi: 10, hidden: 0, rate: 1, greedy: 1, extra: [0, 1] },
  egg: { tunnels: 2, slots: 4, lo: 4, hi: 10, hidden: 0, rate: 0.97, greedy: 1, extra: [1, 2] },
  carrot: { tunnels: 2, slots: 4, lo: 3, hi: 8, hidden: 0, rate: 0.95, greedy: 1, extra: [1, 2] },
  cookie: { tunnels: 2, slots: 3, lo: 3, hi: 9, hidden: 0, rate: 0.9, greedy: 1, extra: [1, 3] },
  popsicle: { tunnels: 3, slots: 3, lo: 3, hi: 9, hidden: 0, rate: 0.75, greedy: 1, extra: [1, 3] },
  toast: { tunnels: 3, slots: 3, lo: 4, hi: 10, hidden: 0, rate: 0.5, greedy: 1, extra: [1, 3] },
  grapes: { tunnels: 3, slots: 2, lo: 4, hi: 12, hidden: 0, rate: 0.4, greedy: 1, extra: [1, 3] },
  cheese: { tunnels: 3, slots: 2, lo: 4, hi: 12, hidden: 0, rate: 0.2, greedy: 1, extra: [2, 4] },
  hotdog: { tunnels: 3, slots: 2, lo: 4, hi: 12, hidden: 0, rate: 0.12, greedy: 1, extra: [2, 4] },
  avocado: { tunnels: 3, slots: 2, lo: 3, hi: 10, hidden: 0, rate: 0.08, greedy: 0.85, extra: [2, 5] },
  taco: { tunnels: 3, slots: 2, lo: 3, hi: 10, hidden: 0, rate: 0.08, greedy: 0.7, extra: [2, 5] },
  sandwich: { tunnels: 3, slots: 2, lo: 3, hi: 11, hidden: 0, rate: 0.08, greedy: 0.4, extra: [2, 5] },
  cake: { tunnels: 3, slots: 2, lo: 3, hi: 10, hidden: 0, rate: 0.06, greedy: 0.25, extra: [2, 6] },
  pineapple: { tunnels: 3, slots: 2, lo: 3, hi: 8, hidden: 3, rate: 0.05, greedy: 0.2, extra: [2, 6] },
  lollipop: { tunnels: 3, slots: 2, lo: 3, hi: 10, hidden: 4, rate: 0.03, greedy: 0.15, extra: [3, 7] },
  sundae: { tunnels: 4, slots: 2, lo: 3, hi: 10, hidden: 5, rate: 0.02, greedy: 0.12, extra: [3, 8] },
  tart: { tunnels: 4, slots: 2, lo: 3, hi: 9, hidden: 5, rate: 0.01, greedy: 0.1, extra: [3, 8] },
  basket: { tunnels: 4, slots: 2, lo: 3, hi: 10, hidden: 6, rate: 0, greedy: 0.05, extra: [4, 9] },
  bento: { tunnels: 4, slots: 2, lo: 3, hi: 11, hidden: 7, rate: 0, greedy: 0.02, extra: [4, 10] },
};

const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = opt('--only') ? new RegExp(opt('--only')!) : null;
const force = args.includes('--force');
let lock: Record<string, string> = {};
try {
  lock = JSON.parse(readFileSync(new URL('../src/levels/levels.lock.json', import.meta.url), 'utf8'));
} catch {
  /* nothing pinned */
}
const tries = Number(opt('--tries') ?? 300);
// --secs stops a level early once it has a layout; --nodes caps the solver on each candidate
// (a low cap rejects layouts whose hints would be slow on a phone; hints stop at 40000)
const secs = Number(opt('--secs') ?? Infinity);
const maxNodes = Number(opt('--nodes') ?? 120000);
let seed = Number(opt('--seed') ?? 7);
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const shuffle = <T>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function split(k: number, lo: number, hi: number): number[] {
  const parts: number[] = [];
  while (k > 0) {
    if (k <= hi) {
      parts.push(k);
      break;
    }
    let p = ri(lo, hi);
    if (k - p < lo && k - p > 0) p = k - lo >= lo ? k - lo : k; // avoid a tiny leftover
    parts.push(Math.min(p, k));
    k -= Math.min(p, k);
  }
  return parts;
}

function layout(pic: { art: string[]; under?: string[] }, sp: Spec): Squad[][] {
  const counts = countColours(parsePlate(pic).cells);
  const squads: Squad[] = [];
  counts.forEach((k, c) => {
    if (k) for (const n of split(k, sp.lo, sp.hi)) squads.push({ c, n });
  });
  shuffle(squads);
  const cols: Squad[][] = Array.from({ length: sp.tunnels }, () => []);
  for (const s of squads) {
    // the shortest tunnel, ties at random, so tunnels stay even
    const min = Math.min(...cols.map((c) => c.length));
    const pick = shuffle(cols.filter((c) => c.length === min))[0];
    pick.push(s);
  }
  // hide some squads that are not at the front
  const deep = shuffle(cols.flatMap((c) => c.slice(1)));
  for (const s of deep.slice(0, sp.hidden)) s.hidden = true;
  return cols;
}

/**
 * Sprinkle plates: play a random game (new squads of random colour and size,
 * re-sends of resting ones, never more resting than chambers), and make the
 * squads from what each one actually carried. Dealt into tunnels in the order
 * they were made, that game is always a way to clear the plate.
 */
function layoutBySim(pic: { art: string[]; under?: string[] }, sp: Spec): Squad[][] {
  const { w, h, cells } = parsePlate(pic);
  const g = geometry(w, h);
  type Sq = { c: number; cap: number; took: number };
  const made: Sq[] = [];
  const resting: Sq[] = [];
  const own = (c: number) => [...cells].some((v) => v !== EMPTY && topOf(v) === c);
  const all = [...new Set([...cells].filter((v) => v !== EMPTY).map(topOf))].filter((c) => c !== WILD);
  const lapOf = (s: Sq) => {
    for (const st of g.stations) {
      if (s.took === s.cap) break;
      const i = firstVisible(cells, st);
      if (i < 0) continue;
      const t = topOf(cells[i]);
      if (t !== s.c && t !== WILD) continue;
      cells[i] = peel(cells[i]);
      s.took++;
    }
  };
  for (let guard = 0; guard < 2000 && crumbCount(cells) > 0; guard++) {
    let s: Sq;
    if (resting.length && (resting.length >= sp.slots || rnd() < 0.35)) s = resting.splice(Math.floor(rnd() * resting.length), 1)[0];
    else {
      const seen = new Set<number>();
      for (const st of g.stations) {
        const i = firstVisible(cells, st);
        if (i >= 0 && topOf(cells[i]) !== WILD) seen.add(topOf(cells[i]));
      }
      const live = seen.size ? [...seen] : all.filter(own);
      const pool = live.length ? live : all;
      s = { c: pool[Math.floor(rnd() * pool.length)], cap: ri(sp.lo, sp.hi), took: 0 };
      made.push(s);
    }
    const before = s.took;
    lapOf(s);
    if (s.took === s.cap) continue; // full: home
    if (s.took === before && before > 0) {
      s.cap = s.took; // nothing more for it: it was full after its last lap
      continue;
    }
    if (resting.length >= sp.slots) {
      s.cap = s.took; // no room to rest: make it one that comes home full
      continue;
    }
    resting.push(s);
  }
  for (const s of resting) s.cap = s.took;
  const cols: Squad[][] = Array.from({ length: sp.tunnels }, () => []);
  for (const s of made) if (s.took > 0) cols[Math.floor(rnd() * cols.length)].push({ c: s.c, n: s.took });
  const deep = shuffle(cols.flatMap((c) => c.slice(1)));
  for (const s of deep.slice(0, sp.hidden)) s.hidden = true;
  return cols.filter((c) => c.length);
}

/** Freeze some crumbs, each until a random number of crumbs has been carried off. */
function placeIce(pic: { art: string[]; under?: string[] }, n: number): IceCube[] | undefined {
  if (!n) return undefined;
  const { w, cells } = parsePlate(pic);
  const total = crumbCount(cells);
  const spots = shuffle([...cells.keys()].filter((i) => cells[i] !== EMPTY)).slice(0, n);
  return spots.map((i) => ({ x: i % w, y: Math.floor(i / w), n: ri(2, Math.max(2, Math.floor(total * 0.5))) }));
}

/** Paint some chambers, each for a colour that some squad has (later on, two of one colour if it has several squads). */
function placeSeats(columns: Squad[][], n: number, distinct: boolean): number[] | undefined {
  if (!n) return undefined;
  let pool = shuffle(columns.flat().map((s) => s.c));
  if (distinct) pool = [...new Set(pool)]; // the first levels show one chamber per colour
  return pool.slice(0, n).sort((a, b) => a - b);
}

/** Padlock some tunnels, each with a key on a random crumb (never two keys on one crumb). */
function placeLocks(pic: { art: string[]; under?: string[] }, n: number, tunnels: number): Lock[] | undefined {
  if (!n) return undefined;
  const { w, cells } = parsePlate(pic);
  const spots = shuffle([...cells.keys()].filter((i) => cells[i] !== EMPTY));
  const ts = shuffle([...Array(tunnels).keys()]).slice(0, n).sort((a, b) => a - b);
  return ts.map((t, j) => ({ t, x: spots[j] % w, y: Math.floor(spots[j] / w) }));
}

const file = new URL('../src/levels/levels.json', import.meta.url);
// --out writes elsewhere (to run sets in parallel, then merge with --merge a.json,b.json)
const outFile = opt('--out') ? new URL(opt('--out')!, `file://${process.cwd()}/`) : file;
const merge = (opt('--merge') ?? '').split(',').filter(Boolean);
let existing: LevelDef[] = [];
try {
  existing = JSON.parse(readFileSync(file, 'utf8'));
} catch {
  /* first run */
}

const out: LevelDef[] = [];
// levels made by parallel runs replace the ones here
for (const m of merge) {
  for (const lv of JSON.parse(readFileSync(m, 'utf8')) as LevelDef[]) {
    const k = existing.findIndex((l) => l.id === lv.id);
    if (k >= 0) existing[k] = lv;
    else existing.push(lv);
  }
}

for (const [pi, pic] of PICTURES.entries()) {
  const sp = specFor(pic.id, pi);
  const old = existing.find((l) => l.id === pic.id);
  if (!sp) throw new Error(`${pic.id}: no spec`);
  if ((only && !only.test(pic.id)) || (lock[pic.id] && !force)) {
    if (old) {
      const { tip: _t, ...keep } = old;
      out.push({ ...keep, name: pic.name, ...(pic.tip ? { tip: pic.tip } : {}), art: pic.art, ...(pic.under ? { under: pic.under } : {}) });
    } else if (lock[pic.id]) throw new Error(`${pic.id} is pinned but missing from levels.json`);
    continue;
  }
  if (sp.doubles) {
    out.push(rollSecond(pic, { ...sp, doubles: sp.doubles }, { rnd, seconds: Number(opt('--seconds') ?? 30), split }));
    continue;
  }
  let best: { lv: LevelDef; score: number; rate: number; greedy: number } | null = null;
  const t0 = Date.now();
  let unsolved = 0;
  let idle = 0;
  for (let t = 0; t < tries; t++) {
    if (best && Date.now() - t0 > secs * 1000) break;
    const columns = pic.art.some((r) => r.includes('S')) ? layoutBySim(pic, sp) : layout(pic, sp);
    const locks = placeLocks(pic, sp.locks ?? 0, sp.tunnels);
    const ice = placeIce(pic, sp.ice ?? 0);
    const picks = sp.picks ? placePicks(pic, sp.picks, rnd) : undefined;
    if (picks && picks.length < sp.picks!) continue;
    const [slots, painted] = sp.seats ? sp.seats[ri(0, sp.seats.length - 1)] : [sp.slots, 0];
    const seats = placeSeats(columns, painted, sp.tunnels === 2);
    const base = {
      art: pic.art,
      ...(pic.under ? { under: pic.under } : {}),
      columns,
      slots,
      ...(locks ? { locks } : {}),
      ...(ice ? { ice } : {}),
      ...(picks ? { picks } : {}),
      ...(seats ? { seats } : {}),
    };
    checkLevel(base);
    // cheap checks first: skip the solver if the clear rates alone can't beat the best so far
    const rate = randomClearRate(base, 150, t + 1);
    const greedy = greedyClearRate(base, 30, t + 1);
    // Sprinkles turned steep where the obvious play never worked; in Toothpicks keep it working now and then
    const steep = sp.picks && greedy === 0 && sp.greedy > 0 ? 0.15 : 0;
    const off = Math.abs(rate - sp.rate) + Math.abs(greedy - sp.greedy) + steep;
    if (best && off >= best.score) continue;
    const sol = solve(base, maxNodes);
    if (!sol || sol === 'limit') {
      unsolved++;
      continue;
    }
    const squads = columns.reduce((a, c) => a + c.length, 0);
    const extra = sol.par - squads;
    const score =
      off +
      (extra < sp.extra[0] ? 0.3 * (sp.extra[0] - extra) : 0) +
      (extra > sp.extra[1] ? 0.3 * (extra - sp.extra[1]) : 0);
    if (!best || score < best.score) {
      if (seats) {
        const m = paintMatters({ ...base, par: sol.par, solution: sol.solution }, maxNodes);
        if (!m.used || !m.restricts) {
          idle++;
          continue;
        }
      }
      if (picks) {
        // every toothpick has to earn its place
        const lv = { ...base, par: sol.par, solution: sol.solution };
        if (!matters(lv, picks) || picks.some((p) => !matters(lv, [p]))) {
          idle++;
          continue;
        }
      }
      best = {
        score,
        rate,
        greedy,
        lv: { id: pic.id, name: pic.name, ...(pic.tip ? { tip: pic.tip } : {}), ...base, par: sol.par, solution: sol.solution },
      };
    }
  }
  if (!best) throw new Error(`${pic.id}: no solvable layout`);
  const squads = best.lv.columns.reduce((a, c) => a + c.length, 0);
  console.log(
    `${pic.id.padEnd(11)} squads ${String(squads).padStart(2)}  par ${String(best.lv.par).padStart(2)}  rate ${best.rate.toFixed(2)} (want ${sp.rate})  greedy ${best.greedy.toFixed(2)} (want ${sp.greedy})  score ${best.score.toFixed(2)}  unsolved ${unsolved}/${tries}${best.lv.seats ? `  chambers ${best.lv.slots}/${best.lv.seats.length}` : ''}${sp.seats ? `  paint idle ${idle}` : ''}${sp.picks ? `  idle toothpicks ${idle}` : ''}  ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  out.push(best.lv);
}

const json =
  '[\n' +
  out
    .map((l) => {
      // plain values on one line, then a line per list: the picture first, whatever its mechanic adds, squads, solution
      const all = Object.entries(l);
      const head = JSON.stringify(Object.fromEntries(all.filter(([, v]) => !Array.isArray(v)))).slice(0, -1);
      const extras = all.filter(([k, v]) => Array.isArray(v) && !['art', 'columns', 'solution'].includes(k));
      const lists = [['art', l.art], ...extras].map(([k, v]) => `    "${k}": ${JSON.stringify(v)},\n`).join('');
      return `  ${head},\n${lists}    "columns": [\n${l.columns.map((c) => `      ${JSON.stringify(c)}`).join(',\n')}\n    ],\n    "solution": ${JSON.stringify(l.solution)}\n  }`;
    })
    .join(',\n') +
  '\n]\n';
writeFileSync(outFile, json);
console.log(`wrote ${out.length} levels`);

/**
 * The picture and the ant trail around it.
 *
 * The trail runs one cell outside the picture, clockwise on screen: from the
 * anthill below the middle of the bottom edge, left along the bottom, up the
 * left side, across the top and down the right side, back to the anthill.
 * Each step of the trail is a "station" beside one row or column; an ant at a
 * station looks straight in along that row or column and sees the first crumb.
 */
import { WILD, colourOf } from './palette';
import { fits } from './seats';
import type { LevelDef, Pick as Toothpick, Playable, Squad } from './types';

export const EMPTY = -1;

/*
 * A plate cell is EMPTY, or a crumb colour 0-10 (10 is sprinkles), or a
 * layered crumb: the top colour plus 11 x (the colour underneath + 1), where
 * the colour underneath is 0-9. Squads only ever see the top.
 */
const LAYER = 11;
export const topOf = (v: number) => (v < 0 ? EMPTY : v % LAYER);
/** What is left of a spot once its top crumb is carried off. */
export const peel = (v: number) => (v >= LAYER ? Math.floor(v / LAYER) - 1 : EMPTY);
/** The colour underneath, or EMPTY. */
export const underOf = (v: number) => peel(v);
/** Crumbs on the plate, counting both layers. */
export function crumbCount(cells: Int8Array): number {
  let n = 0;
  for (const v of cells) if (v !== EMPTY) n += v >= LAYER ? 2 : 1;
  return n;
}

/** Would a squad of colour c carry off this crumb (ice aside)? */
export const canTake = (v: number, c: number) => {
  const t = topOf(v);
  return t === c || t === WILD;
};

/** A crumb frozen in an ice cube while more than `thaw` crumbs are left on the plate. */
export interface Ice {
  cell: number;
  thaw: number;
}

export const isFrozen = (ice: Ice[], cell: number, left: number) => {
  for (const f of ice) if (f.cell === cell && left > f.thaw) return true;
  return false;
};

export interface Station {
  /** Position in cell units; the picture spans [0,w] x [0,h]. */
  x: number;
  y: number;
  /** Cells along the line of sight, nearest first, up to the first toothpick. Never empty. */
  line: number[];
  side: 'bottom' | 'left' | 'top' | 'right';
}

export interface Geometry {
  w: number;
  h: number;
  stations: Station[];
  /** The anthill door, below the first station. */
  door: { x: number; y: number };
}

export function parseArt(art: string[]): { w: number; h: number; cells: Int8Array } {
  const h = art.length;
  const w = Math.max(...art.map((r) => r.length));
  const cells = new Int8Array(w * h).fill(EMPTY);
  art.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.' || ch === ' ') return;
      const c = colourOf(ch);
      if (c < 0) throw new Error(`unknown crumb '${ch}'`);
      cells[y * w + x] = c;
    });
  });
  return { w, h, cells };
}

/** The whole plate: the picture, with any crumbs underneath folded in. */
export function parsePlate(lv: Pick<LevelDef, 'art' | 'under'>): { w: number; h: number; cells: Int8Array } {
  const p = parseArt(lv.art);
  if (!lv.under) return p;
  const u = parseArt(lv.under);
  if (u.w > p.w || u.h > p.h) throw new Error('under layer is bigger than the picture');
  for (let y = 0; y < u.h; y++)
    for (let x = 0; x < u.w; x++) {
      const c = u.cells[y * u.w + x];
      if (c === EMPTY) continue;
      const i = y * p.w + x;
      if (p.cells[i] === EMPTY) throw new Error(`under crumb at ${x},${y} has nothing on top`);
      if (c === WILD) throw new Error('sprinkles can only lie on top');
      p.cells[i] = p.cells[i] + LAYER * (c + 1);
    }
  return p;
}

/** Cell indexes of the key crumbs, by lock. */
export function lockCells(lv: Pick<LevelDef, 'locks' | 'art'>): { t: number; cell: number }[] {
  if (!lv.locks?.length) return [];
  const w = Math.max(...lv.art.map((r) => r.length));
  return lv.locks.map((l) => ({ t: l.t, cell: l.y * w + l.x }));
}

/** Ice cubes, with the crumb count at which each thaws. */
export function iceCells(lv: Pick<LevelDef, 'ice' | 'art' | 'under'>): Ice[] {
  if (!lv.ice?.length) return [];
  const { w, cells } = parsePlate(lv);
  const total = crumbCount(cells);
  return lv.ice.map((f) => ({ cell: f.y * w + f.x, thaw: total - f.n }));
}

/** Is tunnel t still padlocked? */
export const isLocked = (cells: Int8Array, locks: { t: number; cell: number }[], t: number) =>
  locks.some((l) => l.t === t && cells[l.cell] !== EMPTY);

const geoCache = new Map<string, Geometry>();

/** The pairs of neighbouring cells that toothpicks stand between, as "low,high" cell indexes. */
export function pickEdges(w: number, picks: Toothpick[]): Set<string> {
  const out = new Set<string>();
  for (const p of picks)
    for (let k = 0; k < p.n; k++) {
      const i = p.d === 'v' ? (p.y + k) * w + p.x : p.y * w + p.x + k;
      out.add(`${p.d === 'v' ? i - 1 : i - w},${i}`);
    }
  return out;
}

/** The trail round a w x h plate, with every line of sight cut short at the first toothpick. */
export function geometry(w: number, h: number, picks: Toothpick[] = []): Geometry {
  const key = `${w}x${h}${picks.map((p) => `;${p.d}${p.x},${p.y},${p.n}`).join('')}`;
  const hit = geoCache.get(key);
  if (hit) return hit;
  const edges = pickEdges(w, picks);
  const cut = (line: number[]) => {
    if (!edges.size) return line;
    const k = line.findIndex((a, j) => j + 1 < line.length && edges.has(`${Math.min(a, line[j + 1])},${Math.max(a, line[j + 1])}`));
    return k < 0 ? line : line.slice(0, k + 1);
  };
  const all: Station[] = [];
  const col = (x: number, fromBottom: boolean) =>
    cut(Array.from({ length: h }, (_, i) => (fromBottom ? h - 1 - i : i) * w + x));
  const row = (y: number, fromLeft: boolean) =>
    cut(Array.from({ length: w }, (_, i) => y * w + (fromLeft ? i : w - 1 - i)));
  for (let x = w - 1; x >= 0; x--) all.push({ x: x + 0.5, y: h + 0.5, line: col(x, true), side: 'bottom' });
  for (let y = h - 1; y >= 0; y--) all.push({ x: -0.5, y: y + 0.5, line: row(y, true), side: 'left' });
  for (let x = 0; x < w; x++) all.push({ x: x + 0.5, y: -0.5, line: col(x, false), side: 'top' });
  for (let y = 0; y < h; y++) all.push({ x: w + 0.5, y: y + 0.5, line: row(y, false), side: 'right' });
  // start at the middle of the bottom edge (just left of it on even widths)
  const mid = Math.floor((w - 1) / 2);
  const start = w - 1 - mid;
  const stations = [...all.slice(start), ...all.slice(0, start)];
  const g = { w, h, stations, door: { x: w / 2, y: h + 1.7 } };
  geoCache.set(key, g);
  return g;
}

/** The first crumb an ant at this station can see, or -1. */
export function firstVisible(cells: Int8Array, st: Station): number {
  for (const i of st.line) if (cells[i] !== EMPTY) return i;
  return -1;
}

/**
 * A level worked out once, for the solver and the live game. A new mechanic
 * adds its field here instead of another argument everywhere.
 */
export interface Rules {
  g: Geometry;
  /** The plate at the start. */
  cells: Int8Array;
  columns: Squad[][];
  slots: number;
  locks: { t: number; cell: number }[];
  ice: Ice[];
  /** Painted chambers, by colour (counted in slots). */
  seats: number[];
}

export function rulesOf(lv: Playable): Rules {
  const { w, h, cells } = parsePlate(lv);
  return { g: geometry(w, h, lv.picks), cells, columns: lv.columns, slots: lv.slots, locks: lockCells(lv), ice: iceCells(lv), seats: lv.seats ?? [] };
}

/** Is there a chamber for a hungry squad of colour c, with these squads already resting? */
export const roomFor = (r: Rules, rest: Rest[], c: number) =>
  r.seats.length ? fits([...rest.map((s) => s[0]), c], r.slots, r.seats) : rest.length < r.slots;

/**
 * A squad as the solver keeps it: [colour, crumbs], then the colour and
 * crumbs of its second helping if that is still to come.
 */
export type Rest = [c: number, n: number, ...then: number[]];

export const packed = (s: Pick<Squad, 'c' | 'n' | 'then'>): Rest => (s.then ? [s.c, s.n, s.then.c, s.then.n] : [s.c, s.n]);

/** Crumbs a squad still has to carry, both helpings together. */
export const appetite = (s: Pick<Squad, 'n' | 'then'>) => s.n + (s.then?.n ?? 0);

/**
 * One whole lap by a lone squad, mutating cells. When its first number runs
 * out it looks for its second colour from the next station on. Returns what
 * is left of the squad, or null if it went home full. A frozen crumb blocks
 * the view and can't be taken until it thaws.
 */
export function march(cells: Int8Array, r: Pick<Rules, 'g' | 'ice'>, squad: Rest): Rest | null {
  const { g, ice } = r;
  let [c, n, c2, n2] = squad;
  let more = squad.length > 2;
  let left = ice.length ? crumbCount(cells) : 0;
  for (const st of g.stations) {
    if (n === 0) break;
    const i = firstVisible(cells, st);
    if (i >= 0 && canTake(cells[i], c) && !(ice.length && isFrozen(ice, i, left))) {
      cells[i] = peel(cells[i]);
      n--;
      left--;
      if (n === 0 && more) {
        [c, n] = [c2, n2];
        more = false;
      }
    }
  }
  return n === 0 ? null : more ? [c, n, c2, n2] : [c, n];
}

/**
 * One whole lap by a lone squad of colour c with n crumbs to carry, mutating
 * cells. Returns the crumbs left to carry.
 */
export function lap(cells: Int8Array, r: Pick<Rules, 'g' | 'ice'>, c: number, n: number): number {
  return n === 0 ? 0 : (march(cells, r, [c, n])?.[1] ?? 0);
}

export function countColours(cells: Int8Array): number[] {
  const out: number[] = [];
  for (const v of cells) {
    if (v === EMPTY) continue;
    const c = topOf(v);
    out[c] = (out[c] ?? 0) + 1;
    const u = underOf(v);
    if (u !== EMPTY) out[u] = (out[u] ?? 0) + 1;
  }
  return out;
}

/**
 * Some colour has more crumbs left than its squads can still carry, so the
 * plate can never be cleared. Only sprinkles can cause it: they went to a
 * squad that didn't need them, and another squad is left short.
 */
export function starved(cells: Int8Array, caps: number[]): boolean {
  const have = countColours(cells);
  return have.some((n, c) => c !== WILD && n > (caps[c] ?? 0));
}

/** Crumbs shut in by toothpicks on every side: no ant could ever see them. */
export function shutIn(cells: Int8Array, g: Geometry): number[] {
  const seen = new Set(g.stations.flatMap((s) => s.line));
  return [...cells.keys()].filter((i) => cells[i] !== EMPTY && !seen.has(i));
}

/** Throws if the squads don't carry exactly the crumbs in the picture. */
export function checkLevel(lv: Playable) {
  const { w, h, cells } = parsePlate(lv);
  const total = crumbCount(cells);
  for (const p of lv.picks ?? []) {
    // inside the plate, with a cell on both sides all along it
    const ok =
      p.n >= 1 &&
      (p.d === 'v' ? p.x > 0 && p.x < w && p.y >= 0 && p.y + p.n <= h : p.y > 0 && p.y < h && p.x >= 0 && p.x + p.n <= w);
    if (!ok) throw new Error(`toothpick at ${p.x},${p.y} is not inside the plate`);
  }
  if (lv.picks) {
    if (pickEdges(w, lv.picks).size !== lv.picks.reduce((a, p) => a + p.n, 0)) throw new Error('two toothpicks overlap');
    const shut = shutIn(cells, geometry(w, h, lv.picks));
    if (shut.length) throw new Error(`crumb ${shut[0]} is shut in by toothpicks`);
  }
  for (const f of lv.ice ?? []) {
    if (f.x < 0 || f.y < 0 || f.x >= w || f.y >= h || cells[f.y * w + f.x] === EMPTY) throw new Error(`ice at ${f.x},${f.y} is not on a crumb`);
    if (f.n < 1 || f.n >= total) throw new Error(`ice at ${f.x},${f.y} never thaws`);
  }
  for (const l of lv.locks ?? []) {
    if (l.t < 0 || l.t >= lv.columns.length) throw new Error(`lock on missing tunnel ${l.t}`);
    if (l.x < 0 || l.y < 0 || l.x >= w || l.y >= h || cells[l.y * w + l.x] === EMPTY) throw new Error(`key at ${l.x},${l.y} is not on a crumb`);
  }
  if (lv.locks && new Set(lv.locks.map((l) => l.t)).size !== lv.locks.length) throw new Error('two locks on one tunnel');
  const need = countColours(cells);
  const have: number[] = [];
  for (const col of lv.columns)
    for (const s of col) {
      if (s.c === WILD || s.c < 0 || s.c > WILD) throw new Error(`no squad can be colour ${s.c}`);
      have[s.c] = (have[s.c] ?? 0) + s.n;
      if (!s.then) continue;
      const { c, n } = s.then;
      if (c === WILD || c < 0 || c > WILD || c === s.c) throw new Error(`no second helping can be colour ${c}`);
      if (s.n < 1 || n < 1) throw new Error('both helpings need at least one crumb');
      have[c] = (have[c] ?? 0) + n;
    }
  // sprinkles go to any squad, so each colour needs at least its own crumbs, and the totals match
  for (let c = 0; c < WILD; c++)
    if ((have[c] ?? 0) < (need[c] ?? 0) || (!need[WILD] && (have[c] ?? 0) !== (need[c] ?? 0)))
      throw new Error(`colour ${c}: picture has ${need[c] ?? 0}, squads carry ${have[c] ?? 0}`);
  const carry = have.reduce((a, b) => a + (b ?? 0), 0);
  if (carry !== total) throw new Error(`squads carry ${carry} crumbs, the plate has ${total}`);
  if (lv.seats) {
    if (!lv.seats.length || lv.seats.length > lv.slots) throw new Error(`${lv.seats.length} painted chambers out of ${lv.slots}`);
    for (const c of lv.seats) if (c === WILD || !have[c]) throw new Error(`a chamber is painted colour ${c}, which no squad has`);
  }
  if (lv.slots < 1) throw new Error('needs a resting chamber');
}

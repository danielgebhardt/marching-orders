/**
 * The picture and the ant trail around it.
 *
 * The trail runs one cell outside the picture, clockwise on screen: from the
 * anthill below the middle of the bottom edge, left along the bottom, up the
 * left side, across the top and down the right side, back to the anthill.
 * Each step of the trail is a "station" beside one row or column; an ant at a
 * station looks straight in along that row or column and sees the first crumb.
 */
import { colourOf } from './palette';
import type { LevelDef } from './types';

export const EMPTY = -1;

/*
 * A plate cell is EMPTY, or a crumb colour 0-9, or a layered crumb: the top
 * colour plus 10 x (the colour underneath + 1). Squads only ever see the top.
 */
export const topOf = (v: number) => (v < 0 ? EMPTY : v % 10);
/** What is left of a spot once its top crumb is carried off. */
export const peel = (v: number) => (v >= 10 ? Math.floor(v / 10) - 1 : EMPTY);
/** The colour underneath, or EMPTY. */
export const underOf = (v: number) => peel(v);
/** Crumbs on the plate, counting both layers. */
export function crumbCount(cells: Int8Array): number {
  let n = 0;
  for (const v of cells) if (v !== EMPTY) n += v >= 10 ? 2 : 1;
  return n;
}

export interface Station {
  /** Position in cell units; the picture spans [0,w] x [0,h]. */
  x: number;
  y: number;
  /** Cells along the line of sight, nearest first. */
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
      p.cells[i] = p.cells[i] + 10 * (c + 1);
    }
  return p;
}

/** Cell indexes of the key crumbs, by lock. */
export function lockCells(lv: Pick<LevelDef, 'locks' | 'art'>): { t: number; cell: number }[] {
  if (!lv.locks?.length) return [];
  const w = Math.max(...lv.art.map((r) => r.length));
  return lv.locks.map((l) => ({ t: l.t, cell: l.y * w + l.x }));
}

/** Is tunnel t still padlocked? */
export const isLocked = (cells: Int8Array, locks: { t: number; cell: number }[], t: number) =>
  locks.some((l) => l.t === t && cells[l.cell] !== EMPTY);

const geoCache = new Map<string, Geometry>();

export function geometry(w: number, h: number): Geometry {
  const key = `${w}x${h}`;
  const hit = geoCache.get(key);
  if (hit) return hit;
  const all: Station[] = [];
  const col = (x: number, fromBottom: boolean) =>
    Array.from({ length: h }, (_, i) => (fromBottom ? h - 1 - i : i) * w + x);
  const row = (y: number, fromLeft: boolean) =>
    Array.from({ length: w }, (_, i) => y * w + (fromLeft ? i : w - 1 - i));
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
 * One whole lap by a lone squad of colour c with n crumbs to carry, mutating
 * cells. Stops as soon as the squad is full. Returns the crumbs left to carry.
 */
export function lap(cells: Int8Array, g: Geometry, c: number, n: number): number {
  for (const st of g.stations) {
    if (n === 0) break;
    const i = firstVisible(cells, st);
    if (i >= 0 && topOf(cells[i]) === c) {
      cells[i] = peel(cells[i]);
      n--;
    }
  }
  return n;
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

/** Throws if the squads don't carry exactly the crumbs in the picture. */
export function checkLevel(lv: Pick<LevelDef, 'art' | 'under' | 'columns' | 'slots' | 'locks'>) {
  const { w, h, cells } = parsePlate(lv);
  for (const l of lv.locks ?? []) {
    if (l.t < 0 || l.t >= lv.columns.length) throw new Error(`lock on missing tunnel ${l.t}`);
    if (l.x < 0 || l.y < 0 || l.x >= w || l.y >= h || cells[l.y * w + l.x] === EMPTY) throw new Error(`key at ${l.x},${l.y} is not on a crumb`);
  }
  if (lv.locks && new Set(lv.locks.map((l) => l.t)).size !== lv.locks.length) throw new Error('two locks on one tunnel');
  const need = countColours(cells);
  const have: number[] = [];
  for (const col of lv.columns) for (const s of col) have[s.c] = (have[s.c] ?? 0) + s.n;
  const n = Math.max(need.length, have.length);
  for (let c = 0; c < n; c++)
    if ((need[c] ?? 0) !== (have[c] ?? 0)) throw new Error(`colour ${c}: picture has ${need[c] ?? 0}, squads carry ${have[c] ?? 0}`);
  if (lv.slots < 1) throw new Error('needs a resting chamber');
}

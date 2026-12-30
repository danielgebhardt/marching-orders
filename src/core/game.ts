/**
 * The live game: squads march round the trail in lock-step, one station per
 * step. Pure and deterministic, so the UI, the tests and the e2e runner all
 * drive exactly the same rules.
 *
 * Rules
 * - Tap the front squad of a tunnel, or a resting squad, to send it out. It
 *   joins the queue at the anthill door and steps onto the trail when the
 *   ant ahead is at least GAP stations along.
 * - At every station a squad looks in along that row or column. If the first
 *   crumb it sees is its own colour (and it still has room), it takes it.
 * - A squad that has carried all its crumbs goes home for good.
 * - A squad that finishes a lap still hungry needs a free resting chamber. A
 *   resting squad gives up its chamber as soon as it is tapped. No free
 *   chamber means a traffic jam, and the level is lost (unless rescued).
 * - Some crumbs have another crumb underneath. Carrying off the top one
 *   uncovers it, and it blocks the view until it is carried off too.
 * - A padlocked tunnel can't send squads until its key crumb is carried off.
 * - A crumb in an ice cube blocks the view and can't be taken until enough
 *   crumbs have been carried off for it to thaw.
 * - Sprinkles: any squad carries them, and they count toward its number.
 * - Reserved seats: only a squad of its colour can rest in a painted chamber.
 *   A squad takes its own colour's chamber first, then a plain one, and moves
 *   over from a plain one when its own colour's chamber frees up.
 * - Second helpings: some squads carry two colours. When the first number
 *   runs out, the squad changes colour and looks for the second from the next
 *   station on, on the same lap. It goes home when both are done.
 * - The level is won when the plate is empty.
 */
import {
  EMPTY,
  appetite,
  type Geometry,
  type Ice,
  canTake,
  crumbCount,
  firstVisible,
  isFrozen,
  isLocked,
  march,
  packed,
  peel,
  rulesOf,
  starved,
  topOf,
} from './board';
import { chamberFor } from './seats';
import type { LevelDef, Squad } from './types';

export const GAP = 3;

export interface Runner {
  id: number;
  c: number;
  n: number;
  /** Its second helping, until it moves on to it. */
  then?: Squad['then'];
  /** Crumbs it set out with on this lap, both helpings (for the pitch of the pick-up sound). */
  start: number;
  /** Station index; -1 while queued at the door. */
  pos: number;
  /** Steps still needed to walk to the door before it can step out. */
  walk: number;
  from: 'tunnel' | 'rest';
}

export type GameEvent =
  | { t: 'enter'; id: number }
  | { t: 'take'; id: number; cell: number; c: number; station: number; left: number; k: number }
  | { t: 'switch'; id: number; c: number }
  | { t: 'home'; id: number; station: number }
  | { t: 'unlock'; tunnel: number }
  | { t: 'thaw'; cell: number }
  | { t: 'rest'; id: number; slot: number }
  | { t: 'jam'; id: number }
  | { t: 'stuck' }
  | { t: 'stranded' }
  | { t: 'won' };

export type Status = 'play' | 'jam' | 'won';

export class Game {
  readonly g: Geometry;
  readonly cells: Int8Array;
  readonly tunnels: Squad[][];
  readonly locks: { t: number; cell: number }[];
  readonly ice: Ice[];
  slots: (Runner | null)[];
  /** Each chamber's paint: the only colour that can rest there, or null for a plain one. */
  readonly paint: (number | null)[];
  trail: Runner[] = [];
  queue: Runner[] = [];
  status: Status = 'play';
  taps = 0;
  rescues = 0;
  /** The squad that came home to a full anthill. */
  jammed: Runner | null = null;
  private nextId = 1;
  private left: number;

  /**
   * walkSteps: how many steps a tapped squad takes to reach the door (0 in
   * tests; the UI uses a few so the walk can be animated).
   */
  constructor(
    readonly level: LevelDef,
    readonly walkSteps = 0,
  ) {
    const r = rulesOf(level);
    this.g = r.g;
    this.cells = r.cells;
    this.left = crumbCount(r.cells);
    this.locks = r.locks;
    this.ice = r.ice;
    this.tunnels = level.columns.map((col) => col.map((s) => ({ ...s })));
    this.slots = Array.from({ length: level.slots }, () => null);
    this.paint = this.slots.map((_, i) => level.seats?.[i] ?? null);
  }

  get crumbsLeft() {
    return this.left;
  }

  get busy() {
    return this.trail.length > 0 || this.queue.length > 0;
  }

  /** Is the crumb at this cell still in its ice cube? */
  frozen(cell: number) {
    return this.ice.length > 0 && isFrozen(this.ice, cell, this.left);
  }

  locked(i: number) {
    return isLocked(this.cells, this.locks, i);
  }

  canSendTunnel(i: number) {
    return this.status === 'play' && (this.tunnels[i]?.length ?? 0) > 0 && !this.locked(i);
  }

  sendTunnel(i: number): Runner | null {
    if (!this.canSendTunnel(i)) return null;
    const s = this.tunnels[i].shift()!;
    if (this.tunnels[i][0]) this.tunnels[i][0].hidden = false;
    const r: Runner = { id: this.nextId++, c: s.c, n: s.n, ...(s.then ? { then: s.then } : {}), start: appetite(s), pos: -1, walk: this.walkSteps, from: 'tunnel' };
    this.queue.push(r);
    this.taps++;
    return r;
  }

  sendRest(slot: number): Runner | null {
    const r = this.slots[slot];
    if (this.status !== 'play' || !r) return null;
    this.slots[slot] = null;
    // a squad of this colour waiting in a plain chamber moves into its own seat
    if (this.paint[slot] !== null) {
      const k = this.slots.findIndex((o, i) => o?.c === this.paint[slot] && this.paint[i] === null);
      if (k >= 0) {
        this.slots[slot] = this.slots[k];
        this.slots[k] = null;
      }
    }
    r.pos = -1;
    r.walk = this.walkSteps;
    r.start = appetite(r);
    r.from = 'rest';
    this.queue.push(r);
    this.taps++;
    return r;
  }

  /** Advance every squad one station. */
  step(): GameEvent[] {
    const ev: GameEvent[] = [];
    if (this.status !== 'play') return ev;
    const L = this.g.stations.length;
    // front-most first, so a squad ahead gets first pick
    this.trail.sort((a, b) => b.pos - a.pos);
    for (const r of [...this.trail]) {
      r.pos++;
      if (r.pos >= L) {
        this.trail.splice(this.trail.indexOf(r), 1);
        const slot = chamberFor(r.c, this.slots, this.paint);
        if (slot < 0) {
          this.status = 'jam';
          this.jammed = r;
          ev.push({ t: 'jam', id: r.id });
          return ev;
        }
        this.slots[slot] = r;
        ev.push({ t: 'rest', id: r.id, slot });
        continue;
      }
      this.act(r, ev);
    }
    for (const r of this.queue) if (r.walk > 0) r.walk--;
    if (this.queue.length && this.queue[0].walk === 0 && this.trail.every((r) => r.pos >= GAP)) {
      const r = this.queue.shift()!;
      r.pos = 0;
      this.trail.push(r);
      ev.push({ t: 'enter', id: r.id });
      this.act(r, ev);
    }
    if (this.left === 0) {
      this.status = 'won';
      ev.push({ t: 'won' });
    } else if (!this.busy && ev.length && this.isStranded()) {
      ev.push({ t: 'stranded' });
    } else if (!this.busy && ev.length && this.isStuck()) {
      // a hint, not a loss: squads moving together can occasionally do what
      // no single squad can, so the player may keep trying
      ev.push({ t: 'stuck' });
    }
    return ev;
  }

  private act(r: Runner, ev: GameEvent[]) {
    const st = this.g.stations[r.pos];
    const i = firstVisible(this.cells, st);
    if (i < 0 || !canTake(this.cells[i], r.c) || r.n === 0 || this.frozen(i)) return;
    const c = topOf(this.cells[i]);
    this.cells[i] = peel(this.cells[i]);
    this.left--;
    r.n--;
    ev.push({ t: 'take', id: r.id, cell: i, c, station: r.pos, left: r.n, k: r.start - appetite(r) - 1 });
    for (const f of this.ice) if (f.thaw === this.left && this.cells[f.cell] !== EMPTY) ev.push({ t: 'thaw', cell: f.cell });
    if (this.cells[i] === EMPTY) for (const l of this.locks) if (l.cell === i) ev.push({ t: 'unlock', tunnel: l.t });
    if (r.n === 0 && r.then) {
      ({ c: r.c, n: r.n } = r.then);
      r.then = undefined;
      ev.push({ t: 'switch', id: r.id, c: r.c });
    }
    if (r.n === 0) {
      this.trail.splice(this.trail.indexOf(r), 1);
      ev.push({ t: 'home', id: r.id, station: r.pos });
    }
  }

  /** The sprinkles went to the wrong squads: some squad can never fill up. */
  isStranded(): boolean {
    const caps: number[] = [];
    const add = (s: Pick<Squad, 'c' | 'n' | 'then'>) => {
      caps[s.c] = (caps[s.c] ?? 0) + s.n;
      if (s.then) caps[s.then.c] = (caps[s.then.c] ?? 0) + s.then.n;
    };
    for (const t of this.tunnels) for (const s of t) add(s);
    for (const r of [...this.slots, ...this.trail, ...this.queue]) if (r) add(r);
    return starved(this.cells, caps);
  }

  /**
   * No chamber is free for the squads that are left and nothing can help: no resting squad would take a
   * crumb on another lap, and every tunnel squad would come home hungry.
   */
  isStuck(): boolean {
    if (this.slots.some((r, i) => !r && this.paint[i] === null)) return false;
    for (const r of this.slots) {
      if (r && march(this.cells.slice(), this, packed(r))?.join() !== packed(r).join()) return false;
    }
    for (const [i, t] of this.tunnels.entries()) {
      const s = t[0];
      if (!s || this.locked(i)) continue;
      const left = march(this.cells.slice(), this, packed(s));
      if (!left || chamberFor(left[0], this.slots, this.paint) >= 0) return false;
    }
    return true;
  }

  /** After a jam or at a dead end: dig one more chamber and carry on. */
  rescue() {
    if (this.status === 'won') return;
    this.slots.push(null);
    this.paint.push(null);
    this.rescues++;
    if (this.jammed) {
      this.slots[this.slots.length - 1] = this.jammed;
      this.jammed = null;
    }
    this.status = 'play';
  }

  /** Run until nothing is moving (tests and the e2e runner). */
  settle(limit = 100000): GameEvent[] {
    const all: GameEvent[] = [];
    while (this.busy && this.status === 'play' && limit-- > 0) all.push(...this.step());
    return all;
  }
}

/** Stars: 3 within par + 1, 2 within par + 3, else 1; each rescue or hint costs one (min 1). */
export function stars(taps: number, par: number, rescues: number): number {
  const base = taps <= par + 1 ? 3 : taps <= par + 3 ? 2 : 1;
  return Math.max(1, base - rescues);
}

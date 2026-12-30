/**
 * Reserved seats: painted chambers where only a squad of that colour can rest.
 *
 * A squad that comes home hungry takes a free chamber of its own colour first,
 * then a plain one. When a painted chamber frees up, a squad of that colour
 * resting in a plain chamber moves over. So which squads fit depends only on
 * how many of each colour are resting, never on the order they came home.
 */

/** Can squads of these colours all rest at once, in `slots` chambers of which `seats` are painted? */
export function fits(colours: number[], slots: number, seats: number[] = []): boolean {
  if (!seats.length) return colours.length <= slots;
  const free = seats.slice();
  let plain = slots - seats.length;
  for (const c of colours) {
    const k = free.indexOf(c);
    if (k >= 0) free.splice(k, 1);
    else if (--plain < 0) return false;
  }
  return true;
}

/** The chamber a squad of colour c rests in, or -1. `paint` holds each chamber's colour, null when plain. */
export function chamberFor(c: number, taken: readonly unknown[], paint: readonly (number | null)[]): number {
  const own = paint.findIndex((p, i) => p === c && !taken[i]);
  return own >= 0 ? own : paint.findIndex((p, i) => p === null && !taken[i]);
}

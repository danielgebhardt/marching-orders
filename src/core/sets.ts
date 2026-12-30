/**
 * Level sets, in play order. Display numbers run on across sets (Picnic is
 * 1-30, Double Decker 31-60, ...). Append new sets at the end, so existing
 * numbers and saves never move.
 */
export interface SetDef {
  id: string;
  name: string;
  /** One line on what is new in this set. */
  blurb: string;
  count: number;
}

export const SETS: SetDef[] = [
  { id: 'picnic', name: 'Picnic', blurb: 'Send the squads, fill the chambers, clear the plate.', count: 30 },
  { id: 'decker', name: 'Double Decker', blurb: 'Some crumbs hide another crumb underneath.', count: 30 },
  { id: 'locks', name: 'Lunchbox Locks', blurb: 'Padlocked tunnels open when their key crumb is carried off.', count: 30 },
  { id: 'cool', name: 'Cool Box', blurb: 'Frozen crumbs thaw once enough others are carried off.', count: 30 },
  { id: 'sprinkles', name: 'Sprinkles', blurb: 'Any squad will carry sprinkles, and they count toward its number.', count: 30 },
  { id: 'picks', name: 'Toothpicks', blurb: 'Toothpicks block the view, so some crumbs are only seen from another side.', count: 30 },
  { id: 'seats', name: 'Reserved Seats', blurb: 'Only a squad of the same colour can rest in a painted chamber.', count: 30 },
  { id: 'second', name: 'Second Helpings', blurb: 'Some squads carry two colours, one after the other.', count: 30 },
];

/** Clears needed in a set before the next one opens. */
export const OPEN_AFTER = 5;

/** First level index of each set. */
export const SET_START = SETS.map((_, k) => SETS.slice(0, k).reduce((a, s) => a + s.count, 0));

/** Which set a level index belongs to. */
export function setOf(i: number): number {
  for (let k = SETS.length - 1; k >= 0; k--) if (i >= SET_START[k]) return k;
  return 0;
}

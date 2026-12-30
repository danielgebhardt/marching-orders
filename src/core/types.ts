/** A squad of ants: one colour, and how many crumbs it still has to carry. */
export interface Squad {
  c: number;
  n: number;
  /** Second Helpings: the colour and number it moves on to once n reaches zero. */
  then?: { c: number; n: number };
  /** Shown as "?" until it reaches the front of its tunnel. */
  hidden?: boolean;
}

export interface Lock {
  t: number;
  x: number;
  y: number;
}

export interface IceCube {
  x: number;
  y: number;
  n: number;
}

/**
 * A toothpick lying along the edges between cells. It starts at the grid
 * corner (x, y) and runs n cells right ('h') or down ('v'). Ants can't see
 * across it from either side.
 */
export interface Pick {
  x: number;
  y: number;
  d: 'h' | 'v';
  n: number;
}

export interface LevelDef {
  id: string;
  name: string;
  /** Shown on the level's banner. */
  tip?: string;
  /** Rows of crumb letters, '.' for an empty spot. */
  art: string[];
  /** Crumbs lying under the top ones, same grid as art ('.' for none). */
  under?: string[];
  /** Padlocked tunnels: tunnel t opens once the key crumb at (x, y) is carried off. */
  locks?: Lock[];
  /** Ice cubes: the crumb at (x, y) is frozen until n crumbs have been carried off. */
  ice?: IceCube[];
  /** Toothpicks that block the view. They never move. */
  picks?: Pick[];
  /** Painted chambers, by colour: only a squad of that colour can rest there. Counted in slots. */
  seats?: number[];
  /** Number of resting chambers. */
  slots: number;
  /** Tunnels of squads, front (next out) first. */
  columns: Squad[][];
  /** Fewest taps that clear the level. */
  par: number;
  /** One shortest solution (see core/moves.ts): "t<col>" sends a tunnel's front squad, "r<colour>:<n>" re-sends a resting one ("r<colour>:<n>:<colour>:<n>" with a second helping to come). */
  solution: string[];
}

/** Everything that decides how a level plays, before it is solved. */
export type Playable = Omit<LevelDef, 'id' | 'name' | 'tip' | 'par' | 'solution'>;

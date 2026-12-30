# Marching Orders

**Play: https://danielgebhardt.github.io/marching-orders/**

An original ant-picnic puzzle for phones, in the same family as conveyor
colour-sort games. It's a browser game that installs to the Home Screen on
iPhone/iPad (Safari: Share, then **Add to Home Screen**) and Android (Chrome:
**Install app**), and it works offline once installed.

## How it plays

- A pixel-art picnic treat sits on a plate, made of coloured crumbs. A dirt
  trail runs round the plate.
- Below ground, squads of ants wait in tunnels. Each squad has a colour and a
  number: how many crumbs it still has to carry.
- **Tap** the front squad of a tunnel to send it out. It marches one lap round
  the plate. At every row and column it passes, it looks straight in. If the
  first crumb it sees is its colour, it picks it up.
- A squad that has carried all its crumbs goes home for good.
- A squad that finishes its lap still hungry rests in one of a few
  **chambers**. Tap it to send it out again.
- A hungry squad that comes home to full chambers causes a **traffic jam**,
  and you lose (or dig a spare chamber for a star).
- Clear the plate to win. Stars: 3 within one tap of par (the fewest taps
  possible), 2 within par + 3, else 1. Each hint or spare chamber costs a star.
- You can send several squads at once; they march in single file, 3 stations
  apart, and the leader picks first. The par and the hints assume one squad at
  a time, which is always possible.
- Later levels hide some squads (`?`) until they reach the front of their tunnel.

## Sets

Eight sets of 30. A set opens after 5 clears in the one before it, and within
a set levels open two ahead of the furthest one cleared. Each set ramps from
gentle to hard on its own.

| Levels | Set | What's new |
|---|---|---|
| 1–30 | Picnic | the basics: tunnels, chambers, jams, hidden squads |
| 31–60 | Double Decker | some crumbs have another crumb **underneath** (the dot shows its colour). Carrying off the top one uncovers it, and it blocks the view until it goes too |
| 61–90 | Lunchbox Locks | some tunnels are **padlocked**. A tunnel opens once a squad carries off the crumb with its key (gold key for the gold lock, silver for silver) |
| 91–120 | Cool Box | some crumbs are **frozen** in an ice cube. The number on the cube counts down as other crumbs are carried off; at zero it thaws and can be taken. Until then it blocks the view |
| 121–150 | Sprinkles | white **sprinkle** crumbs can be carried by a squad of any colour, and count toward its number. A squad that grabs sprinkles meant for another can leave that one short |
| 151–180 | Toothpicks | **toothpicks** stuck in the plate block the view from both sides and never move. Crumbs behind one can only be seen from another side |
| 181–210 | Reserved Seats | some chambers are **painted**, and only a squad of that colour can rest there. A squad takes its own seat before a plain chamber, and moves over from a plain one when its seat frees up |
| 211–240 | Second Helpings | some squads carry **two colours**. The badge beside an ant is its second colour and number: when the first number runs out, the squad changes colour and carries on with the second, on the same lap |

## Tech

- TypeScript + Vite, drawn with plain **Canvas 2D**: no game engine. The whole
  game is about 42 KB of JavaScript (16 KB gzipped). Menus and dialogs are
  HTML/CSS over the canvas.
- No image or audio files: ants and crumbs are canvas paths (`src/game/draw.ts`),
  sounds are synthesised with WebAudio (`src/game/audio.ts`), and the app icons
  are rasterised at build time (`scripts/lib/iconart.ts`).
- Installable web app: `scripts/lib/webapp.ts` (a Vite plugin) emits the
  manifest, icons and a service worker (network-first page, cache-first hashed
  assets) into every build.
- `src/core` is pure TypeScript with no DOM: the rules (`game.ts`), the plate
  and trail geometry (`board.ts`) and an exact A* solver (`solver.ts`).

## Commands

```bash
npm install
npm run dev          # local dev server (also on your LAN with --host)
npm test             # rules, solver, and every shipped level
npm run build        # dist/ is the deployable web app
npx tsx scripts/generate.ts --tries 300   # generate levels that aren't pinned yet
npx tsx scripts/freeze.ts '<id regex>'    # pin levels in src/levels/levels.lock.json
npx tsx scripts/measure.ts                # difficulty numbers for every level
npx tsx scripts/preview.ts                # print the pictures in a terminal
npx tsx scripts/hint-check.ts             # how fast hints are along each solution
```

Browser checks (Playwright, iPhone 13 size, real touch taps), against
`npx vite preview --port 4173`:

```bash
npx tsx e2e/play.ts 1-90 [--shots]   # each level clears in exactly par
npx tsx e2e/flows.ts                 # jam + rescue, hint, unlocking, sets, padlocks, saving
npx tsx e2e/menus.ts                 # title and album screenshots
```

Add `?level=N`, `?all` (or `#all`) to unlock everything, or `?speed=4` to the URL while testing.

## Levels

Pictures live in `scripts/lib/art.ts` (letters are crumb colours from
`src/core/palette.ts`). `scripts/generate.ts` splits each picture's colours
into squads, deals them into tunnels, solves every candidate exactly, and keeps
the one closest to that level's difficulty targets:

- a **random** player's clear rate (how forgiving it is), and
- a **greedy** player's clear rate: someone who always makes the obvious move
  (send a squad that will fill up, else re-send a resting one, else whatever
  takes most). From about level 17 on, the obvious play often fails, and
  from level 22 on it almost always does.

The first set, **Picnic**, has 30 levels on a gradual ramp. The original
10-level demo sits at levels 1, 4, 7, …, 28 unchanged, and the 20 new levels
between them have targets interpolated from their neighbours. Levels 29–30 go
a little past the old finale. New ideas arrive one at a time: two tunnels
(3), resting (5), traffic jams (10), hints (11), three tunnels with two
chambers (10+), hidden squads (22), four tunnels (26).

Sets after Picnic take their targets from one ramp (`RAMP` in
`scripts/generate.ts`) by position in the set. In Lunchbox Locks the generator
also places the keys: one padlock up to level 75, two after. The greedy player
counts freeing a padlocked tunnel as an obvious move. Cool Box places one
ice cube up to level 98, two up to 108 and three after. Sprinkle levels are
built differently: the generator plays a random game and makes each squad from
what it actually carried, so at least one order always clears the plate. Toothpicks places one to six
toothpicks, and rejects a layout unless every single one matters: taking it away
must change par or break the stored solution (`scripts/lib/toothpicks.ts`).
Reserved Seats paints one or two of the chambers and rejects any layout where the paint
makes no difference (`scripts/lib/seatcheck.ts`). Second Helpings deals squads at random and
then improves the best deal in small steps (`scripts/lib/second.ts`, `--seconds N` per level); the level
must play differently with its doubles split up, and with their colours swapped. Sets are generated in
parallel with `--out` and combined with `--merge`.

Hints solve exactly when they can; on the biggest plates they fall back to a
quick weighted search, which always gives a move that still clears the plate.

Every shipped level is **pinned**: `src/levels/levels.lock.json` holds a hash of
everything that decides how it plays, a test fails if one changes, and the
generator skips pinned ids unless given `--force`. Names and tips aren't hashed
and may change. Level ids are permanent, because saves are keyed by id.

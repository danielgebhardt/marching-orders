# Marching Orders: notes for Claude

An original ant-picnic puzzle (genre: conveyor colour-sort, like Colony Flow,
but its own name, art and rules). It's an installable web app for iPhone/iPad
and Android. Read `README.md` for the rules and commands.

- Repo: https://github.com/danielgebhardt/marching-orders (public). Started in a
  `marching-orders/` folder of blockers-gonna-block; history was carried over.
- Web app (GitHub Pages, deployed by `.github/workflows/pages.yml` on every push
  to main; install on iPhone/iPad with Share, Add to Home Screen):
  https://danielgebhardt.github.io/marching-orders/
- Every push runs `npm test` and the build. Pushes to main also deploy.
- Sister project: blockers-gonna-block (same author). It shares the principles:
  no asset files, pure rules core with an exact solver, generated levels, and an
  installable web app via the same Vite plugin.
- Stack: TypeScript, Vite, Canvas 2D (no engine), Vitest, Playwright (pinned to
  1.63.0 to match the browser preinstalled in cloud sessions). No image or audio
  files. Portrait, devicePixelRatio, safe-area insets.
- `src/core` stays pure (no DOM). `Game` is deterministic and stepped one
  station at a time. The UI passes `walkSteps` so tapped squads walk to the door;
  tests use 0.
- Solver and par assume one squad on the trail at a time. Concurrency is allowed
  in play and can only differ in rare cases; the dead-end check is a soft hint,
  not a loss, for that reason.
- After changing rules or pictures: `npx tsx scripts/generate.ts`, `npm test`,
  `npm run build`, then `npx tsx e2e/play.ts 1-90` and `e2e/flows.ts` against
  `npx vite preview --port 4173`.
- Level ids are permanent (saves are keyed by id). Don't rename them.

## State
- 10-level demo shipped. The user installed it on their iPhone (Home Screen web
  app) and played all 10 levels with no issues; they said the difficulty felt right.
- Then a 30-level first set ("Picnic") with a gradual ramp: the 10 demo levels
  are pinned at 1, 4, 7, ..., 28 and 20 new ones fill the gaps (targets in
  `scripts/generate.ts` interpolate between neighbours). All 30 are pinned in
  `src/levels/levels.lock.json`. **Never change a pinned level**; add new levels
  or sets after the existing ones so numbering and saves stay put.
- Then two more sets (Double Decker 31-60: crumbs with a crumb underneath,
  `LevelDef.under`; Lunchbox Locks 61-90: padlocked tunnels with key crumbs,
  `LevelDef.locks`). Sets live in `src/core/sets.ts`; a set opens after 5 clears
  in the previous one. Plate cells encode layers as top + 10 x (under + 1)
  (`topOf`, `peel` in `board.ts`). Level hashes include `under`/`locks` only when
  present. Append future sets after Lunchbox Locks.
- Pictures whose colours are one dominant block come out too easy whatever the
  squad split; interleave colours (stripes, checks, buried centres) to make a
  picture harder. `scripts/measure.ts` prints the ramp, `scripts/artshot.ts`
  renders a contact sheet of every picture.

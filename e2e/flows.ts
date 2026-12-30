/**
 * Checks the flows around play in a real browser at phone size:
 * a traffic jam and the spare-chamber rescue, a hint, and unlocking.
 *
 *   npx tsx e2e/flows.ts [--url http://localhost:4173/]
 */
import { chromium, devices } from 'playwright';
import { Game } from '../src/core/game';
import { chamberOf } from '../src/core/moves';
import { SETS } from '../src/core/sets';
import levels from '../src/levels/levels.json';
import type { LevelDef } from '../src/core/types';

const url = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : 'http://localhost:4173/';
const LEVELS = levels as LevelDef[];
let fails = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) fails++;
};

/** Tunnel taps (one squad at a time) that end in a jam. */
function jamSequence(lv: LevelDef): number[] | null {
  const seen = new Set<string>();
  const dfs = (seq: number[]): number[] | null => {
    const g = new Game(lv);
    for (const i of seq) {
      g.sendTunnel(i);
      g.settle();
    }
    if (g.status === 'jam') return seq;
    const k = seq.join(',');
    if (seen.has(k) || seq.length > 8) return null;
    seen.add(k);
    for (let i = 0; i < lv.columns.length; i++) if (g.tunnels[i].length) {
      const r = dfs([...seq, i]);
      if (r) return r;
    }
    return null;
  };
  return dfs([]);
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
const T = () => page.evaluate(() => (window as any).__mo.view.targets());
const idle = async () => {
  for (let i = 0; i < 400; i++) {
    const t = await T();
    if (!t.busy || t.status !== 'play') return t;
    await page.waitForTimeout(50);
  }
  throw new Error('never settled');
};

// 1. jam + rescue
{
  const n = LEVELS.findIndex((l) => l.id === 'melon') + 1;
  const seq = jamSequence(LEVELS[n - 1])!;
  check(!!seq, `found a jamming order for level ${n}: ${seq}`);
  await page.goto(`${url}?level=${n}&speed=8`);
  await page.waitForFunction(() => (window as any).__mo?.view);
  for (const i of seq) {
    const t = await idle();
    await page.touchscreen.tap(t.tunnels[i].x, t.tunnels[i].y);
    await page.waitForTimeout(80);
  }
  await idle();
  await page.getByText('Traffic jam!').waitFor({ timeout: 4000 });
  check(true, 'traffic jam dialog shows');
  await page.getByText('Dig a spare chamber').click();
  const t = await T();
  check(t.status === 'play' && t.slots.length === LEVELS[n - 1].slots + 1, 'digging adds a chamber and play goes on');
}

// 2. hint
{
  await page.goto(`${url}?level=${LEVELS.findIndex((l) => l.id === 'burger') + 1}`);
  await page.waitForFunction(() => (window as any).__mo?.view);
  await page.getByLabel('Hint').click();
  await page.waitForFunction(() => (window as any).__mo.view.hint, null, { timeout: 8000 });
  const hint = await page.evaluate(() => (window as any).__mo.view.hint);
  check(hint.kind === 't', `hint points at a tunnel: ${JSON.stringify(hint)}`);
  await page.getByText('Hints cost a star').waitFor({ timeout: 2000 });
  check(true, 'hint explains its cost');
}

// 3. unlocking and saving (fresh storage)
{
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
  await page.getByText('Picnic album').click();
  const lockedSets = await page.locator('.setcard.locked').count();
  check(lockedSets === SETS.length - 1, `only the first set is open at first (${lockedSets} sets locked)`);
  await page.locator('.setcard').first().click();
  const locked = await page.locator('.card.locked').count();
  check(locked === 28, `levels 1-2 open at first (${locked} locked)`);
  await page.locator('.card').first().click();
  for (const mv of LEVELS[0].solution) {
    const t = await idle();
    const p = t.tunnels[Number(mv.slice(1))];
    await page.touchscreen.tap(p.x, p.y);
  }
  await page.getByText('Picnic raided!').waitFor({ timeout: 20000 });
  const stars = await page.locator('.dlg .stars i').count();
  check(stars === 3, `three stars at par (${stars})`);
  await page.getByText('Levels', { exact: true }).click();
  const locked2 = await page.locator('.card.locked').count();
  check(locked2 === 27, `clearing level 1 opens level 3 (${locked2} locked)`);
  await page.reload();
  await page.getByText('Picnic album').click();
  await page.locator('.setcard').first().click();
  check((await page.locator('.card.locked').count()) === 27, 'progress survives a reload');
}

// 4. a fifth clear in Picnic opens Double Decker
{
  await page.evaluate((ids) => {
    const s = JSON.parse(localStorage.getItem('marching-orders-save')!);
    for (const id of ids) s.stars[id] = 2;
    localStorage.setItem('marching-orders-save', JSON.stringify(s));
  }, LEVELS.slice(1, 4).map((l) => l.id));
  await page.goto(`${url}?level=5`);
  await page.waitForFunction(() => (window as any).__mo?.view);
  for (const mv of LEVELS[4].solution) {
    const t = await idle();
    if (mv[0] === 't') await page.touchscreen.tap(t.tunnels[Number(mv.slice(1))].x, t.tunnels[Number(mv.slice(1))].y);
    else {
      const sl = t.slots[chamberOf(mv, t.slots.map((x: any) => x.squad))];
      await page.touchscreen.tap(sl.x, sl.y);
    }
  }
  await page.getByText('New set open').waitFor({ timeout: 20000 });
  check(true, 'the win dialog announces Double Decker');
  await page.getByText('Play Double Decker').click();
  await page.waitForFunction(() => (window as any).__mo?.view);
  const title = await page.locator('.bar .title b').textContent();
  check(title?.startsWith('31.') ?? false, `and starts level 31 (${title})`);
}

// 5. a padlocked tunnel refuses taps until its key is carried off
{
  const n = LEVELS.findIndex((l) => l.locks?.length) + 1;
  const lv = LEVELS[n - 1];
  await page.goto(`${url}?level=${n}&all`);
  await page.waitForFunction(() => (window as any).__mo?.view);
  const t = await idle();
  const lockedT = lv.locks![0].t;
  check(t.tunnels[lockedT].locked === true, `level ${n} starts with tunnel ${lockedT} padlocked`);
  await page.touchscreen.tap(t.tunnels[lockedT].x, t.tunnels[lockedT].y);
  await page.waitForTimeout(300);
  const t2 = await idle();
  check(t2.taps === 0 && t2.tunnels[lockedT].locked, 'tapping it does nothing');
  let opened = false;
  for (const mv of lv.solution) {
    const s = await idle();
    if (mv[0] === 't') await page.touchscreen.tap(s.tunnels[Number(mv.slice(1))].x, s.tunnels[Number(mv.slice(1))].y);
    else {
      const sl = s.slots[chamberOf(mv, s.slots.map((x: any) => x.squad))];
      await page.touchscreen.tap(sl.x, sl.y);
    }
    const after = await idle();
    if (!after.tunnels[lockedT].locked) {
      opened = true;
      break;
    }
  }
  check(opened, 'carrying off the key opens it');
}

// 6. sprinkles eaten by the wrong squad: the game says so (Candy Floss, 125)
{
  const n = LEVELS.findIndex((l) => l.id === 'candyfloss') + 1;
  await page.goto(`${url}?level=${n}&all`);
  await page.waitForFunction(() => (window as any).__mo?.view);
  for (const i of [0, 1]) {
    const s = await idle();
    await page.touchscreen.tap(s.tunnels[i].x, s.tunnels[i].y);
  }
  await idle();
  await page.waitForTimeout(1200);
  check(await page.getByText('Out of sprinkles').isVisible(), `stranding a squad on level ${n} shows "Out of sprinkles"`);
  await page.getByText('Try again').click();
  await page.waitForTimeout(300);
  const t = await idle();
  check(t.taps === 0, 'Try again restarts the level');
}

// 7. a squad with a second helping changes colour on its lap
{
  const front = (l: LevelDef) => (l.solution[0]?.[0] === 't' ? l.columns[Number(l.solution[0].slice(1))][0] : undefined);
  const switches = (l: LevelDef) => {
    const g = new Game(l);
    g.sendTunnel(Number(l.solution[0].slice(1)));
    return g.settle().some((e) => e.t === 'switch');
  };
  const n = LEVELS.findIndex((l) => front(l)?.then && switches(l)) + 1;
  const lv = LEVELS[n - 1];
  const s = front(lv)!;
  await page.goto(`${url}?level=${n}&all`);
  await page.waitForFunction(() => (window as any).__mo?.view);
  const t = await idle();
  const p = t.tunnels[Number(lv.solution[0].slice(1))];
  await page.touchscreen.tap(p.x, p.y);
  const seen = new Set<number>();
  for (let i = 0; i < 400 && (await T()).busy; i++) {
    const c = await page.evaluate(() => (window as any).__mo.view.game.trail[0]?.c);
    if (c !== undefined) seen.add(c);
    await page.waitForTimeout(30);
  }
  check([...seen].join() === `${s.c},${s.then!.c}`, `level ${n}: a double squad marches in its first colour, then its second (${[...seen]})`);
}

check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close();
process.exit(fails ? 1 : 0);

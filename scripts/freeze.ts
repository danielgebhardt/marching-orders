/**
 * Pins shipped levels: npx tsx scripts/freeze.ts '<id regex>'
 * A pinned level is never regenerated, and tests fail if it changes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { levelHash } from '../src/core/levelhash';
import type { LevelDef } from '../src/core/types';

const re = new RegExp(process.argv[2] ?? '.*');
const levels: LevelDef[] = JSON.parse(readFileSync(new URL('../src/levels/levels.json', import.meta.url), 'utf8'));
const lockFile = new URL('../src/levels/levels.lock.json', import.meta.url);
let lock: Record<string, string> = {};
try {
  lock = JSON.parse(readFileSync(lockFile, 'utf8'));
} catch {
  /* none yet */
}
for (const lv of levels) if (re.test(lv.id)) lock[lv.id] = levelHash(lv);
writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');
console.log(`${Object.keys(lock).length} levels pinned`);

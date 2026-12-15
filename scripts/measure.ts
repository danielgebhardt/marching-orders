// Difficulty numbers for the shipped levels (dev aid): npx tsx scripts/measure.ts
import { greedyClearRate, randomClearRate } from '../src/core/solver';
import type { LevelDef } from '../src/core/types';
import data from '../src/levels/levels.json';
for (const [i, lv] of (data as LevelDef[]).entries()) {
  const sq = lv.columns.reduce((a, c) => a + c.length, 0);
  const hid = lv.columns.flat().filter((s) => s.hidden).length;
  console.log(
    `${String(i + 1).padStart(2)} ${lv.id.padEnd(11)} ${lv.art[0].length}x${lv.art.length} tunnels ${lv.columns.length} slots ${lv.slots} squads ${String(sq).padStart(2)} par ${String(lv.par).padStart(2)} extra ${lv.par - sq} hidden ${hid}  random ${randomClearRate(lv, 400, 99).toFixed(2)}  greedy ${greedyClearRate(lv, 100, 99).toFixed(2)}`,
  );
}

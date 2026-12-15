// Contact sheet of every picture (dev aid): npx tsx scripts/artshot.ts out.png
import { chromium } from 'playwright';
import { CRUMBS } from '../src/core/palette';
import { PICTURES } from './lib/art';
const out = process.argv[2] ?? 'e2e/shots/art.png';
const from = Number(process.argv[3] ?? 1) - 1;
const to = Number(process.argv[4] ?? PICTURES.length);
const cell = 14;
let html = '<body style="margin:0;background:#5FA347;display:flex;flex-wrap:wrap;gap:10px;padding:10px;font:12px sans-serif;width:1180px">';
PICTURES.forEach((p, i) => {
  if (i < from || i >= to) return;
  html += `<div><div>${i + 1}. ${p.name}</div><div style="display:grid;grid-template-columns:repeat(${p.art[0].length},${cell}px);background:#E8F1FA;padding:3px;border-radius:6px">`;
  p.art.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = CRUMBS.find((k) => k.key === ch);
      const u = CRUMBS.find((k) => k.key === p.under?.[y]?.[x]);
      const dot = u ? `<div style="width:5px;height:5px;margin:2.5px;border-radius:50%;background:${u.base};box-shadow:0 0 0 1px #fff"></div>` : '';
      html += `<div style="width:${cell - 1}px;height:${cell - 1}px;margin:.5px;border-radius:2px;background:${c ? c.base : 'transparent'}">${dot}</div>`;
    }),
  );
  html += '</div></div>';
});
const run = async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1200, height: 800 } });
  await pg.setContent(html);
  await pg.screenshot({ path: out, fullPage: true });
  await b.close();
};
void run();

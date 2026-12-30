/** Everything is drawn with canvas paths: no image files. */
import { CRUMBS, type Crumb } from '../core/palette';
import type { Pick as Toothpick } from '../core/types';

export type Ctx = CanvasRenderingContext2D;

export const INK = '#2E1E15';
const HIDDEN: Crumb = { key: '?', name: 'mystery', base: '#9C9184', dark: '#5F574E', light: '#C9C0B4' };

export const crumb = (c: number, hidden = false): Crumb => (hidden ? HIDDEN : CRUMBS[c]);

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
let symbols = false;
/** Draw a shape on every crumb and ant, so colours don't rely on hue alone. */
export const setSymbols = (on: boolean) => (symbols = on);

/** One shape per crumb colour, centred on (x, y), about 2r across. */
export function glyph(ctx: Ctx, c: Crumb, x: number, y: number, r: number, fill: string) {
  const i = CRUMBS.indexOf(c);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  ctx.lineWidth = Math.max(1.5, r * 0.45);
  ctx.lineCap = 'round';
  ctx.beginPath();
  const poly = (n: number, rot: number, rr = r) => {
    for (let k = 0; k < n; k++) {
      const a = rot + (k / n) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
  };
  switch (i) {
    case 0: ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2); ctx.fill(); break; // red: dot
    case 1: poly(3, -Math.PI / 2, r * 1.05); ctx.fill(); break; // orange: triangle
    case 2: // yellow: star
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
        const rr = k % 2 ? r * 0.45 : r * 1.1;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case 3: poly(4, 0, r * 1.05); ctx.fill(); break; // green: diamond
    case 4: ctx.rect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6); ctx.fill(); break; // blue: square
    case 5: ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke(); break; // purple: plus
    case 6: ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2); ctx.stroke(); break; // pink: ring
    case 7: ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke(); break; // cream: bar
    case 8: ctx.moveTo(-r * 0.8, -r * 0.8); ctx.lineTo(r * 0.8, r * 0.8); ctx.moveTo(r * 0.8, -r * 0.8); ctx.lineTo(-r * 0.8, r * 0.8); ctx.stroke(); break; // brown: cross
    case 9: poly(6, 0, r); ctx.fill(); break; // charcoal: hexagon
    case 10: // sprinkles: asterisk
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(-Math.cos(a) * r, -Math.sin(a) * r);
      }
      ctx.stroke();
      break;
  }
  ctx.restore();
}

export const textOn = (c: Crumb) => (lum(c.base) > 0.62 ? INK : '#FFFFFF');

export function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A crumb: a little sugar cube with a highlight and a darker base. With `under`, a filling shows the crumb beneath. */
export function drawCrumb(ctx: Ctx, x: number, y: number, s: number, c: Crumb, scale = 1, under?: Crumb) {
  const pad = s * 0.06;
  const w = (s - pad * 2) * scale;
  const cx = x + s / 2;
  const cy = y + s / 2;
  const x0 = cx - w / 2;
  const y0 = cy - w / 2;
  const r = w * 0.22;
  ctx.fillStyle = c.dark;
  rrect(ctx, x0, y0 + w * 0.06, w, w * 0.96, r);
  ctx.fill();
  ctx.fillStyle = c.base;
  rrect(ctx, x0, y0, w, w * 0.88, r);
  ctx.fill();
  ctx.fillStyle = c.light;
  ctx.globalAlpha *= 0.85;
  rrect(ctx, x0 + w * 0.16, y0 + w * 0.12, w * 0.34, w * 0.16, w * 0.08);
  ctx.fill();
  ctx.globalAlpha /= 0.85;
  if (c.key === 'S') sprinkleBits(ctx, x0, y0, w);
  if (under) {
    const fy = y0 + w * 0.48;
    const r = w * 0.27;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(cx, fy, r + Math.max(1.2, w * 0.05), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = under.base;
    ctx.beginPath();
    ctx.arc(cx, fy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = under.dark;
    ctx.lineWidth = Math.max(1, w * 0.05);
    ctx.stroke();
    if (symbols && w >= 14) glyph(ctx, under, cx, fy, r * 0.55, under.dark);
    else {
      ctx.fillStyle = under.light;
      ctx.beginPath();
      ctx.arc(cx - r * 0.35, fy - r * 0.35, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
    if (symbols && w >= 14) glyph(ctx, c, x0 + w * 0.2, y0 + w * 0.18, w * 0.1, c.dark);
  } else if (symbols && w >= 9) glyph(ctx, c, cx, y0 + w * 0.48, w * 0.2, c.dark);
}

const SPRINKLE_COLOURS = ['#E5383B', '#3A86FF', '#4CBF56', '#FFB000', '#9B5DE5', '#FF6FB5'];
const SPRINKLE_BITS: [number, number, number][] = [
  [0.26, 0.3, 0.6], [0.62, 0.24, -0.5], [0.44, 0.5, 1.4], [0.74, 0.56, 0.3], [0.24, 0.66, -0.9], [0.56, 0.74, 0.9],
];

/** Little sugar strands in every colour, on a sprinkle crumb. */
function sprinkleBits(ctx: Ctx, x0: number, y0: number, w: number) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.3, w * 0.085);
  SPRINKLE_BITS.forEach(([fx, fy, a], k) => {
    const cx = x0 + fx * w;
    const cy = y0 + fy * w * 0.88;
    const d = w * 0.09;
    ctx.strokeStyle = SPRINKLE_COLOURS[k % SPRINKLE_COLOURS.length];
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * d, cy - Math.sin(a) * d);
    ctx.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    ctx.stroke();
  });
  ctx.restore();
}

/** An ice cube over a crumb at (x, y), s across, with how many crumbs must go before it thaws. */
export function drawIce(ctx: Ctx, x: number, y: number, s: number, count: number, wobble = 0) {
  const pad = s * 0.01;
  const w = s - pad * 2;
  ctx.save();
  ctx.translate(x + s / 2 + wobble, y + s / 2);
  ctx.fillStyle = 'rgba(205,238,255,0.36)';
  rrect(ctx, -w / 2, -w / 2, w, w, w * 0.2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,175,220,0.95)';
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.stroke();
  // frosty highlights
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.2, s * 0.06);
  ctx.beginPath();
  ctx.moveTo(-w * 0.32, -w * 0.12);
  ctx.lineTo(-w * 0.32, -w * 0.32);
  ctx.lineTo(-w * 0.12, -w * 0.32);
  ctx.stroke();
  // the countdown
  const r = Math.max(7, s * 0.27);
  const bx = w * 0.3;
  const by = w * 0.3;
  ctx.fillStyle = '#2F6E9E';
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.2, r * 0.18);
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${Math.round(r * (count > 9 ? 1.05 : 1.3))}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(count), bx, by + r * 0.06);
  ctx.restore();
}

const FRILLS = ['#E5383B', '#3A86FF', '#4CBF56', '#FF6FB5', '#9B5DE5'];

/**
 * A toothpick along the cell edges, from its corner at pixel (x, y), with
 * cells s across. One end is a point, the other wears a paper frill
 * (coloured by k) so it stands out on brown and cream pictures.
 */
export function drawPick(ctx: Ctx, x: number, y: number, s: number, p: Toothpick, k = 0) {
  const len = p.n * s;
  const t = Math.max(3, s * 0.17);
  const a = -s * 0.02;
  const b = len + s * 0.02;
  ctx.save();
  ctx.translate(x, y);
  if (p.d === 'v') ctx.rotate(Math.PI / 2);
  const stick = (r: number) => {
    ctx.beginPath();
    ctx.moveTo(a, -r);
    ctx.lineTo(b - t * 1.6, -r);
    ctx.lineTo(b + (r - t / 2), 0);
    ctx.lineTo(b - t * 1.6, r);
    ctx.lineTo(a, r);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  stick(t / 2 + Math.max(1.6, s * 0.07));
  ctx.fillStyle = INK;
  ctx.fill();
  stick(t / 2);
  ctx.fillStyle = '#F0C987';
  ctx.fill();
  ctx.fillStyle = '#FFE9BF';
  ctx.fillRect(a, p.d === 'v' ? 0 : -t / 2, len - t * 1.2, t * 0.4);
  // the frill
  const fw = Math.max(5, s * 0.34);
  const fh = Math.max(4.5, s * 0.25);
  const col = FRILLS[k % FRILLS.length];
  const fan = (g: number) => {
    ctx.beginPath();
    ctx.moveTo(a + fw + g, 0);
    ctx.lineTo(a - g, -fh - g);
    ctx.lineTo(a + fw * 0.22, -fh * 0.5);
    ctx.lineTo(a - fw * 0.15 - g, 0);
    ctx.lineTo(a + fw * 0.22, fh * 0.5);
    ctx.lineTo(a - g, fh + g);
    ctx.closePath();
  };
  fan(Math.max(1.4, s * 0.05));
  ctx.fillStyle = INK;
  ctx.fill();
  fan(0);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.restore();
}

/** Padlocks and their keys come in two metals, so two locks never get mixed up. */
export const METALS = [
  { name: 'gold', base: '#F4C430', dark: '#9C7410', light: '#FFF1A8' },
  { name: 'silver', base: '#C9D3DE', dark: '#66717E', light: '#FFFFFF' },
];

/** A key lying on a crumb, about `s` long, centred on (x, y). */
export function drawKey(ctx: Ctx, x: number, y: number, s: number, metal: number, tilt = -0.6) {
  const m = METALS[metal % METALS.length];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => {
    ctx.beginPath();
    ctx.arc(-s * 0.26, 0, s * 0.2, 0, Math.PI * 2);
    ctx.moveTo(-s * 0.08, 0);
    ctx.lineTo(s * 0.44, 0);
    ctx.moveTo(s * 0.3, 0);
    ctx.lineTo(s * 0.3, s * 0.15);
    ctx.moveTo(s * 0.42, 0);
    ctx.lineTo(s * 0.42, s * 0.12);
  };
  path();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = s * 0.34;
  ctx.stroke();
  path();
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.2;
  ctx.stroke();
  path();
  ctx.strokeStyle = m.base;
  ctx.lineWidth = s * 0.11;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(-s * 0.26, 0, s * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A padlock about `s` tall, centred on (x, y); `open` 0..1 lifts the shackle. */
export function drawPadlock(ctx: Ctx, x: number, y: number, s: number, metal: number, open = 0) {
  const m = METALS[metal % METALS.length];
  const bw = s * 0.78;
  const bh = s * 0.58;
  const by = y - s * 0.5 + s * 0.42;
  ctx.save();
  ctx.lineCap = 'round';
  // shackle
  const lift = open * s * 0.28;
  const shackle = () => {
    ctx.beginPath();
    ctx.moveTo(x - bw * 0.3, by + s * 0.04);
    ctx.lineTo(x - bw * 0.3, by - s * 0.14 - lift);
    ctx.arc(x, by - s * 0.14 - lift, bw * 0.3, Math.PI, 0);
    ctx.lineTo(x + bw * 0.3, by + (open > 0 ? -s * 0.1 - lift : s * 0.04));
  };
  shackle();
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.17;
  ctx.stroke();
  shackle();
  ctx.strokeStyle = m.dark;
  ctx.lineWidth = s * 0.09;
  ctx.stroke();
  // body
  ctx.fillStyle = INK;
  rrect(ctx, x - bw / 2 - s * 0.04, by - s * 0.04, bw + s * 0.08, bh + s * 0.08, s * 0.14);
  ctx.fill();
  ctx.fillStyle = m.base;
  rrect(ctx, x - bw / 2, by, bw, bh, s * 0.11);
  ctx.fill();
  ctx.fillStyle = m.light;
  ctx.globalAlpha *= 0.7;
  rrect(ctx, x - bw * 0.36, by + bh * 0.12, bw * 0.3, bh * 0.16, bh * 0.08);
  ctx.fill();
  ctx.globalAlpha /= 0.7;
  // keyhole
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(x, by + bh * 0.42, s * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - s * 0.03, by + bh * 0.42, s * 0.06, bh * 0.32);
  ctx.restore();
}

/** A chamber painted for one colour: a painted rim, and a cushion that dims while a squad sits on it. */
export function drawSeat(ctx: Ctx, x: number, y: number, r: number, c: Crumb, free: boolean) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.82, 0, 0, Math.PI * 2);
  // a thin line outside the paint, so every colour shows against the soil
  ctx.strokeStyle = lum(c.base) < 0.45 ? '#FFF0D2' : INK;
  ctx.lineWidth = Math.max(6, r * 0.32);
  ctx.stroke();
  ctx.strokeStyle = c.base;
  ctx.lineWidth = Math.max(4, r * 0.22);
  ctx.stroke();
  // the cushion
  const w = r * 1.16;
  const h = r * 0.86;
  if (!free) ctx.globalAlpha *= 0.45;
  ctx.fillStyle = c.dark;
  rrect(ctx, x - w / 2, y - h / 2 + r * 0.1, w, h, r * 0.3);
  ctx.fill();
  ctx.fillStyle = c.base;
  rrect(ctx, x - w / 2, y - h / 2, w, h, r * 0.3);
  ctx.fill();
  if (free) {
    ctx.strokeStyle = c.dark;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    if (symbols) glyph(ctx, c, x, y, r * 0.24, c.dark);
    else {
      // a button and four creases
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(x + sx * r * 0.14, y + sy * r * 0.1);
        ctx.lineTo(x + sx * r * 0.32, y + sy * r * 0.23);
      }
      ctx.stroke();
      ctx.fillStyle = c.dark;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * An ant seen from above, pointing along `angle`, `len` pixels long.
 * `phase` drives the legs (tripod gait). The number is drawn upright.
 */
export function drawAnt(
  ctx: Ctx,
  x: number,
  y: number,
  angle: number,
  len: number,
  c: Crumb,
  phase: number,
  label?: string,
  opts: { glow?: string; squash?: number } = {},
) {
  const L = len;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (opts.squash) ctx.scale(1 + opts.squash, 1 - opts.squash);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // shadow
  ctx.fillStyle = 'rgba(30,20,10,0.22)';
  ctx.beginPath();
  ctx.ellipse(-0.04 * L, 0.07 * L, 0.5 * L, 0.2 * L, 0, 0, Math.PI * 2);
  ctx.fill();
  // legs
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.4, 0.05 * L);
  const swing = Math.sin(phase) * 0.35;
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const sgn = (i % 2 === 0 ? 1 : -1) * side;
      const a = (i - 1) * 0.75 + swing * sgn;
      const bx = 0.02 * L + (i - 1) * 0.05 * L;
      const kx = bx + Math.sin(a) * 0.2 * L;
      const ky = side * (0.18 * L);
      const fx = kx + Math.sin(a) * 0.1 * L + (i - 1) * 0.06 * L;
      const fy = side * 0.3 * L;
      ctx.beginPath();
      ctx.moveTo(bx, side * 0.04 * L);
      ctx.lineTo(kx, ky);
      ctx.lineTo(fx, fy);
      ctx.stroke();
    }
  }
  // antennae
  ctx.lineWidth = Math.max(1.2, 0.04 * L);
  const wig = Math.sin(phase * 0.7) * 0.05 * L;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0.32 * L, side * 0.05 * L);
    ctx.quadraticCurveTo(0.45 * L, side * 0.12 * L + wig, 0.5 * L, side * 0.2 * L);
    ctx.stroke();
  }
  const blob = (bx: number, rx: number, ry: number, fill: string) => {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(bx, 0, rx + Math.max(1.2, 0.035 * L), ry + Math.max(1.2, 0.035 * L), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(bx, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  if (opts.glow) {
    ctx.fillStyle = opts.glow;
    ctx.beginPath();
    ctx.ellipse(-0.05 * L, 0, 0.62 * L, 0.42 * L, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  blob(-0.24 * L, 0.25 * L, 0.21 * L, c.base); // abdomen
  blob(0.05 * L, 0.11 * L, 0.085 * L, c.dark); // thorax
  blob(0.25 * L, 0.11 * L, 0.115 * L, c.base); // head
  // shine
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(-0.3 * L, -0.1 * L, 0.09 * L, 0.045 * L, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // eyes
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0.29 * L, side * 0.055 * L, 0.04 * L, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0.305 * L, side * 0.055 * L, 0.022 * L, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  if (label) {
    const ax = x + Math.cos(angle) * -0.24 * L;
    const ay = y + Math.sin(angle) * -0.24 * L;
    const fs = Math.max(11, Math.round(0.27 * L));
    ctx.font = `800 ${fs}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2.5, fs * 0.22);
    ctx.strokeStyle = textOn(c) === INK ? 'rgba(255,255,255,0.7)' : 'rgba(46,30,21,0.75)';
    ctx.strokeText(label, ax, ay + 0.5);
    ctx.fillStyle = textOn(c);
    ctx.fillText(label, ax, ay + 0.5);
  }
  if (symbols && CRUMBS.includes(c)) {
    // a badge on the head, which stays clear of the number
    const hx = x + Math.cos(angle) * 0.25 * L;
    const hy = y + Math.sin(angle) * 0.25 * L;
    const r = Math.max(6, 0.15 * L);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    glyph(ctx, c, hx, hy, r * 0.55, c.dark);
  }
}

/**
 * A squad's second helping: a plate in its next colour, with how many crumbs
 * of it to come, tucked in beside an ant drawn at (x, y), `len` long.
 */
export function drawHelping(ctx: Ctx, x: number, y: number, len: number, c: Crumb, n: number) {
  const r = Math.max(8.5, len * 0.22);
  const label = String(n);
  const fs = Math.round(r * (label.length > 1 ? 1.1 : 1.3));
  // with symbols on, the plate is wider: its shape, then the number
  const wide = symbols ? r * 1.25 : 0;
  // never off the left edge of the screen
  const cx = Math.max(x - len * 0.46 - wide * 0.2, r + wide / 2 + 4);
  const cy = y + len * 0.36;
  const plate = (k: number, fill: string) => {
    ctx.fillStyle = fill;
    rrect(ctx, cx - r - wide / 2 - k, cy - r - k, 2 * r + wide + 2 * k, 2 * (r + k), r + k);
    ctx.fill();
  };
  ctx.save();
  plate(3, INK);
  plate(1.8, '#FFFFFF');
  plate(0, c.base);
  if (symbols) glyph(ctx, c, cx - wide * 0.55, cy, r * 0.42, c.dark);
  ctx.font = `800 ${fs}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textOn(c);
  if (textOn(c) !== INK) {
    ctx.lineWidth = Math.max(2, fs * 0.18);
    ctx.strokeStyle = 'rgba(46,30,21,0.75)';
    ctx.strokeText(label, cx + wide * 0.5, cy + 0.5);
  }
  ctx.fillText(label, cx + wide * 0.5, cy + 0.5);
  ctx.restore();
}

/** Seeded random numbers for scenery that must not flicker between frames. */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** A tiny daisy for the lawn. */
export function daisy(ctx: Ctx, x: number, y: number, r: number) {
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, r * 0.45, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#FFD23F';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
}

/** Draw a level's picture into a small canvas (album cards, dialogs). */
export function thumbnail(canvas: HTMLCanvasElement, art: string[], px = 132, under?: string[], picks: Toothpick[] = []) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = px * dpr;
  canvas.height = px * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const h = art.length;
  const w = Math.max(...art.map((r) => r.length));
  const s = (px * 0.86) / Math.max(w, h);
  const ox = (px - s * w) / 2;
  const oy = (px - s * h) / 2;
  art.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const i = CRUMBS.findIndex((c) => c.key === ch);
      const u = CRUMBS.find((c) => c.key === under?.[y]?.[x]);
      if (i >= 0) drawCrumb(ctx, ox + x * s, oy + y * s, s, CRUMBS[i], 1, u);
    }),
  );
  picks.forEach((p, k) => drawPick(ctx, ox + p.x * s, oy + p.y * s, s, p, k));
}

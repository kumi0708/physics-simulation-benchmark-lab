// 背景画：Canvas2D で一度だけ描き、テクスチャとして使う。画像ファイルは使わない。
import { rng } from '../physics/geometry.js';

export const rgba = (r, g, b, a = 1) => `rgba(${r},${g},${b},${a})`;

export function sky(c, v, stops, y0 = v.y1, y1 = v.y0) {
  const g = c.createLinearGradient(0, v.Y(y0), 0, v.Y(y1)); stops.forEach(([t, col]) => g.addColorStop(t, col)); c.fillStyle = g; c.fillRect(0, 0, v.w, v.h);
}
export function glow(c, v, x, y, r, col, core = 0) {
  const g = c.createRadialGradient(v.X(x), v.Y(y), core * v.s, v.X(x), v.Y(y), r * v.s); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.fillStyle = g; c.fillRect(0, 0, v.w, v.h);
}
/** 小さなぼかし円を積み重ねた雲。上側を明るく、下側を暗くして立体感を出す */
export function clouds(c, v, { seed = 1, n = 9, y0, y1, light, dark, size = 2.4, alpha = 0.16 }) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const cx = v.x0 + R() * (v.x1 - v.x0), cy = y0 + R() * (y1 - y0), s = size * (0.5 + R());
    for (const [col, dy, a] of [[dark, -0.18, alpha * 0.8], [light, 0.12, alpha]]) for (let k = 0; k < 34; k++) {
      const t = R() * 2 - 1, r = s * (0.16 + 0.34 * (1 - t * t) * (0.5 + R() * 0.7)), x = cx + t * s * 1.9, y = cy + dy * s + (R() - 0.25) * s * 0.42 * (1 - t * t);
      const g = c.createRadialGradient(v.X(x), v.Y(y), 0, v.X(x), v.Y(y), r * v.s); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.6, `rgba(${col},${a * 0.55})`); g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(v.X(x), v.Y(y), r * v.s, 0, 7); c.fill();
    }
  }
}
export function ridge(c, v, { seed = 1, y, amp, col, col2, rough = 0.55, freq = 0.09, floor = -5 }) {
  const R = rng(seed), ph = Array.from({ length: 7 }, () => R() * 9);
  const f = (x) => { let s = 0, a = 1, q = freq; for (let i = 0; i < 7; i++) { s += (1 - Math.abs(Math.sin(x * q + ph[i]))) * a; a *= rough; q *= 2.1; } return y + (s / 1.6 - 0.5) * amp; };
  c.beginPath(); c.moveTo(0, v.Y(floor)); for (let px = 0; px <= v.w; px += 2) c.lineTo(px, v.Y(f(v.x0 + px / v.s))); c.lineTo(v.w, v.Y(floor)); c.closePath();
  const g = c.createLinearGradient(0, v.Y(y + amp), 0, v.Y(y - amp * 0.6)); g.addColorStop(0, col); g.addColorStop(1, col2 ?? col); c.fillStyle = g; c.fill(); return f;
}
export function city(c, v, { seed = 1, base = 0, hMin, hMax, col, col2, win, winRate = 0.3, wMin = 1.2, wMax = 3 }) {
  const R = rng(seed); let x = v.x0 - 1;
  while (x < v.x1 + 1) {
    const w = wMin + R() * (wMax - wMin), h = hMin + R() ** 1.6 * (hMax - hMin), X = v.X(x), W = w * v.s, Y = v.Y(base + h);
    const g = c.createLinearGradient(0, Y, 0, v.Y(base)); g.addColorStop(0, col); g.addColorStop(1, col2); c.fillStyle = g; c.fillRect(X, Y, W + 1, v.Y(base) - Y + 2);
    const roof = R(); if (roof > 0.7) c.fillRect(X + W * 0.4, Y - 0.8 * v.s, 0.05 * v.s, 0.8 * v.s); else if (roof > 0.4) c.fillRect(X + W * 0.2, Y - 0.25 * v.s, W * 0.35, 0.26 * v.s);
    const sx = 0.26, sy = 0.36; for (let yy = base + 0.3; yy < base + h - 0.3; yy += sy) for (let xx = 0.16; xx < w - 0.25; xx += sx) { const r = R(); c.fillStyle = r < winRate ? win[(R() * win.length) | 0] : 'rgba(0,0,0,.13)'; c.fillRect(v.X(x + xx), v.Y(yy + 0.2), 0.14 * v.s, 0.2 * v.s); }
    x += w + (R() < 0.2 ? R() * 0.8 : 0);
  }
}
export function trees(c, v, { seed = 1, base, n = 60, hMin = 0.8, hMax = 2, col, pine = true }) {
  const R = rng(seed); for (let i = 0; i < n; i++) {
    const x = v.x0 + R() * (v.x1 - v.x0), h = hMin + R() * (hMax - hMin), y = typeof base === 'function' ? base(x) - 0.15 : base; c.fillStyle = col[(R() * col.length) | 0];
    if (pine) for (let k = 0; k < 5; k++) { const t = k / 5, w = h * 0.27 * (1 - t * 0.8); c.beginPath(); c.moveTo(v.X(x - w), v.Y(y + h * (0.1 + t * 0.75))); c.lineTo(v.X(x), v.Y(y + h * (0.42 + t * 0.62))); c.lineTo(v.X(x + w), v.Y(y + h * (0.1 + t * 0.75))); c.fill(); }
    else for (let k = 0; k < 9; k++) { c.beginPath(); c.arc(v.X(x + (R() - 0.5) * h * 0.8), v.Y(y + h * (0.4 + R() * 0.5)), h * 0.26 * v.s, 0, 7); c.fill(); }
  }
}
export function grain(c, v, a = 0.05, seed = 5) {
  const R = rng(seed), n = (v.w * v.h) / 90; for (let i = 0; i < n; i++) { c.fillStyle = R() < 0.5 ? `rgba(255,255,255,${a * R()})` : `rgba(0,0,0,${a * R()})`; const s = 1 + R() * 2; c.fillRect(R() * v.w, R() * v.h, s, s); }
}
export function wall(c, v, top, bottom, light) { sky(c, v, [[0, top], [1, bottom]]); for (const l of light ?? []) glow(c, v, ...l); grain(c, v, 0.06); }
export function panels(c, v, { w, h, y0 = v.y0, y1 = v.y1, line = 'rgba(0,0,0,.35)', hi = 'rgba(255,255,255,.08)', seed = 2, vary = 0.12 }) {
  const R = rng(seed); for (let y = Math.floor(y0 / h) * h; y < y1; y += h) for (let x = Math.floor(v.x0 / w) * w; x < v.x1; x += w) { const X = v.X(x), Y = v.Y(y + h), W = w * v.s, H = h * v.s, k = R(); c.fillStyle = k < 0.5 ? `rgba(0,0,0,${vary * k})` : `rgba(255,255,255,${vary * (k - 0.5) * 0.5})`; c.fillRect(X, Y, W, H); c.fillStyle = line; c.fillRect(X, Y, W, Math.max(1, 0.03 * v.s)); c.fillRect(X, Y, Math.max(1, 0.03 * v.s), H); c.fillStyle = hi; c.fillRect(X, Y + 0.03 * v.s, W, Math.max(1, 0.015 * v.s)); }
}
export const fill = (m, v, k) => { m.fillStyle = `rgb(${k * 255},${k * 255},${k * 255})`; m.fillRect(0, 0, v.w, v.h); };
export const band = (m, v, y0, y1, k) => { m.fillStyle = `rgb(${k * 255},${k * 255},${k * 255})`; m.fillRect(0, v.Y(y1), v.w, v.Y(y0) - v.Y(y1)); };
export const roundRect = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

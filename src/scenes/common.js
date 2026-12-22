// 材質の物性と見た目、よく使う構造物の組み立て
import { STATIC } from '../physics/world.js';

/** 密度はすべて t/m²（奥行き 1 m あたり）。水 = 1.0 */
const mk = (user, density, friction, restitution, mat, color, extra = {}) => (o = {}) => ({ user, density, friction, restitution, ...o, vis: { mat, color, ...extra, ...(o.vis ?? {}) } });
export const M = {
  concrete: mk('concrete', 2.4, 0.7, 0, 1, [0.70, 0.67, 0.62]),
  wood: mk('wood', 0.65, 0.55, 0, 2, [0.74, 0.52, 0.31]),
  steel: mk('metal', 7.8, 0.35, 0.05, 3, [0.62, 0.64, 0.68]),
  brass: mk('brass', 6, 0.35, 0.1, 14, [0.93, 0.68, 0.30]),
  glass: mk('glass', 0.8, 0.4, 0, 4, [0.42, 0.66, 0.74], { height: 0.3 }),
  rock: mk('rock', 2.2, 0.75, 0.02, 6, [0.52, 0.48, 0.45]),
  brick: mk('brick', 1.8, 0.7, 0, 7, [0.68, 0.30, 0.19]),
  toy: mk('toy', 0.8, 0.45, 0.05, 5, [0.8, 0.2, 0.2]),
  ground: (o = {}) => ({ type: STATIC, user: o.user ?? 'ground', friction: 0.8, ...o, vis: { mat: 11, color: [0.36, 0.33, 0.31], height: 0.65, ...(o.vis ?? {}) } }),
};
export const ground = (w, y = 0, { x = 0, w: width = 90, ...o } = {}) => w.addBox(x, y - 3, width, 6, M.ground(o));

export const hsl = (h, s, l) => { const f = (n) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
export const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/**
 * 鉄筋コンクリート風のビル。柱・床版・腰壁・ガラスを別々の剛体にして、
 * 接している面を自動で結合（autoBond）する。
 */
export function building(sim, w, { x, y = 0, bays = 5, storeys = 8, bayW = 1.8, storeyH = 1.25, colW = 0.32, slabH = 0.22, strength = 5200, tint = [0.72, 0.68, 0.61], accent = null, glass = true, anchor = -1, sub = 2 }) {
  const ids = [], cols = [], W = bays * bayW, g = 0.006, R = sim.rand;
  const add = (cx, cy, bw, bh, m) => { const i = w.addBox(cx, cy, bw - g, bh - g, m); ids.push(i); return i; };
  for (let s = 0; s < storeys; s++) {
    const y0 = y + s * storeyH, h = storeyH - slabH, t = 0.92 + R() * 0.1, c = tint.map((k) => k * t); cols.push([]);
    for (let b = 0; b <= bays; b++) { const cx = x - W / 2 + b * bayW; cols[s].push(add(cx, y0 + h / 2, colW, h, M.concrete({ vis: { color: c.map((k) => k * 0.94), height: 0.62 } }))); }
    if (s > 0 || glass === 'all') for (let b = 0; b < bays; b++) {
      const cx = x - W / 2 + (b + 0.5) * bayW, iw = bayW - colW, ph = h * 0.34, gh = h - ph;
      for (let k = 0; k < 2; k++) add(cx + (k - 0.5) * iw / 2, y0 + ph / 2, iw / 2, ph, M.concrete({ density: 1.2, vis: { color: accent && s % accent.every === accent.at ? accent.color : c.map((q) => q * 1.05), height: 0.45 } }));
      if (glass) for (let k = 0; k < 2; k++) add(cx + (k - 0.5) * iw / 2, y0 + ph + gh / 2, iw / 2, gh, M.glass({ vis: { emissive: R() < 0.12 ? 0.25 : 0 } }));
    }
    const total = bays * sub, sw = W / total; for (let k = 0; k < total; k++) { const e0 = k === 0 ? colW / 2 + 0.12 : 0, e1 = k === total - 1 ? colW / 2 + 0.12 : 0, bw = sw + e0 + e1; add(x - W / 2 + (k + 0.5) * sw + (e1 - e0) / 2, y0 + storeyH - slabH / 2, bw, slabH, M.concrete({ vis: { color: c.map((q) => q * 1.08), height: 0.7 } })); }
  }
  const all = anchor >= 0 ? [...ids, anchor] : ids;
  w.autoBond(all, (a, b) => (a === 'glass' || b === 'glass' ? strength * 0.10 : strength), 0.03);
  return { ids, cols, top: y + storeys * storeyH, W };
}

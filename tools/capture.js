// README の画像をすべて実際のシミュレーションから作る。ブラウザーで ?capture を開き、
//   const c = await import('/tools/capture.js'); await c.anim('implosion', {...})
import { STRIDE, manifold } from '../src/physics/collide.js';
import { shatterBox, rng } from '../src/physics/geometry.js';
import { Sim } from '../src/sim.js';
import { byId } from '../src/scenes/index.js';

// ------------------------------------------------------------ アニメーション WebP（RIFF を直接組み立てる）
const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255], u24 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255], cc = (s) => [...s].map((c) => c.charCodeAt(0));
async function mux(blobs, w, h, ms) {
  const parts = []; const chunk = (id, ...data) => { const n = data.reduce((a, d) => a + d.length, 0); parts.push(Uint8Array.from([...cc(id), ...u32(n)]), ...data.map((d) => Uint8Array.from(d))); if (n & 1) parts.push(new Uint8Array(1)); };
  chunk('VP8X', [0x02, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]); chunk('ANIM', [0, 0, 0, 255, 0, 0]);
  for (const b of blobs) { const a = new Uint8Array(await b.arrayBuffer()), dv = new DataView(a.buffer), keep = []; for (let p = 12; p + 8 <= a.length;) { const id = String.fromCharCode(...a.subarray(p, p + 4)), n = dv.getUint32(p + 4, true), e = p + 8 + n + (n & 1); if (id === 'VP8 ' || id === 'VP8L' || id === 'ALPH') keep.push(a.subarray(p, e)); p = e; } chunk('ANMF', [...u24(0), ...u24(0), ...u24(w - 1), ...u24(h - 1), ...u24(ms), 2], ...keep); }
  const size = parts.reduce((a, p) => a + p.length, 4); return new Blob([Uint8Array.from([...cc('RIFF'), ...u32(size), ...cc('WEBP')]), ...parts], { type: 'image/webp' });
}
export async function anim(id, { from = 0, frames = 60, every = 4, w = 480, h = 270, q = 0.72, ms = 67, name = `scene-${id}` } = {}) {
  lab.load(id, false); lab.run(from); const out = []; for (let i = 0; i < frames; i++) { lab.run(every); out.push(await lab.shot(0, 'image/webp', q, w)); } return lab.save(name + '.webp', await mux(out, w, h, ms));
}
export async function still(id, f, name, { pass = 0, w = 960, q = 0.86 } = {}) { if (f !== null) { lab.load(id, false); lab.run(f); } return lab.save(name + '.webp', await lab.shot(pass, 'image/webp', q, w)); }

// ------------------------------------------------------------ 物理の中身を描く技術図
const BG = '#141a23', INK = '#e9e3d6', DIM = '#5d6b7c', HOT = '#ffb45c', COOL = '#6cc7d9', RED = '#ff7d66', GREEN = '#86dba8';
function plate(x0, y0, x1, y1, W = 960, H = 540) { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), s = Math.min(W / (x1 - x0), H / (y1 - y0)), ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2; x.fillStyle = BG; x.fillRect(0, 0, W, H); x.lineJoin = 'round'; return { c, x, s, X: (v) => ox + (v - x0) * s, Y: (v) => H - oy - (v - y0) * s }; }
const done = (p, name) => new Promise((r) => p.c.toBlob(r, 'image/webp', 0.92)).then((b) => lab.save(name + '.webp', b));
function outline(p, w, s) { const x = p.x; x.beginPath(); if (!w.sCount[s]) x.arc(p.X(w.wx[s]), p.Y(w.wy[s]), w.sr[s] * p.s, 0, 7); else for (let k = 0; k < w.sCount[s]; k++) x.lineTo(p.X(w.wv[s * STRIDE + k * 2]), p.Y(w.wv[s * STRIDE + k * 2 + 1])); x.closePath(); }
const line = (p, a, b, c, d, col, w = 2) => { const x = p.x; x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(p.X(a), p.Y(b)); x.lineTo(p.X(c), p.Y(d)); x.stroke(); };
const dot = (p, a, b, r, col) => { p.x.fillStyle = col; p.x.beginPath(); p.x.arc(p.X(a), p.Y(b), r, 0, 7); p.x.fill(); };
const go = (id, n) => { const s = new Sim(byId(id)); for (let i = 0; i < n; i++) s.step(); return s; };

/** 一様グリッド：セルごとの占有数と、判定した接触ペア */
export function figGrid() {
  const s = go('avalanche', 330), w = s.worlds[0], p = plate(-4, 0, 5.6, 5.4), b = w.bounds;
  for (let gy = 0; gy < w.gh; gy++) for (let gx = 0; gx < w.gw; gx++) { const n = w.cellStart[gy * w.gw + gx + 1] - w.cellStart[gy * w.gw + gx], x = b.x0 + gx * w.cell, y = b.y0 + gy * w.cell; if (n) { p.x.fillStyle = `rgba(108,199,217,${Math.min(0.5, n * 0.022)})`; p.x.fillRect(p.X(x), p.Y(y + w.cell), w.cell * p.s, w.cell * p.s); } p.x.strokeStyle = 'rgba(108,199,217,.22)'; p.x.lineWidth = 1; p.x.strokeRect(p.X(x), p.Y(y + w.cell), w.cell * p.s, w.cell * p.s); }
  for (let i = 0; i < w.ns; i++) if (w.alive[w.sBody[i]]) { outline(p, w, i); p.x.fillStyle = w.type[w.sBody[i]] ? 'rgba(233,227,214,.16)' : '#2a3442'; p.x.fill(); p.x.strokeStyle = w.type[w.sBody[i]] ? INK : DIM; p.x.lineWidth = 1.3; p.x.stroke(); }
  for (let c = 0; c < w.nc; c++) if (w.type[w.cA[c]] && w.type[w.cB[c]]) line(p, w.x[w.cA[c]], w.y[w.cA[c]], w.x[w.cB[c]], w.y[w.cB[c]], 'rgba(255,180,92,.75)', 1.5);
  return done(p, 'tech-grid');
}
/** SAT の接触：接触点・法線・撃力 */
export function figContacts() {
  const s = go('jenga', 990), w = s.worlds[0], p = plate(-6.2, 1.2, 4.2, 7.05);
  for (let i = 0; i < w.ns; i++) if (w.alive[w.sBody[i]]) { outline(p, w, i); p.x.fillStyle = w.type[w.sBody[i]] ? '#26303d' : '#1d2530'; p.x.fill(); p.x.strokeStyle = w.asleep[w.sBody[i]] ? DIM : INK; p.x.lineWidth = 2; p.x.stroke(); }
  for (let c = 0; c < w.nc; c++) for (let k = 0; k < w.cn[c]; k++) { const i = c * 2 + k, x = w.x[w.cA[c]] + w.pax[i], y = w.y[w.cA[c]] + w.pay[i], l = Math.min(1.1, w.pn[i] * 60 * w.substeps * 0.02); if (l > 0.02) { line(p, x - w.cnx[c] * l, y - w.cny[c] * l, x, y, HOT, 3); line(p, x + w.cnx[c] * l, y + w.cny[c] * l, x, y, HOT, 3); } dot(p, x, y, 4.5, RED); }
  return done(p, 'tech-contacts');
}
/** 結合にかかる荷重（青→橙→赤）。破断した箇所は線が消える */
export function figBonds() {
  const s = go('implosion', 205), w = s.worlds[0], p = plate(-7.6, 0, 7.6, 8.6);
  for (let i = 0; i < w.ns; i++) if (w.alive[w.sBody[i]]) { outline(p, w, i); p.x.fillStyle = w.user[w.sBody[i]] === 'glass' ? 'rgba(108,199,217,.10)' : '#28323f'; p.x.fill(); p.x.strokeStyle = '#465365'; p.x.lineWidth = 1; p.x.stroke(); }
  for (const b of w.bonds) if (b.on) { const [x, y] = w.worldPoint(b.A, b.ax, b.ay), t = Math.min(1, b.load), col = t < 0.35 ? COOL : t < 0.7 ? HOT : RED; line(p, w.x[b.A], w.y[b.A], x, y, col, 1.2 + t * 4); line(p, w.x[b.B], w.y[b.B], x, y, col, 1.2 + t * 4); dot(p, x, y, 1.6 + t * 3, col); }
  return done(p, 'tech-bonds');
}
/** ボロノイ破砕：母点とセル */
export function figVoronoi() {
  const p = plate(0, 0, 16, 9), cols = ['#8fa3b5', '#b7a98f', '#7f95a0', '#a89a86', '#96a59a', '#c0b39c']; const cells = shatterBox(7, 5.4, 46, rng(5)); cells.forEach((c, i) => { let mx = 0, my = 0; for (const q of c) { mx += q[0] / c.length; my += q[1] / c.length; } for (const [ox, k] of [[4.1, 0], [11.9, 0.16]]) { p.x.beginPath(); for (const q of c) p.x.lineTo(p.X(ox + q[0] * (k ? 0.86 : 1) + mx * k), p.Y(4.5 + q[1] * (k ? 0.86 : 1) + my * k)); p.x.closePath(); p.x.fillStyle = cols[i % 6]; p.x.fill(); p.x.strokeStyle = BG; p.x.lineWidth = 2.5; p.x.stroke(); if (!k) dot(p, ox + mx, 4.5 + my, 4, RED); } }); return done(p, 'tech-voronoi');
}
/** 水：粒子を圧力（密度）で色分け */
export function figFluid() {
  const s = go('water', 205), f = s.fluid, w = s.worlds[0], p = plate(-12.8, 0, 4.5, 9.7); for (let i = 0; i < f.n; i++) { const v = Math.hypot(f.vx[i], f.vy[i]); dot(p, f.x[i], f.y[i], f.spacing * p.s * 0.5, `hsl(${205 - Math.min(1, v / 11) * 175} 85% ${46 + Math.min(1, v / 11) * 16}%)`); } for (let i = 0; i < w.ns; i++) if (w.type[w.sBody[i]] && w.alive[w.sBody[i]]) { outline(p, w, i); p.x.strokeStyle = INK; p.x.lineWidth = 2; p.x.stroke(); } return done(p, 'tech-fluid');
}
/** 布：質点と拘束。色は奥行き z */
export function figCloth() {
  const s = go('cloth', 190), p = plate(-12.8, 2.0, 0.2, 7.9); for (const c of s.cloths) { for (let k = 0; k < c.ne; k++) if (c.on[k] && c.ek[k] < 2) { const a = c.ea[k], b = c.eb[k], z = Math.max(-1, Math.min(1, (c.z[a] + c.z[b]) * 0.8)); line(p, c.x[a], c.y[a], c.x[b], c.y[b], c.ek[k] ? 'rgba(120,140,160,.22)' : `hsl(${200 - (z + 1) * 88} 75% 62%)`, c.ek[k] ? 0.8 : 1.5); } for (let i = 0; i < c.n; i++) dot(p, c.x[i], c.y[i], c.im[i] ? 1.5 : 5, c.im[i] ? INK : RED); } return done(p, 'tech-cloth');
}
/** ソルバー比較：屋上の沈みの時間変化（左右を同じ軸で） */
export function figSolver() {
  const s = new Sim(byId('tower')), A = [], B = []; for (let i = 0; i < 180; i++) { s.step(); A.push(s.measure.drop[0]); B.push(s.measure.drop[1]); }
  const p = plate(-0.42, -3.1, 3.1, 0.55, 960, 540), x = p.x, c = p.c, X = (t) => 90 + t / 3 * 800, Y = (d) => 60 + d / 3 * 420; x.font = '20px system-ui, sans-serif'; x.textAlign = 'right'; for (let d = 0; d <= 3; d++) { x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 1; x.beginPath(); x.moveTo(90, Y(d)); x.lineTo(890, Y(d)); x.stroke(); x.fillStyle = '#9fb0c0'; x.fillText(d ? `-${d} m` : '0 m', 78, Y(d) + 7); } x.textAlign = 'center'; for (let t = 0; t <= 3; t++) x.fillText(`${t} s`, X(t), 518);
  for (const [a, col] of [[A, RED], [B, GREEN]]) { x.strokeStyle = col; x.lineWidth = 4; x.beginPath(); a.forEach((d, i) => x.lineTo(X((i + 1) / 60), Y(Math.max(0, d)))); x.stroke(); } x.textAlign = 'right'; x.font = '600 24px system-ui, sans-serif'; x.fillStyle = GREEN; x.fillText(`8 substeps: ${(B.at(-1) * 100).toFixed(1)} cm`, 880, Y(B.at(-1)) + 40); x.fillStyle = RED; x.fillText(`1 solve: ${(A.at(-1) * 100).toFixed(0)} cm`, 880, Y(A.at(-1)) + (A.at(-1) > 2.5 ? -20 : 45)); return done(p, 'tech-solver');
}
export const figures = [figGrid, figContacts, figBonds, figVoronoi, figFluid, figCloth, figSolver];

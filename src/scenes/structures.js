import { STATIC, KINEMATIC } from '../physics/world.js';
import { shatterBox, boxVerts } from '../physics/geometry.js';
import { M, ground, building, mix } from './common.js';
import * as P from './paint.js';

const DUSK = { sun: [-0.62, 0.55, 0.55], sunColor: [2.7, 2.05, 1.45], sky: [0.36, 0.42, 0.60], ground: [0.24, 0.17, 0.14] };

export const implosion = {
  id: 'implosion', ja: 'ビルの爆破解体', en: 'Implosion', view: { x0: -16, x1: 16, y0: -1.4, y1: 17.5 }, seed: 11,
  dja: '1階から順に柱を発破すると、12階建てのビルが自重で崩れます。粉塵は格子流体で、瓦礫と空気が互いに影響します。',
  den: 'Charges cut the columns floor by floor and a 12-storey frame collapses under its own weight. The dust is a grid fluid pushed around by the falling debris.',
  tech: ['bond', 'smoke', 'sdf'], env: { ...DUSK, shaft: 0.42, dust: [0.80, 0.68, 0.55], exposure: 0.95, gas: { weight: 1.1, curl: 7, wind: [0.5, 0], fade: [0.9975, 0.96, 0.99] } }, fx: { dust: 0.42, hitDust: 1.3 },
  build(sim) {
    const w = sim.world({ substeps: 8, bounds: { x0: -34, y0: -3, x1: 34, y1: 26 }, cell: 0.9, maxBodies: 3000 }); ground(w);
    const b = building(sim, w, { x: 0, storeys: 12, bays: 6, bayW: 1.9, storeyH: 1.2, strength: 2600, tint: [0.76, 0.69, 0.60], accent: { every: 4, at: 3, color: [0.68, 0.30, 0.20] }, anchor: 0 });
    // 発破計画：左の柱から順に、1 階・2 階・5 階を切る
    const plan = []; [[0, 2.2], [1, 2.4], [3, 2.7], [6, 3.1], [9, 3.5]].forEach(([s, t]) => b.cols[s].forEach((id, k) => plan.push({ id, t: t + k * 0.09 })));
    const storey = (s) => w.bonds.filter((q) => { const [, y] = w.worldPoint(q.A, q.ax, q.ay); return q.on && y > s * 1.2 + 0.05 && y < s * 1.2 + 1.1; }), cut = [0, 1, 3, 6, 9].map(storey);
    sim.onStep((t) => {
      if (t > 2.3 && !sim.weak) { sim.weak = 1; for (const q of cut.flat()) { q.strength *= 0.12; q.torque *= 0.12; } } // 装薬した階は壁も効かなくなる
      for (const c of plan) if (!c.done && t >= c.t) { c.done = true; const x = w.x[c.id], y = w.y[c.id]; for (const q of w.bonds) if (q.on && (q.A === c.id || q.B === c.id)) w.breakBond(q); w.kill(c.id); sim.flash(x, y, { i: 7, radius: 2.4 }); sim.spark(x, y, 16, { v: 9 }); sim.chip(x, y, 7, { v: 7 }); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; sim.puff(x, y, { r: 0.75, dust: 0.4, temp: 0.16, vx: Math.cos(a) * 7, vy: Math.sin(a) * 4 }); } sim.bump(0.12); } });
  },
  paint(c, v, m, mv) {
    P.sky(c, v, [[0, '#3f5f8f'], [0.45, '#b9a5a0'], [0.72, '#efb98a'], [1, '#f3c99c']], 17.5, 0); P.glow(c, v, -12, 7, 15, 'rgba(255,214,150,.75)'); P.clouds(c, v, { seed: 4, n: 9, y0: 10, y1: 17, light: '255,226,196', dark: '150,120,130', size: 2.6, alpha: 0.1 });
    P.city(c, v, { seed: 3, hMin: 4, hMax: 11, col: '#a58d93', col2: '#d9ad92', win: ['rgba(255,220,170,.35)'], winRate: 0.12 }); P.city(c, v, { seed: 8, hMin: 2, hMax: 7.5, col: '#6e6478', col2: '#a98585', win: ['rgba(255,205,130,.75)', 'rgba(255,230,180,.6)'], winRate: 0.16, wMin: 1.8, wMax: 3.6 });
    P.trees(c, v, { seed: 5, base: -0.1, n: 70, hMin: 0.6, hMax: 1.5, col: ['#4d4a4a', '#5a5350', '#443f45'], pine: false }); P.fill(m, mv, 0.0); P.band(m, mv, -5, 3, 0.18);
  },
};

export const tower = {
  id: 'tower', ja: 'ソルバー比較：鉄球とビル', en: 'Solver split: wrecking balls', view: { x0: -17, x1: 17, y0: -1.4, y1: 15.5 }, seed: 21,
  dja: '左右は同じビル、同じ鉄球です。左は「1回で解く素朴な方法」、右は「8回に刻むTGS」。鉄球が当たる前の屋上の高さに注目してください。',
  den: 'Same building, same balls. Left solves once per frame, right uses eight TGS substeps. Watch the roofline before the first hit.',
  tech: ['tgs', 'bond', 'smoke'], env: { sun: [-0.5, 0.62, 0.6], sunColor: [2.5, 2.2, 1.8], sky: [0.36, 0.46, 0.64], ground: [0.22, 0.18, 0.15], shaft: 0.16, dust: [0.76, 0.70, 0.62], gas: { weight: 1.5, curl: 6, fade: [0.995, 0.96, 0.99] } }, fx: { dust: 0.26 },
  build(sim) {
    const mk = (x, o) => {
      const w = sim.world({ bounds: { x0: x - 24, y0: -3, x1: x + 24, y1: 24 }, cell: 0.9, maxBodies: 1600, ...o }); w.range = x < 0 ? [-99, 0] : [0, 99];
      ground(w, 0, { x: x < 0 ? -25 : 25, w: 50 }); w.addBox(0, 12, 0.24, 30, { type: STATIC, friction: 0, vis: { mat: 3, color: [0.16, 0.17, 0.2], height: 1 } });
      const b = building(sim, w, { x, storeys: 7, bays: 4, bayW: 1.75, storeyH: 1.35, strength: 3200, accent: { every: 3, at: 1, color: [0.72, 0.34, 0.20] }, anchor: 0 });
      const y0 = w.y[b.ids.at(-1)], roof = b.ids.slice(-8), balls = [];
      for (const [s, len, r] of [[-1, 9.2, 0.95], [1, 6.0, 0.8]]) { const ax = x + s * 4.1, ay = 14.4, ang = s * -1.05; const bx = x + s * 7.0, by = ay - Math.sqrt(Math.max(1, len * len - (bx - ax) ** 2)); const id = w.addCircle(bx, by, r, { ...M.steel({ vis: { mat: 13, color: [0.13, 0.13, 0.15], height: 0.85 } }), gravityScale: 0, density: 7.8 }); w.addDistance(-1, id, ax, ay, bx, by, { rope: true, vis: { w: 0.045, color: [0.12, 0.12, 0.13] } }); balls.push([id, s]); }
      return { w, y0, roof, balls };
    };
    const L = mk(-8.5, { substeps: 1, warmStart: false, relax: false, allowSleep: false }), R = mk(8.5, { substeps: 8 });
    sim.compare = { L, R }; sim.measure = { drop: [0, 0], hit: false };
    sim.labels = [{ x: -8.5, y: 15, ja: '1回で解く（ウォームスタートなし）', en: 'One solve, no warm start', tone: 'bad' }, { x: 6.2, y: 15, ja: 'TGS：8サブステップ', en: 'TGS, 8 substeps', tone: 'good' }];
    sim.onStep((t) => {
      [L, R].forEach((q, i) => { let y = 0; for (const b of q.roof) y += q.w.y[b]; sim.measure.drop[i] = q.y0 - y / q.roof.length; q.balls.forEach(([id, s], k) => { if (t > 3 + k * 2.2 && !q['go' + k]) { q['go' + k] = 1; q.w.gs[id] = 1; q.w.wake(id); q.w.vx[id] = -s * 7.5; } else if (!q['go' + k]) { q.w.vx[id] = q.w.vy[id] = q.w.w[id] = 0; } }); });
      if (t < 3) sim.measure.before = [...sim.measure.drop];
      sim.labels[0].v = `${(sim.measure.before[0] * 100).toFixed(1)} cm`; sim.labels[1].v = `${(sim.measure.before[1] * 100).toFixed(1)} cm`;
    });
  },
  paint(c, v, m, mv) {
    P.sky(c, v, [[0, '#4d80b4'], [0.5, '#9dc0d6'], [0.85, '#e3dcc9'], [1, '#e8d6b8']], 16, 1); P.clouds(c, v, { seed: 9, n: 10, y0: 8, y1: 15, light: '255,252,244', dark: '150,172,196', size: 2.5, alpha: 0.12 });
    P.ridge(c, v, { seed: 2, y: 2.4, amp: 2.2, col: '#8da5ab', col2: '#b9c3b7' }); P.trees(c, v, { seed: 1, base: 0.9, n: 130, hMin: 0.7, hMax: 1.6, col: ['#5e7a56', '#6d8860', '#52704f'], pine: false });
    const R = [['#8d4a38', -15, 3.4], ['#4a6a7c', -3.2, 2.8], ['#8d4a38', 3.4, 3], ['#b48a42', 13.5, 3.2]]; for (const [col, x, w] of R) { c.fillStyle = col; c.fillRect(v.X(x), v.Y(1.35), w * v.s, 1.5 * v.s); c.fillStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i < w; i += 0.18) c.fillRect(v.X(x + i), v.Y(1.35), 0.07 * v.s, 1.5 * v.s); }
    P.fill(m, mv, 0); P.band(m, mv, -5, 1.35, 0.4);
  },
};

export const earthquake = {
  id: 'earthquake', ja: '地震：揺れる振動台', en: 'Earthquake', view: { x0: -16, x1: 16, y0: -1.7, y1: 13.5 }, seed: 31,
  dja: 'レンガ、石、木、コンクリートの4つの構造を同じ振動台で揺らします。下の波形が入力した地面の動きです。',
  den: 'Brick, stone, timber and concrete on one shake table. The trace at the bottom is the ground motion being applied.',
  tech: ['bond', 'voronoi', 'sat'], env: { sun: [0.55, 0.6, 0.6], sunColor: [2.5, 2.1, 1.7], sky: [0.36, 0.40, 0.50], ground: [0.22, 0.19, 0.17], shaft: 0.28, dust: [0.78, 0.68, 0.58], gas: { weight: 1.3, curl: 6, fade: [0.996, 0.96, 0.99] } }, fx: { dust: 0.3 },
  build(sim) {
    const w = sim.world({ substeps: 8, bounds: { x0: -34, y0: -5, x1: 34, y1: 24 }, cell: 0.8, maxBodies: 2500 });
    const g = w.addBox(0, -0.5, 27, 1, { type: KINEMATIC, user: 'metal', friction: 0.9, vis: { mat: 3, color: [0.42, 0.45, 0.50], height: 0.7 } });
    w.addBox(0, -4, 90, 5, M.ground({ vis: { color: [0.30, 0.29, 0.30] } }));
    // 1) レンガのアーチ壁
    const bricks = []; for (let r = 0; r < 15; r++) for (let k = 0; k < 8; k++) { const x = -12 + k * 0.6 + (r % 2) * 0.3, y = 0.15 + r * 0.3; if (y > 0.9 && y < 2.8 && x > -10.95 && x < -9.0) continue; if (r % 2 && k === 7) continue; bricks.push(w.addBox(x, y, 0.59, 0.292, M.brick({ vis: { color: mix([0.72, 0.31, 0.19], [0.55, 0.22, 0.16], sim.rand()) } }))); }
    bricks.push(w.addBox(-10, 2.86 + 0.19, 2.6, 0.3, M.wood())); 
    w.autoBond([...bricks, g], (a, b, l) => 420, 0.03);
    // 2) 石積みの塔：結合なし、摩擦だけで立っている
    for (let r = 0; r < 13; r++) { const n = r > 10 ? 4 : 3, wd = 0.95 - r * 0.018; for (let k = 0; k < n; k++) w.addBox(-4.6 + (k - (n - 1) / 2) * wd, 0.32 + r * 0.6, wd - 0.01, 0.59, M.rock({ vis: { mat: 1, color: mix([0.62, 0.58, 0.50], [0.50, 0.47, 0.44], sim.rand()) } })); }
    // 3) 木造の軸組
    const tb = [], wood = M.wood({ vis: { color: [0.62, 0.40, 0.22] } }), bx = (x, y, a, b, o = {}) => tb.push(w.addBox(x, y, a - 0.005, b - 0.005, { ...wood, ...o }));
    for (let s = 0; s < 3; s++) { const y = s * 1.9; for (let k = 0; k < 4; k++) bx(0.2 + k * 1.3, y + 0.8, 0.24, 1.6); bx(1.5 - 0.325, y + 1.75, 2.9, 0.3); bx(4.1 - 0.52, y + 1.75, 1.9, 0.3); for (let k = 0; k < 3; k++) bx(0.85 + k * 1.3, y + 0.4, 1.06, 0.8, M.wood({ vis: { color: [0.80, 0.66, 0.46], height: 0.35 } })); }
    for (const s of [-1, 1]) tb.push(w.addPoly(2.15, 5.7, s < 0 ? [[-2.6, 0], [0, 0], [0, 1.5]] : [[0, 0], [2.6, 0], [0, 1.5]], M.wood({ vis: { color: [0.45, 0.20, 0.15], mat: 7 } })));
    w.autoBond([...tb, g], () => 700, 0.035);
    // 4) コンクリートの橋脚と床版：ボロノイ片を結合
    const pier = []; for (const [x, y, a, b, n] of [[7.4, 1.8, 0.95, 3.6, 16], [11.4, 1.8, 0.95, 3.6, 16], [9.4, 4.05, 6.4, 0.9, 30]]) for (const p of shatterBox(a, b, n, sim.rand)) pier.push(w.addPoly(x, y, p, M.concrete()));
    for (let i = 0; i < 3; i++) pier.push(w.addBox(7.6 + i * 1.8, 4.5 + 0.5, 1.1, 0.98, M.steel({ density: 2.5, vis: { mat: 8, color: [[0.25, 0.42, 0.55], [0.75, 0.42, 0.18], [0.35, 0.5, 0.32]][i] } })));
    w.autoBond([...pier.slice(0, -3), g], () => 2600, 0.03);
    // 合成地震波：複数の正弦波 × 包絡線
    const wave = (t) => { const s = t - 2.5; if (s < 0 || s > 14) return 0; const e = Math.min(1, s / 3) * Math.min(1, (14 - s) / 4); return e * (Math.sin(s * 7.1) * 1.5 + Math.sin(s * 11.7 + 1) * 1.1 + Math.sin(s * 3.3) * 0.9); };
    sim.trace = []; sim.onStep((t) => { w.vx[g] = wave(t) - w.x[g] * 0.8; if (sim.frame % 2 === 0) { sim.trace.push(w.vx[g]); if (sim.trace.length > 420) sim.trace.shift(); } if (Math.abs(w.vx[g]) > 1) sim.bump(0.012); });
    sim.overlay = (c, v) => { const X = v.X(-13), W = v.X(13) - X, Y = v.Y(-1.15); c.lineWidth = 2; c.strokeStyle = '#ffb45c'; c.beginPath(); sim.trace.forEach((q, i) => c.lineTo(X + (i / 420) * W, Y - q * v.s * 0.13)); c.stroke(); };
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#5b5f69', '#8b8177', [[9, 11, 16, 'rgba(255,220,170,.45)']]); P.panels(c, v, { w: 4, h: 2.8, line: 'rgba(20,22,28,.35)', vary: 0.16 });
    for (let x = -14; x < 16; x += 8) { const g = c.createLinearGradient(0, v.Y(13), 0, v.Y(8)); g.addColorStop(0, '#fff1cf'); g.addColorStop(1, '#cfd3d2'); c.fillStyle = g; c.fillRect(v.X(x), v.Y(12.6), 5 * v.s, 3.4 * v.s); c.fillStyle = '#4c5058'; for (let k = 0; k <= 5; k++) c.fillRect(v.X(x + k) - 2, v.Y(12.6), 4, 3.4 * v.s); c.fillRect(v.X(x), v.Y(10.9), 5 * v.s, 4); }
    c.fillStyle = '#d5a12f'; c.fillRect(0, v.Y(0.9), v.w, 0.16 * v.s); P.fill(m, mv, 0.95);
  },
};

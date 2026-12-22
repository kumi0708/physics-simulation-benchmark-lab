import { STATIC, KINEMATIC } from '../physics/world.js';
import { boxVerts, hull } from '../physics/geometry.js';
import { M, ground, hsl, mix } from './common.js';
import * as P from './paint.js';

const ROOM = { sun: [-0.45, 0.7, 0.62], sunColor: [2.2, 1.95, 1.6], sky: [0.40, 0.42, 0.48], ground: [0.26, 0.20, 0.16], shaft: 0.1, ao: 0.6 };

export const dominoes = {
  id: 'dominoes', ja: 'ドミノの波', en: 'Domino wave', view: { x0: -16, x1: 16, y0: -0.8, y1: 16.4 }, seed: 41,
  dja: '450枚のドミノが6段の棚を折り返して倒れていきます。触れられるまで剛体は「眠って」いて、計算されません。',
  den: '450 dominoes topple down six switchback shelves. Bodies stay asleep, costing nothing, until the wave reaches them.',
  tech: ['sleep', 'warm', 'sdf'], env: { ...ROOM, sun: [-0.35, 0.75, 0.6], shaft: 0.06 }, ballRadius: 0.3,
  build(sim) {
    const w = sim.world({ substeps: 6, bounds: { x0: -20, y0: -3, x1: 20, y1: 22 }, cell: 0.7, maxBodies: 1600 }); ground(w, -0.4, { vis: { mat: 2, color: [0.42, 0.26, 0.16] } });
    const rows = 6, gap = 2.45, L = 12.2, shelf = { type: STATIC, friction: 0.7, vis: { mat: 2, color: [0.46, 0.29, 0.18], height: 0.8 } }, H = 0.86, D = 0.11, n = 75, step = (L * 2 - 0.7 - 0.67) / (n - 1); let count = 0;
    for (let r = 0; r < rows; r++) {
      const y = 13.2 - r * gap, dir = r % 2 ? -1 : 1, xs = -dir * L, xe = dir * L; w.addBox(0, y - 0.12, L * 2, 0.24, shelf);
      for (let i = 0; i < n; i++) { const x = xs + dir * (0.7 + i * step); w.addBox(x, y + H / 2, D, H, M.toy({ asleep: true, friction: 0.35, vis: { color: hsl((0.02 + r * 0.16 + (i / n) * 0.16) % 1, 0.72, 0.5), height: 0.6 } })); count++; }
      if (r < rows - 1) { // 折り返し：最後のドミノが球を落とし、曲面で向きを変えて次の段へ
        w.addCircle(xs + dir * (L * 2 - 0.12), y + 0.27, 0.26, { density: 2.2, friction: 0.5, asleep: true, user: 'ball', vis: { mat: 9, color: [0.92, 0.9, 0.86], height: 0.7 } });
        const R = 1.5, yl = y - gap, sg = { type: STATIC, friction: 0.5, vis: { mat: 14, color: [0.85, 0.62, 0.28], height: 0.75 } }; for (let k = 0; k < 9; k++) { const a = (q) => (q / 9) * Math.PI / 2; const px = (q) => xe + dir * Math.sin(a(q)) * R, py = (q) => yl + (1 - Math.cos(a(q))) * R - 0.04; w.addSegment(px(k), py(k), px(k + 1), py(k + 1), 0.1, sg); }
        w.addSegment(xe + dir * R, yl + R, xe + dir * R, yl + gap + 0.9, 0.1, sg);
      }
    }
    sim.total = count; w.addBox(-L - 0.1, 13.75, 0.16, 1.3, shelf); const s = w.addCircle(-L + 0.31, 13.2 + 0.72, 0.29, { density: 3, asleep: true, gravityScale: 0, user: 'metal', vis: { mat: 14, color: [0.95, 0.7, 0.3], height: 0.7 } }); sim.start = s;
    sim.onStep((t) => { if (t > 1 && !sim.go) { sim.go = 1; w.gs[s] = 1; w.wake(s); w.vx[s] = 5; } });
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#35566a', '#1d3140', [[-6, 14, 18, 'rgba(255,214,150,.36)']]); const s = 1.3;
    for (let y = Math.floor(v.y0 / s); y * s < v.y1; y++) for (let x = Math.floor(v.x0 / s); x * s < v.x1; x++) { const cx = v.X((x + (y % 2) * 0.5) * s), cy = v.Y(y * s); c.strokeStyle = 'rgba(190,220,225,.10)'; c.lineWidth = 0.03 * v.s; for (const r of [0.2, 0.42]) { c.beginPath(); c.arc(cx, cy, r * v.s, 0, 7); c.stroke(); } }
    P.fill(m, mv, 1);
  },
};

export const galton = {
  id: 'galton', ja: 'ゴルトンボード', en: 'Galton board', view: { x0: -13, x1: 13, y0: -0.6, y1: 17 }, seed: 51,
  dja: '1,500個の鋼球が釘で左右に振り分けられ、釣鐘型に積もります。白い曲線は、球の平均と分散から求めた正規分布です。',
  den: '1,500 steel balls bounce left or right at every pin and pile up into a bell curve. The white line is the normal curve for the measured mean and variance.',
  tech: ['grid', 'tgs', 'bench'], env: { ...ROOM, sunColor: [2.5, 2.2, 1.7], shaft: 0.05 }, ballRadius: 0.4,
  build(sim) {
    const w = sim.world({ substeps: 4, bounds: { x0: -9, y0: -3, x1: 9, y1: 22 }, cell: 0.42, maxBodies: 3600, maxShapes: 3600 }); ground(w, 0, { vis: { mat: 2, color: [0.36, 0.22, 0.14] } });
    const dx = 0.3, dy = 0.27, rows = 27, top = 15.0, brass = { type: STATIC, friction: 0.15, restitution: 0.1, vis: { mat: 14, color: [0.95, 0.72, 0.34], height: 0.7 } }, wood = { type: STATIC, friction: 0.2, vis: { mat: 2, color: [0.40, 0.23, 0.13], height: 0.9 } };
    for (let r = 0; r < rows; r++) for (let k = -19; k <= 19; k++) { const x = (k + (r % 2) * 0.5) * dx; if (Math.abs(x) < 5.7) w.addCircle(x, top - 1.5 - r * dy, 0.04, brass); }
    const n = 27, bw = 0.42; for (let k = 0; k <= n; k++) w.addBox((k - n / 2) * bw, 2.7, 0.05, 5.4, { ...brass, restitution: 0.05, vis: { mat: 3, color: [0.55, 0.57, 0.6], height: 0.6 } });
    for (const s of [-1, 1]) { w.addBox(s * 6.05, 8, 0.36, 16, wood); w.addSegment(s * 0.34, top - 0.7, s * 4.4, top + 1.6, 0.16, { ...wood, vis: { ...wood.vis, height: 0.8 } }); } w.addBox(0, 16.2, 12.5, 0.4, wood);
    const N = 1500, r = 0.058; let made = 0; sim.bins = new Array(n).fill(0); const kp = [];
    sim.onStep((t, f) => { if (made < N && f % 4 === 0) for (let i = 0; i < 6 && made < N; i++) { const q = made / N, c = q < 0.34 ? mix([0.86, 0.88, 0.92], [0.95, 0.74, 0.38], q * 3) : q < 0.67 ? mix([0.95, 0.74, 0.38], [0.88, 0.42, 0.26], q * 3 - 1) : mix([0.88, 0.42, 0.26], [0.35, 0.55, 0.72], q * 3 - 2); const id = w.addCircle((sim.rand() - 0.5) * 0.9 + (i - 2.5) * 0.2, top + 0.3 + sim.rand() * 0.5, r, { density: 7.8, friction: 0.12, restitution: 0.12, angularDamping: 0.4, gravityScale: 0.7, user: 'ball', vis: { mat: 3, color: c, height: 0.55 } }); w.vy[id] = -1.5; made++; }
      if (f % 20 === 0) { sim.bins.fill(0); for (let i = 0; i < w.nb; i++) if (w.type[i] === 2 && w.alive[i] && w.y[i] < 5.4) { const b = Math.floor(w.x[i] / bw + n / 2); if (b >= 0 && b < n) sim.bins[b]++; } } });
    // 実測した平均と分散から正規分布を描き、山の形と重ねる
    sim.overlay = (c, v) => { const tot = sim.bins.reduce((a, b) => a + b, 0); if (tot < 40) return; let mu = 0, va = 0; sim.bins.forEach((q, i) => { mu += q * (i - n / 2 + 0.5) * bw; }); mu /= tot; sim.bins.forEach((q, i) => { va += q * ((i - n / 2 + 0.5) * bw - mu) ** 2; }); const sd = Math.sqrt(va / tot), area = tot * Math.PI * r * r / 0.84; c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = Math.max(2, 0.055 * v.s); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 6; c.beginPath(); for (let x = -5.6; x <= 5.6; x += 0.1) c.lineTo(v.X(x), v.Y(area / (sd * Math.sqrt(2 * Math.PI)) * Math.exp(-((x - mu) ** 2) / (2 * sd * sd)))); c.stroke(); c.shadowBlur = 0; };
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#3f2b34', '#241a22', [[-10, 15, 9, 'rgba(255,196,120,.42)'], [10, 15, 9, 'rgba(255,196,120,.42)']]); P.panels(c, v, { w: 2.6, h: 9, line: 'rgba(10,4,8,.45)', vary: 0.1 });
    const g = c.createLinearGradient(0, v.Y(16), 0, v.Y(0)); g.addColorStop(0, '#1f4a48'); g.addColorStop(1, '#123231'); c.fillStyle = g; c.fillRect(v.X(-6), v.Y(16), 12 * v.s, 16.4 * v.s);
    c.strokeStyle = 'rgba(214,180,110,.28)'; c.lineWidth = 0.04 * v.s; for (let i = 0; i < 4; i++) c.strokeRect(v.X(-5.7 + i * 0.12), v.Y(15.6 - i * 0.12), (11.4 - i * 0.24) * v.s, (15.4 - i * 0.24) * v.s);
    for (const s of [-1, 1]) { c.fillStyle = '#c9974a'; c.fillRect(v.X(s * 10) - 0.06 * v.s, v.Y(13.6), 0.12 * v.s, 1.2 * v.s); c.beginPath(); c.moveTo(v.X(s * 10 - 0.75), v.Y(13.4)); c.lineTo(v.X(s * 10 + 0.75), v.Y(13.4)); c.lineTo(v.X(s * 10 + 0.45), v.Y(14.5)); c.lineTo(v.X(s * 10 - 0.45), v.Y(14.5)); c.fillStyle = '#ffdf9c'; c.fill();
      for (let k = 0; k < 2; k++) { const y = 9.4 - k * 5; c.fillStyle = '#7b5327'; c.fillRect(v.X(s * 10 - 1.7), v.Y(y + 1.5), 3.4 * v.s, 3 * v.s); c.fillStyle = '#e8dcc0'; c.fillRect(v.X(s * 10 - 1.5), v.Y(y + 1.3), 3 * v.s, 2.6 * v.s); c.strokeStyle = '#7a4a3a'; c.lineWidth = 0.05 * v.s; c.beginPath(); for (let x = -1.2; x <= 1.2; x += 0.05) { const f = k ? Math.sin(x * 5 + s) * 0.6 : Math.exp(-x * x * 4) * 1.7 - 0.9; c.lineTo(v.X(s * 10 + x), v.Y(y + f)); } c.stroke(); } }
    P.fill(m, mv, 1);
  },
};

export const jenga = {
  id: 'jenga', ja: 'ジェンガ', en: 'Jenga', view: { x0: -12, x1: 12, y0: -0.8, y1: 13 }, seed: 61,
  dja: 'つかみ具が1本ずつ抜いていきます。3本目までは耐え、4本目で重心が支えの外に出て倒れます。',
  den: 'A gripper pulls blocks one by one. Three extractions hold. The fourth leaves the centre of mass unsupported.',
  tech: ['sat', 'warm', 'sdf'], env: { ...ROOM, sun: [0.5, 0.62, 0.62], sunColor: [2.6, 2.1, 1.5], shaft: 0.22 },
  build(sim) {
    const w = sim.world({ substeps: 8, bounds: { x0: -22, y0: -3, x1: 22, y1: 20 }, cell: 0.8, maxBodies: 300 }); ground(w, 0, { vis: { mat: 2, color: [0.38, 0.22, 0.13] } });
    w.addBox(0, 0.2, 6, 0.4, { type: STATIC, friction: 0.8, vis: { mat: 2, color: [0.55, 0.34, 0.2], height: 0.7 } });
    const B = 1.0, H = 0.6, L = [], pal = [[0.86, 0.66, 0.42], [0.80, 0.58, 0.35], [0.90, 0.72, 0.50]];
    for (let r = 0; r < 18; r++) { const y = 0.4 + H * (r + 0.5); if (r % 2 === 0) { L.push([-1, 0, 1].map((k) => w.addBox(k * B, y, B - 0.012, H, M.wood({ friction: 0.42, vis: { color: pal[(sim.rand() * 3) | 0], height: 0.6 } })))); } else L.push([w.addBox(0, y, B * 3 - 0.01, H, M.wood({ density: 0.65, friction: 0.42, vis: { color: pal[(sim.rand() * 3) | 0], height: 0.66 } }))]); }
    // 台本：[段, 横位置, 向き]
    const plan = [[4, 0, -1], [8, 2, 1], [12, 0, -1], [4, 1, -1]]; let cur = null, idx = 0, wait = 0.8;
    const grip = w.addBox(-9, 11, 0.7, 0.34, { type: KINEMATIC, mask: 0, vis: { mat: 14, color: [0.95, 0.7, 0.32], height: 0.8 } }), arm = { x: 0, y: 11.6, w: 14, h: 0.12, mat: 3, color: [0.5, 0.52, 0.55], height: 0.5 }; sim.front.push(arm);
    sim.onStep((t) => {
      const go = (tx, ty, sp) => { const dx = tx - w.x[grip], dy = ty - w.y[grip], d = Math.hypot(dx, dy), k = Math.min(sp, d * 8) / (d || 1); w.vx[grip] = dx * k; w.vy[grip] = dy * k; return d < 0.05; };
      if (!cur && idx < plan.length && t > wait) { const [r, k, dir] = plan[idx++]; cur = { b: L[r][k], dir, st: 0 }; }
      if (cur) { const b = cur.b, hx = B / 2 + 0.25; if (cur.st === 0) { if (go(w.x[b] + cur.dir * (hx + 2.6), w.y[b], 13)) cur.st = 1; } else if (cur.st === 1) { if (go(w.x[b] + cur.dir * hx, w.y[b], 5)) { cur.st = 2; cur.j = w.addBond(grip, b, w.x[b] + cur.dir * B / 2, w.y[b]); cur.y = w.y[b]; } } else if (cur.st === 2) { if (go(cur.dir * (idx === 4 ? 7.2 : 6.2), cur.y, 3.2)) { w.breakBond(cur.j, false); cur = null; wait = t + 0.35; } } } else { w.vx[grip] = w.vy[grip] = 0; if (idx >= plan.length) go(-10.5, 11, 4); }
      const s = Math.sign(w.x[grip]) || 1; arm.x = w.x[grip] + s * 7.2; arm.y = w.y[grip];
    }); sim.layers = L;
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#6f7f76', '#4c5a55', [[8, 11, 14, 'rgba(255,224,170,.5)']]); // 窓からの光
    c.save(); c.translate(v.X(-10.6), v.Y(11.6)); c.fillStyle = '#e8dcc2'; c.fillRect(-0.25 * v.s, -0.25 * v.s, 5.0 * v.s, 6.5 * v.s); const g = c.createLinearGradient(0, 0, 0, 6 * v.s); g.addColorStop(0, '#9cc7dd'); g.addColorStop(0.7, '#f5e6c4'); g.addColorStop(1, '#8aa777'); c.fillStyle = g; c.fillRect(0, 0, 4.5 * v.s, 6 * v.s); c.fillStyle = '#e8dcc2'; c.fillRect(2.18 * v.s, 0, 0.14 * v.s, 6 * v.s); c.fillRect(0, 2.9 * v.s, 4.5 * v.s, 0.14 * v.s); c.restore();
    c.fillStyle = '#4a3423'; c.fillRect(v.X(5.4), v.Y(6.6), 6 * v.s, 0.22 * v.s); let x = 5.7; const cols = ['#a8443a', '#d9a441', '#3f6d7c', '#e6dcc8', '#58714a', '#7c4a68']; for (let i = 0; x < 10.6; i++) { const w = 0.25 + ((i * 37) % 11) / 40, h = 1.5 + ((i * 53) % 9) / 9; c.fillStyle = cols[i % 6]; c.fillRect(v.X(x), v.Y(6.6 + h), w * v.s, h * v.s); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(v.X(x + w * 0.2), v.Y(6.6 + h * 0.8), w * 0.6 * v.s, 0.06 * v.s); x += w + 0.02; }
    c.fillStyle = 'rgba(30,24,20,.25)'; c.fillRect(0, v.Y(1.1), v.w, 1.2 * v.s); P.fill(m, mv, 1);
  },
};

const pinShapes = (h) => { const r = h * 0.17; return [{ poly: hull([[-r * 0.62, 0], [r * 0.62, 0], [r, h * 0.3], [r * 0.8, h * 0.48], [r * 0.42, h * 0.68], [-r * 0.42, h * 0.68], [-r * 0.8, h * 0.48], [-r, h * 0.3]]), vis: { kind: 3, hw: r, hh: h / 2 } }, { r: h * 0.13, x: 0, y: h * 0.85, vis: null }]; };

export const bowling = {
  id: 'bowling', ja: 'ボウリング・ピラミッド', en: 'Bowling pyramid', view: { x0: -15, x1: 15, y0: -0.9, y1: 14.5 }, seed: 71,
  dja: 'ピン91本を13段に積み、重い球を次々に投げ込みます。ピンは凸多角形と円の複合形状です。',
  den: '91 pins stacked 13 rows high, then heavy balls. Every pin is a compound of a convex polygon and a circle.',
  tech: ['sat', 'tgs', 'bench'], env: { ...ROOM, sun: [-0.4, 0.75, 0.55], sunColor: [2.0, 1.8, 1.7], sky: [0.42, 0.38, 0.55], shaft: 0.2 }, ballRadius: 0.62, ballDensity: 5,
  build(sim) {
    const w = sim.world({ substeps: 8, bounds: { x0: -24, y0: -3, x1: 24, y1: 24 }, cell: 0.8, maxBodies: 900 }); ground(w, 0, { friction: 0.4, vis: { mat: 2, color: [0.78, 0.55, 0.32] } });
    const h = 0.86, n = 13, sp = 0.74, t = 0.09; let y = 0;
    for (let r = 0; r < n; r++) { const k = n - r; for (let i = 0; i < k; i++) { const x = 4.4 + (i - (k - 1) / 2) * sp; w.addBody({ x, y: y + 0.002, shapes: pinShapes(h), density: 1.1, friction: 0.5, restitution: 0.12, user: 'pin', vis: { mat: 10, height: 0.6 } }); }
      y += h * 0.985; if (r < n - 1) { w.addBox(4.4, y + t / 2, (k - 1) * sp + 0.5, t, M.wood({ density: 0.4, friction: 0.7, vis: { color: [0.32, 0.52, 0.56], mat: 5, height: 0.7 } })); y += t; } }
    const cols = [[0.72, 0.10, 0.14], [0.10, 0.28, 0.62], [0.12, 0.45, 0.32], [0.55, 0.18, 0.55]]; let k = 0;
    w.addSegment(-15.8, 4.6, -9.5, 1.0, 0.24, { type: STATIC, friction: 0.5, vis: { mat: 2, color: [0.5, 0.3, 0.17] } }); w.addSegment(-9.5, 1.0, -7, 0, 0.24, { type: STATIC, friction: 0.5, vis: { mat: 2, color: [0.5, 0.3, 0.17] } });
    sim.onStep((t) => { if (k < 6 && t > 1.6 + k * 1.7) { w.addCircle(-14.6, 5.4, 0.72, { density: 5, friction: 0.3, vx: 13, vy: -6, w: -14, user: 'ball', vis: { mat: 9, color: cols[k % 4], height: 0.85 } }); k++; } });
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#2c2350', '#54305f', [[4, 7, 11, 'rgba(255,120,150,.38)'], [-10, 13, 9, 'rgba(90,190,255,.3)']]); P.panels(c, v, { w: 3, h: 1.1, line: 'rgba(10,6,30,.4)', vary: 0.12 });
    for (let i = 0; i < 7; i++) { const r = 7.4 - i * 0.95; c.strokeStyle = ['#ff7a59', '#ffb84d', '#ffe08a', '#5fd3c4', '#4a90d9', '#7a5fc9', '#c95fa8'][i]; c.globalAlpha = 0.55; c.lineWidth = 0.42 * v.s; c.beginPath(); c.arc(v.X(4.4), v.Y(3.2), r * v.s, Math.PI, 0); c.stroke(); } c.globalAlpha = 1;
    for (let i = 0; i < 5; i++) { const x = -12.5 + i * 6.2, g = c.createLinearGradient(0, v.Y(14.5), 0, v.Y(9)); g.addColorStop(0, 'rgba(255,236,190,.35)'); g.addColorStop(1, 'rgba(255,236,190,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(v.X(x - 0.3), v.Y(14.5)); c.lineTo(v.X(x + 0.3), v.Y(14.5)); c.lineTo(v.X(x + 2), v.Y(8)); c.lineTo(v.X(x - 2), v.Y(8)); c.fill(); }
    P.fill(m, mv, 1);
  },
};

export const market = {
  id: 'market', ja: 'スーパーの棚崩し', en: 'Supermarket', view: { x0: -15, x1: 15, y0: -0.8, y1: 12 }, seed: 81,
  dja: '箱、缶、ボトルを並べた4連の棚に、暴走カートが突っ込みます。商品は棚に載っているだけで、固定していません。',
  den: 'A runaway trolley ploughs through four stocked bays. The boxes, cans and bottles simply rest on the shelves.',
  tech: ['grid', 'bond', 'sat'], env: { sun: [-0.25, 0.8, 0.6], sunColor: [2.0, 2.0, 1.95], sky: [0.50, 0.53, 0.56], ground: [0.30, 0.28, 0.26], shaft: 0.06, ao: 0.6 },
  build(sim) {
    const w = sim.world({ substeps: 10, bounds: { x0: -26, y0: -3, x1: 26, y1: 20 }, cell: 0.7, maxBodies: 1800 }); ground(w, 0, { vis: { mat: 0, color: [0.44, 0.47, 0.48] } }); const R = sim.rand;
    const bay = 5.0, sh = 1.75, frame = [], st = M.steel({ density: 3, vis: { mat: 3, color: [0.80, 0.82, 0.84], height: 0.8 } }), x0 = -5.6;
    for (let b = 0; b <= 4; b++) for (let s = 0; s < 5; s++) frame.push(w.addBox(x0 + b * bay, s * sh + sh / 2 + 0.005, 0.16, sh - 0.01, st));
    const goods = []; for (let b = 0; b < 4; b++) for (let s = 0; s < 5; s++) { const cx = x0 + (b + 0.5) * bay, y = s * sh + 0.35; frame.push(w.addBox(cx, y, bay - 0.17, 0.12, M.steel({ density: 1.6, vis: { mat: 0, color: [0.14, 0.42, 0.40], height: 0.85 } })));
      let x = cx - bay / 2 + 0.28; const type = (b * 2 + s * 3) % 4, hue = R(); while (x < cx + bay / 2 - 0.3) { const y1 = y + 0.065; let wd = 0.4; const v = { seed: (hue + ((x * 3) | 0) * 0.017) % 1 }, col = hsl((hue + ((x * 0.9) | 0) * 0.11) % 1, 0.52, 0.46);
        if (type === 0) { wd = 0.44; const h = 0.95 + 0.2 * (((x * 1.1) | 0) % 2); goods.push(w.addBox(x + wd / 2, y1 + h / 2, wd - 0.02, h, { density: 0.35, friction: 0.5, user: 'box', vis: { mat: 8, color: col, ...v } })); }
        else if (type === 1) { wd = 0.36; for (let k = 0; k < 3; k++) goods.push(w.addBox(x + wd / 2, y1 + 0.215 + k * 0.43, wd - 0.03, 0.425, { density: 1, friction: 0.4, user: 'can', vis: { mat: 15, color: col, round: 0.04, ...v } })); }
        else if (type === 2) { wd = 0.38; const h = 1.12, q = wd / 2 - 0.02; goods.push(w.addBody({ x: x + wd / 2, y: y1, density: 0.9, friction: 0.4, user: 'bottle', vis: { mat: 16, color: col, ...v }, shapes: [{ poly: [[-q, 0], [q, 0], [q, h * 0.6], [q * 0.34, h * 0.82], [q * 0.34, h], [-q * 0.34, h], [-q * 0.34, h * 0.82], [-q, h * 0.6]], vis: { kind: 4, hw: q, hh: h / 2, dy: h / 2 } }] })); }
        else { wd = 0.6; for (let k = 0; k < 2; k++) goods.push(w.addBox(x + wd / 2, y1 + 0.28 + k * 0.56, wd - 0.03, 0.55, { density: 0.4, friction: 0.5, user: 'box', vis: { mat: 8, color: mix(col, [0.95, 0.9, 0.8], 0.35), ...v } })); }
        x += wd; } }
    w.autoBond([...frame, 0], () => 9000, 0.04); sim.goods = goods; sim.goodsY = goods.map((g) => w.y[g]);
    // カート：駆動力を受ける台車。固定パスではなく本当に衝突で減速する
    const orange = { mat: 0, color: [0.90, 0.34, 0.10], height: 0.9 }; const base = w.addBox(-13, 0.72, 3, 0.3, { density: 8, friction: 0.4, user: 'metal', vis: orange }); const crate = []; for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) crate.push(w.addBox(-13.95 + i * 0.95, 0.88 + 0.41 + k * 0.82, 0.94, 0.81, { density: 2.2, friction: 0.6, user: 'box', vis: { mat: 2, color: [0.70, 0.50, 0.30], height: 0.8 } })); w.autoBond([base, ...crate], () => 9000, 0.03);
    for (const s of [-1, 1]) { const c = w.addCircle(-13 + s * 1.15, 0.36, 0.34, { density: 6, friction: 0.9, user: 'rubber', vis: { mat: 13, color: [0.1, 0.1, 0.1], height: 0.95 } }); w.addHinge(base, c, -13 + s * 1.15, 0.36); }
    sim.onStep((t) => { if (t > 1.8 && t < 7) { w.wake(base); const f = (8.5 - w.vx[base]) * 14; w.vx[base] += Math.max(0, Math.min(f, 34)) / 60; } });
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#dfe4e2', '#b9c3c0', []); c.fillStyle = '#1f7a72'; c.fillRect(0, v.Y(11.3), v.w, 1.3 * v.s); c.fillStyle = '#ef7a35'; c.fillRect(0, v.Y(9.98), v.w, 0.12 * v.s);
    c.fillStyle = '#fdf8ea'; c.font = `800 ${0.8 * v.s}px "Avenir Next", "Helvetica Neue", sans-serif`; c.textBaseline = 'middle'; ['BAKERY', 'DRINKS', 'PANTRY', 'SNACKS'].forEach((t, i) => c.fillText(t, v.X(-11.5 + i * 6.6), v.Y(10.63)));
    P.panels(c, v, { w: 1.2, h: 1.2, y0: -1, y1: 9.4, line: 'rgba(90,110,108,.22)', hi: 'rgba(255,255,255,.3)', vary: 0.05 }); P.fill(m, mv, 1); P.band(m, mv, 9.9, 13, 0.6);
  },
};

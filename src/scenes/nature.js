import { STATIC, KINEMATIC } from '../physics/world.js';
import { rockVerts, boxVerts } from '../physics/geometry.js';
import { M, ground, hsl, mix, building } from './common.js';
import * as P from './paint.js';

export const avalanche = {
  id: 'avalanche', ja: '岩なだれ', en: 'Avalanche', view: { x0: -18, x1: 18, y0: -1, y1: 19 }, seed: 101,
  dja: '堰が外れ、約1,100個の岩が斜面を流れ落ちて山小屋に襲いかかります。舞い上がる雪煙は格子流体です。',
  den: 'The gate drops and about 1,100 boulders run down the slope towards a cabin. The powder cloud is the grid fluid.',
  tech: ['sat', 'grid', 'smoke'], env: { sun: [0.6, 0.55, 0.55], sunColor: [2.6, 2.3, 2.0], sky: [0.40, 0.52, 0.76], ground: [0.30, 0.34, 0.42], shaft: 0.2, dust: [0.90, 0.94, 1.0], exposure: 0.92, gas: { weight: 1.6, curl: 7, fade: [0.994, 0.96, 0.99] } }, fx: { hitDust: 0.6 },
  build(sim) {
    const w = sim.world({ substeps: 4, bounds: { x0: -24, y0: -4, x1: 24, y1: 28 }, cell: 0.75, maxBodies: 2600 }); const R = sim.rand;
    const pts = [[-24, 15.6], [-18, 14.6], [-13, 12.2], [-9.5, 9.2], [-6.5, 7.6], [-4.4, 7.1], [-2, 4.9], [1, 2.6], [4, 1.1], [7.5, 0.3], [12, 0], [24, 0]];
    const h = this.height = (x) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i], t = Math.max(0, (x - a) / (c - a)); return b + (d - b) * t; } return 0; };
    for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i]; w.addPoly(0, 0, [[a - 0.04, -4], [c + 0.04, -4], [c + 0.04, d], [a - 0.04, b]], { type: STATIC, friction: i > 6 ? 0.9 : 0.12, user: 'snow', vis: { mat: 12, color: [0.36, 0.34, 0.37], flag: 1, height: 0.7 } }); }
    sim.groundY = h; const dir = Math.atan2(9.2 - 12.2, 3.5), gate = w.addBox(-9.5, 13.4, 0.4, 9.2, { type: KINEMATIC, friction: 0, vis: { mat: 2, color: [0.45, 0.28, 0.17], height: 0.9 } });
    let n = 0; for (let k = 0; k < 90 && n < 1500; k++) for (let x = -17.6; x < -10.0 && n < 1500; x += 0.235) { const y = h(x) + 0.3 + k * 0.235; if (y > 20.5) continue; const r = 0.075 + R() ** 3 * 0.12; w.addPoly(x + (R() - 0.5) * 0.1, y, rockVerts(r, R, 6 + ((R() * 2) | 0)), M.rock({ friction: 0.3, vis: { color: mix([0.50, 0.47, 0.47], [0.66, 0.68, 0.74], R() ** 2), height: 0.45 + r } })); n++; }
    w.addBox(-18.4, 18, 0.5, 14, { type: STATIC, vis: null, friction: 0 }); w.vis[w.ns - 1] = null; sim.rocks = n;
    // 小屋（壊れる）と木
    const hut = [], bx = (x, y, a, b, col) => hut.push(w.addBox(x, y, a - 0.01, b - 0.01, M.wood({ vis: { color: col ?? [0.50, 0.29, 0.17], height: 0.6 } }))); const hx = 9.4, hy = h(9.4) + 0.02;
    for (let r = 0; r < 8; r++) { bx(hx - 1.15, hy + 0.16 + r * 0.3, 1.1, 0.3); bx(hx + 1.15, hy + 0.16 + r * 0.3, 1.1, 0.3); if (r > 5) bx(hx, hy + 0.16 + r * 0.3, 1.2, 0.3); } for (const s of [-1, 1]) hut.push(w.addPoly(hx, hy + 2.45, s < 0 ? [[-2.1, 0], [0, 0], [0, 1.4]] : [[0, 0], [2.1, 0], [0, 1.4]], M.wood({ vis: { mat: 12, flag: 1, color: [0.4, 0.2, 0.14], height: 0.75 } })));
    w.autoBond(hut, () => 70, 0.04); const base = 9; for (const b of hut.slice(0, 2)) w.addBond(base, b, w.x[b], hy, 50, 50); sim.lights.push({ x: hx, y: hy + 1.1, r: 1, g: 0.62, b: 0.28, i: 1.6, radius: 1.6, z: 0.8 });
    for (const x of [3.0, 5.6, 6.6, 12.6, 14.2, 15.4]) { const y = h(x), H = 2 + R() * 1.2, ids = [w.addBox(x, y + 0.4, 0.2, 0.86, M.wood({ vis: { color: [0.35, 0.22, 0.15] } }))]; for (let k = 0; k < 3; k++) { const q = H * 0.34 * (1 - k * 0.24); ids.push(w.addPoly(x, y + 0.85 + k * H * 0.27, [[-q, 0], [q, 0], [0, H * 0.42]], M.wood({ density: 0.3, cat: 2, mask: 1, vis: { mat: 12, flag: 1, color: [0.10, 0.27, 0.22], height: 0.5 + k * 0.05 } }))); w.addBond(ids[k], ids[k + 1], x, y + 0.85 + k * H * 0.27, 60, 60); } const gi = [...Array(11).keys()].find((i) => x <= pts[i + 1][0]); w.addBond(gi, ids[0], x, y, 90, 60); }
    sim.onStep((t, f) => { if (t > 1.6 && t < 3) w.vy[gate] = -9; else { w.vy[gate] = 0; if (t > 3) w.alive[gate] = 0; }
      if (f % 2 === 0) { let c = 0; for (let k = 0; k < 60 && c < 16; k++) { const i = (R() * w.nb) | 0; if (w.type[i] !== 2 || w.asleep[i] || w.user[i] !== 'rock') continue; const s = Math.hypot(w.vx[i], w.vy[i]); if (s > 2.5 && w.y[i] < h(w.x[i]) + 1.6) { c++; sim.puff(w.x[i], w.y[i], { r: 0.45 + s * 0.05, dust: 0.0095 * s, vx: w.vx[i] * 0.16, vy: w.vy[i] * 0.05 + 0.6 }); } } }
      if (f % 3 === 0 && sim.sparks.length < 260) sim.sparks.push({ x: -20 + R() * 40, y: 19.5, vx: -0.6 - R(), vy: -1 - R(), r: 0.5, g: 0.55, b: 0.65, size: 0.03 + R() * 0.03, life: 14, fade: 1, g_: 0, drag: 0, stretch: 0, bounce: 0 }); });
  },
  paint(c, v, m, mv) {
    P.sky(c, v, [[0, '#2f5f9c'], [0.5, '#8fb6d8'], [0.85, '#f1d9c3'], [1, '#f6d3b0']], 19, 2); P.glow(c, v, 15, 12, 15, 'rgba(255,226,180,.8)'); P.clouds(c, v, { seed: 6, n: 7, y0: 12, y1: 18, light: '255,250,245', dark: '140,165,200', size: 2.4, alpha: 0.1 });
    P.ridge(c, v, { seed: 5, y: 8.4, amp: 7.5, col: '#e9eff8', col2: '#8ea6c6' }); P.ridge(c, v, { seed: 11, y: 5.0, amp: 6, col: '#c4d3e6', col2: '#6f8bb0' }); const f = P.ridge(c, v, { seed: 14, y: 2.6, amp: 3.4, col: '#7f97b4', col2: '#59718f' }); P.trees(c, v, { seed: 3, base: f, n: 220, hMin: 0.6, hMax: 1.6, col: ['#33566a', '#3e6377', '#2b4a5f'] }); P.fill(m, mv, 0.05);
  },
};

export const water = {
  id: 'water', ja: '決壊と浮力', en: 'Dam break', view: { x0: -14, x1: 14, y0: -0.9, y1: 12.5 }, seed: 111,
  dja: '約4,000個の粒子が水です。水門が開くと波が木箱とアヒルを押し流します。浮力の式は使わず、水圧の反作用だけで浮きます。',
  den: 'Around 4,000 particles act as water. The gate opens and the surge carries crates and ducks. There is no buoyancy formula, only pressure pushing back.',
  tech: ['pbf', 'couple', 'surface'], env: { sun: [-0.42, 0.72, 0.6], sunColor: [2.5, 2.25, 1.8], sky: [0.42, 0.52, 0.60], ground: [0.22, 0.24, 0.24], shaft: 0.18, water: [0.10, 0.60, 0.72], level: 3.2, depth: 4.5 }, ballRadius: 0.45, ballDensity: 4,
  build(sim) {
    const w = sim.world({ substeps: 4, bounds: { x0: -18, y0: -3, x1: 18, y1: 22 }, cell: 0.8, maxBodies: 300, gravity: -9.81 }); const st = { type: STATIC, user: 'tile', friction: 0.6, vis: { mat: 1, color: [0.60, 0.57, 0.52], height: 0.85 } };
    ground(w, 0, { user: 'tile', vis: { mat: 1, color: [0.52, 0.50, 0.46], height: 0.85 } }); for (const s of [-1, 1]) w.addBox(s * 13.6, 5, 1.2, 10.4, st); w.addBox(9.6, -0.9, 5, 4.2, st);
    const f = sim.water({ world: w, box: { x0: -13.6, y0: 0, x1: 13, y1: 14 }, spacing: 0.135, density: 1, max: 5200, iterations: 3, substeps: 3 }); f.fill(-12.4, 0, -4.6, 9.4);
    const pad = w.addBox(-12.75, 4.5, 0.5, 9, { type: KINEMATIC, vis: { mat: 14, color: [0.85, 0.6, 0.3], height: 0.8 } }); const gate = w.addBox(-4.3, 5.2, 0.4, 10.4, { type: KINEMATIC, vis: { mat: 3, color: [0.62, 0.30, 0.18], height: 0.9 } });
    const crate = (x, y, s, d = 0.45) => w.addBox(x, y, s, s, M.wood({ density: d, vis: { color: [0.78, 0.55, 0.32], height: 0.7 } })); for (let i = 0; i < 3; i++) for (let k = 0; k < 3 - i; k++) crate(-0.8 + k * 1.02 + i * 0.5, 0.5 + i * 1.0, 0.98); 
    const duck = (x, y, s) => w.addBody({ x, y, density: 0.28, friction: 0.4, angularDamping: 1.2, user: 'duck', vis: { mat: 19, color: [1.0, 0.76, 0.08], height: 0.8 }, shapes: [{ r: s * 0.46, x: -0.1 * s, y: -0.24 * s, density: 1.8, vis: { kind: 6, hw: s, hh: s } }, { r: s * 0.36, x: 0.42 * s, y: 0.45 * s, density: 0.3, vis: null }, { r: s * 0.4, x: -0.48 * s, y: -0.16 * s, density: 1, vis: null }] });
    duck(3.6, 0.8, 0.85); duck(5.4, 0.7, 0.62); duck(8.4, 1.9, 0.62); w.addCircle(10.2, 1.8, 0.6, { density: 0.35, friction: 0.5, restitution: 0.3, user: 'ball', vis: { mat: 0, color: [0.88, 0.20, 0.16], height: 0.7 } }); w.addCircle(6.0, 0.4, 0.38, M.steel({ vis: { mat: 3, color: [0.7, 0.72, 0.76], height: 0.7 } })); w.addBox(2.6, 0.2, 2.4, 0.36, M.wood({ density: 0.5, vis: { color: [0.55, 0.34, 0.2] } }));
    sim.onStep((t) => { w.vy[gate] = t > 1.4 && t < 2.6 ? -11 : 0; if (t > 2.6) w.alive[gate] = 0; f.box.x0 = w.x[pad] + 0.25; const k = t - 8; if (k > 0) { const e = Math.min(1, k / 3); w.vx[pad] = e * 1.25 * Math.sin(k * 1.9) - (w.x[pad] + 12.45) * 0.6; } });
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#8fb0ab', '#55807f', [[-9, 12, 14, 'rgba(255,240,200,.55)']]); const s = 0.75; for (let y = Math.floor(v.y0 / s); y * s < v.y1; y++) for (let x = Math.floor(v.x0 / s); x * s < v.x1; x++) { const k = ((x * 7919) ^ (y * 104729)) & 15; c.fillStyle = k < 2 ? 'rgba(20,90,96,.35)' : k < 5 ? 'rgba(255,255,255,.13)' : 'rgba(0,40,40,.07)'; c.fillRect(v.X(x * s) + 1, v.Y(y * s + s) + 1, s * v.s - 2, s * v.s - 2); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(v.X(x * s) + 1, v.Y(y * s + s) + 1, s * v.s - 2, 2); }
    for (let i = 0; i < 4; i++) { const x = -10 + i * 6.4; c.save(); c.beginPath(); c.roundRect(v.X(x), v.Y(11.6), 3.6 * v.s, 3.6 * v.s, [1.8 * v.s, 1.8 * v.s, 0, 0]); c.fillStyle = '#e9e2cc'; c.fill(); c.beginPath(); c.roundRect(v.X(x + 0.2), v.Y(11.4), 3.2 * v.s, 3.3 * v.s, [1.6 * v.s, 1.6 * v.s, 0, 0]); const g = c.createLinearGradient(0, v.Y(11.4), 0, v.Y(8)); g.addColorStop(0, '#8ec5e2'); g.addColorStop(1, '#f7efd3'); c.fillStyle = g; c.fill(); c.fillStyle = '#e9e2cc'; c.fillRect(v.X(x + 1.74), v.Y(11.4), 0.12 * v.s, 3.3 * v.s); c.restore(); } P.fill(m, mv, 1);
  },
};

export const campfire = {
  id: 'campfire', ja: '焚き火と煙', en: 'Campfire', view: { x0: -13, x1: 13, y0: -1.2, y1: 13.5 }, seed: 121,
  dja: '炎と煙は毎フレーム解いている流れ場です。揺れる丸太が煙をかき分け、炎そのものが光源になって森を照らします。',
  den: 'Flame and smoke are a velocity field solved every frame. The swinging log parts the smoke, and the fire itself lights the forest.',
  tech: ['smoke', 'light', 'sdf'], env: { sun: [0.5, 0.6, 0.6], sunColor: [0.16, 0.22, 0.38], sky: [0.05, 0.075, 0.13], ground: [0.04, 0.035, 0.04], shaft: 0.02, smoke: [0.42, 0.40, 0.42], dust: [0.5, 0.45, 0.4], exposure: 1.25, vignette: 0.6, gas: { buoyancy: 17, smokeRise: 2.2, curl: 9, weight: 0, wind: [0.25, 0], fade: [0.99, 0.972, 0.9945] } }, ballRadius: 0.5,
  build(sim) {
    const w = sim.world({ substeps: 6, bounds: { x0: -20, y0: -3, x1: 20, y1: 22 }, maxBodies: 300 }); ground(w, 0, { vis: { mat: 12, color: [0.24, 0.20, 0.16], height: 0.5 } }); const R = sim.rand;
    for (let i = 0; i < 9; i++) { const a = i / 8 * Math.PI, x = Math.cos(a) * 1.9, y = 0.2 + Math.sin(a) * 0.05; if (Math.abs(x) > 1.1) w.addPoly(x * 1.05, y, [[-0.34, -0.2], [0.34, -0.2], [0.26, 0.16], [0, 0.26], [-0.28, 0.14]], M.rock({ type: STATIC })); }
    const log = (x, y, l, a, t = 0.34) => w.addBox(x, y, l, t, M.wood({ density: 0.8, a, friction: 0.9, vis: { color: [0.36, 0.22, 0.14], round: 0.14, height: 0.7 } })); log(-0.55, 0.62, 1.9, 0.75); log(0.55, 0.62, 1.9, -0.75); log(0, 0.2, 1.7, 0); log(0, 1.62, 1.1, 0.1, 0.26);
    log(-6.4, 0.35, 3.4, 0, 0.7); log(6.8, 0.35, 3, 0, 0.7); log(6.2, 1.0, 0.9, 0.0, 0.5); for (let i = 0; i < 5; i++) w.addBox(-6.9 + i * 0.36, 0.98, 0.3, 0.5, { density: 1, user: 'can', vis: { mat: 15, color: hsl(i * 0.17, 0.6, 0.5), round: 0.05 } });
    for (const s of [-1, 1]) sim.deco.push({ x: s * 4.2, y: 4.1, w: 0.26, h: 8.4, a: s * 0.05, mat: 2, color: [0.36, 0.23, 0.14], height: 0.4 }); sim.deco.push({ x: 0, y: 8.2, w: 9.2, h: 0.24, mat: 2, color: [0.38, 0.24, 0.15], height: 0.45 });
    const p = w.addBox(3.2, 5.0, 2.6, 0.42, M.wood({ density: 1.2, vis: { color: [0.55, 0.34, 0.2], round: 0.12, height: 0.7 } })); for (const s of [-1, 1]) w.addDistance(-1, p, s * 1.05, 8.2, 3.2 + s * 1.05, 5.2, { len: 3.6, vis: { w: 0.03, color: [0.5, 0.4, 0.28] } });
    const fire = { x: 0, y: 1.6, r: 1, g: 0.42, b: 0.13, i: 3, radius: 4.6, z: 0.9 }; sim.lights.push(fire, { x: 0, y: 3.4, r: 1, g: 0.36, b: 0.1, i: 2.4, radius: 3.6, z: 0.9 }); sim.lights.push({ x: -9.2, y: 3.0, r: 1, g: 0.62, b: 0.26, i: 1.7, radius: 1.8, z: 0.8 });
    sim.deco.push({ x: -9.2, y: 2.1, w: 0.12, h: 4.2, mat: 2, color: [0.3, 0.2, 0.13], height: 0.4 }); sim.front.push({ x: -9.2, y: 3.0, w: 0.5, h: 0.7, mat: 17, color: [1, 0.66, 0.3], emissive: 0.35, height: 0.5, round: 0.1 }, { x: -9.2, y: 3.45, w: 0.62, h: 0.14, mat: 3, color: [0.2, 0.2, 0.2], height: 0.6 }, { x: -9.2, y: 2.6, w: 0.62, h: 0.12, mat: 3, color: [0.2, 0.2, 0.2], height: 0.6 });
    sim.onStep((t, f) => { const k = 0.82 + 0.13 * Math.sin(t * 11) + 0.1 * Math.sin(t * 23.7 + 1) + 0.08 * R(); fire.i = 3.4 * k; fire.x = Math.sin(t * 5) * 0.12; sim.lights[1].i = 1.1 * k;
      for (let i = 0; i < 5; i++) sim.puff((i - 2) * 0.34 + (R() - 0.5) * 0.25, 0.95 + R() * 0.7 - Math.abs(i - 2) * 0.12, { r: 0.42 + R() * 0.16, temp: 0.115 * (1 - Math.abs(i - 2) * 0.18), smoke: 0.02, vy: 0.35, vx: (R() - 0.5) * 0.7 });
      if (f % 4 === 0) sim.spark((R() - 0.5) * 1.2, 1.4 + R(), 1, { dir: 1.57, spread: 1, v: 3.4, grav: 1.1, drag: 0.8, life: 2.6, size: 0.026, stretch: 0.02, r: 7, g: 2.4, b: 0.4 }); if (f % 40 === 0) { const x = (R() - 0.5) * 24; sim.spark(x, 0.6 + R() * 3, 1, { v: 0.5, grav: 0.05, drag: 0.1, life: 3, size: 0.04, stretch: 0, r: 0.7, g: 1.3, b: 0.2 }); } });
  },
  paint(c, v, m, mv) {
    P.sky(c, v, [[0, '#101c3a'], [0.6, '#27406a'], [1, '#4d6a86']], 13.5, 1); let s = 9; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 330; i++) { const y = 4 + R() * 12, a = R() ** 3; c.fillStyle = `rgba(230,240,255,${0.25 + a * 0.75})`; const q = 0.012 + a * 0.03; c.beginPath(); c.arc(v.X(v.x0 + R() * (v.x1 - v.x0)), v.Y(y), q * v.s, 0, 7); c.fill(); }
    P.glow(c, v, 8.8, 11, 3.4, 'rgba(210,226,255,.55)'); c.fillStyle = '#f3f6ff'; c.beginPath(); c.arc(v.X(8.8), v.Y(11), 0.62 * v.s, 0, 7); c.fill();
    P.ridge(c, v, { seed: 5, y: 4.6, amp: 3.6, col: '#2b436a', col2: '#35536f' }); for (const [n, h, col, sd] of [[60, 5.2, ['#1f3a50', '#234257'], 3], [44, 6.8, ['#16303d', '#193545'], 8], [18, 9.6, ['#0f222b', '#122830'], 15]]) P.trees(c, v, { seed: sd, base: -0.2, n, hMin: h * 0.6, hMax: h, col }); P.fill(m, mv, 0.75); P.band(m, mv, 8, 16, 0.2);
  },
};

export const cloth = {
  id: 'cloth', ja: '洗濯物と旗', en: 'Laundry and a flag', view: { x0: -14, x1: 14, y0: -1.1, y1: 13.2 }, seed: 131,
  dja: '夕方の屋上で布が風を受けます。球を投げると布がふくらみ、カッターで切ると裂けます。',
  den: 'Cloth catching the wind on a rooftop at dusk. Throw balls to make it billow, or cut it with the blade tool.',
  tech: ['xpbd', 'light', 'couple'], env: { sun: [0.62, 0.42, 0.62], sunColor: [3.0, 1.95, 1.25], sky: [0.42, 0.40, 0.60], ground: [0.28, 0.18, 0.18], shaft: 0.34, exposure: 0.95 }, ballRadius: 0.5, ballDensity: 1.2,
  build(sim) {
    const w = sim.world({ substeps: 4, bounds: { x0: -20, y0: -3, x1: 20, y1: 24 }, maxBodies: 300 }); ground(w, 0, { user: 'concrete', vis: { mat: 1, color: [0.52, 0.44, 0.42], height: 0.7 } }); const pole = { mat: 3, color: [0.55, 0.55, 0.6], height: 0.6 };
    for (const x of [-12.9, 3.9]) sim.deco.push({ x, y: 3.9, w: 0.2, h: 7.8, ...pole }); sim.deco.push({ x: 7.3, y: 6, w: 0.24, h: 12, ...pole }); sim.front.push({ x: 7.3, y: 12.1, w: 0.5, h: 0.5, kind: 1, mat: 14, color: [0.95, 0.7, 0.3], height: 0.8 }, { x: -4.5, y: 7.5, w: 17, h: 0.05, mat: 3, color: [0.3, 0.3, 0.32], height: 0.5 });
    const wind = { x: 2.6, z: 4.2, gust: 0.7 }, sheet = (x, W, H, o) => { sim.cloth({ world: w, x, y: 7.5, w: W, h: H, nx: Math.round(W * 6), ny: Math.round(H * 5), pins: (i, j) => j === 0 && i % 5 === 0, slack: 1.012, wind, phase: x, tear: 2.1, ...o }); for (let i = 0; i <= Math.round(W * 6); i += 5) sim.front.push({ x: x + (i / Math.round(W * 6)) * W, y: 7.5, w: 0.1, h: 0.32, mat: 2, color: [0.85, 0.62, 0.36], height: 0.7 }); };
    sheet(-12.3, 4.4, 4.7, { style: 1, color: [0.93, 0.90, 0.84], color2: [0.25, 0.44, 0.62] }); sheet(-7.3, 3.2, 3.5, { style: 4, color: [0.92, 0.70, 0.26], color2: [0.97, 0.94, 0.86] }); sheet(-3.6, 3.6, 5.0, { style: 3, color: [0.90, 0.86, 0.80], color2: [0.70, 0.18, 0.16] }); sheet(0.5, 2.8, 3.0, { style: 5, color: [0.22, 0.52, 0.48], color2: [0.90, 0.88, 0.80] });
    const fl = sim.cloth({ world: w, x: 7.45, y: 11.7, w: 5.6, h: 3.4, nx: 32, ny: 20, pins: (i) => i === 0, slack: 1, wind: { x: 13, z: 7, gust: 0.35 }, damping: 0.5, style: 2, color: [0.97, 0.95, 0.92], color2: [0.80, 0.10, 0.14], pointMass: 0.045, tear: 2.4 }); sim.flag = fl;
    for (let i = 0; i < 3; i++) w.addBox(9 + i * 1.12, 0.5, 1.1, 1, M.brick({ density: 1, vis: { mat: 2, color: [0.55, 0.36, 0.24] } })); w.addBox(10.1, 1.5, 1.1, 1, M.wood()); for (let i = 0; i < 4; i++) w.addCircle(-10 + i * 4.6, 0.6, 0.4, { density: 0.5, restitution: 0.5, user: 'ball', vis: { mat: 0, color: hsl(0.02 + i * 0.13, 0.75, 0.5), height: 0.7 } });
    sim.onStep((t) => { wind.x = 2.4 + 2.4 * Math.sin(t * 0.7); wind.z = 4 + 2.5 * Math.sin(t * 1.1 + 1); if (sim.frame % 210 === 100) { const b = w.addCircle(-14.5, 3 + sim.rand() * 2.5, 0.48, { density: 0.7, restitution: 0.55, vx: 9 + sim.rand() * 4, vy: 5, user: 'ball', vis: { mat: 9, color: hsl(sim.rand(), 0.7, 0.5), height: 0.7 } }); } });
  },
  paint(c, v, m, mv) {
    P.sky(c, v, [[0, '#48508c'], [0.4, '#a8738f'], [0.7, '#ec9a72'], [1, '#fbd08e']], 13, 1.5); P.glow(c, v, 12.5, 4.4, 14, 'rgba(255,220,150,.9)'); P.clouds(c, v, { seed: 21, n: 12, y0: 7, y1: 13, light: '255,196,160', dark: '120,84,130', size: 2.6, alpha: 0.13 });
    P.city(c, v, { seed: 13, hMin: 2, hMax: 6, col: '#a5717f', col2: '#e39c78', win: ['rgba(255,226,170,.5)'], winRate: 0.2 }); P.city(c, v, { seed: 17, hMin: 1.2, hMax: 3.6, col: '#5b4766', col2: '#8c5d6b', win: ['rgba(255,214,130,.95)', 'rgba(255,180,100,.8)'], winRate: 0.26, wMin: 1.6, wMax: 3.4 });
    c.fillStyle = '#4a3a4c'; c.fillRect(0, v.Y(1.05), v.w, 1.2 * v.s); c.fillStyle = 'rgba(255,190,140,.35)'; c.fillRect(0, v.Y(1.05), v.w, 0.05 * v.s); P.fill(m, mv, 0); P.band(m, mv, -3, 1.05, 1);
  },
};

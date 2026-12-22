import { STATIC, DYNAMIC } from '../physics/world.js';
import { M, ground, hsl } from './common.js';
import * as P from './paint.js';

export const rube = {
  id: 'rube', ja: 'からくり装置', en: 'Rube Goldberg machine', view: { x0: -16, x1: 16, y0: -0.8, y1: 17 }, seed: 91,
  dja: '球、ドミノ、水車、歯車、鎖のおもりと動きが伝わり、最後に色玉の扉が開きます。動力は重力だけです。',
  den: 'Ball, dominoes, paddle wheel, gears and a chained weight pass the motion along until the marble gate opens. Gravity does all the work.',
  tech: ['joint', 'warm', 'sdf'], env: { sun: [-0.45, 0.7, 0.6], sunColor: [2.7, 2.1, 1.45], sky: [0.34, 0.34, 0.42], ground: [0.28, 0.18, 0.13], shaft: 0.16, ao: 0.62 },
  build(sim) {
    const w = sim.world({ substeps: 8, bounds: { x0: -22, y0: -3, x1: 22, y1: 24 }, cell: 0.7, maxBodies: 700 }); ground(w, 0, { vis: { mat: 2, color: [0.34, 0.19, 0.12] } });
    const brass = (o = {}) => ({ type: STATIC, friction: 0.5, vis: { mat: 14, color: [0.92, 0.66, 0.30], height: 0.7 }, ...o }), wood = { type: STATIC, friction: 0.6, vis: { mat: 2, color: [0.44, 0.24, 0.14], height: 0.7 } }, teal = { mat: 0, color: [0.08, 0.40, 0.39], height: 0.4 };
    const ball = (x, y, r, color, o = {}) => w.addCircle(x, y, r, { density: 3, friction: 0.5, restitution: 0.1, user: 'ball', vis: { mat: 0, color, height: 0.75 }, ...o });
    // 1) 赤い球が坂を下る
    w.addSegment(-15.2, 15.6, -8.2, 13.75, 0.2, brass()); w.addSegment(-8.2, 13.75, -7.2, 13.6, 0.2, brass());
    const A = ball(-14.4, 15.9, 0.42, [0.80, 0.07, 0.07], { gravityScale: 0, density: 5 });
    // 2) ドミノ 12 枚
    w.addBox(-2.9, 13.45, 8.8, 0.24, wood); for (let i = 0; i < 12; i++) w.addBox(-6.3 + i * 0.62, 13.57 + 0.6, 0.2, 1.2, M.toy({ density: 0.9, asleep: true, vis: { mat: 5, color: [0.93, 0.88, 0.76], height: 0.62 } }));
    // 3) 青い球が水車に落ちる
    const Bb = ball(1.3, 13.57 + 0.36, 0.36, [0.10, 0.30, 0.70], { density: 2.5, asleep: true });
    const gx = 4.1, gy = 9.6, arms = []; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = (l, t) => [c * l - s * t, s * l + c * t]; arms.push({ poly: [q(0.3, -0.08), q(2.3, -0.08), q(2.3, 0.08), q(0.3, 0.08)] }); }
    const wheel = w.addBody({ x: gx, y: gy, shapes: [{ r: 0.45 }, ...arms], density: 0.5, friction: 0.6, user: 'wood', vis: { mat: 2, color: [0.66, 0.40, 0.21], height: 0.62 } }); w.addHinge(-1, wheel, gx, gy, { friction: 0.6 });
    w.addSegment(6.95, 13.4, 6.95, 9.4, 0.16, wood); w.addSegment(1.62, 13.1, 4.7, 12.45, 0.14, brass());
    // 4) 歯車列：水車 → 小 → 大（歯車拘束で回転比を伝える）
    const gear = (x, y, r, n, col) => { const g = w.addBody({ x, y, shapes: [{ r, vis: { kind: 5, hw: r, hh: r, extra: n } }], density: 0.5, mask: 0, cat: 2, user: 'brass', vis: { mat: 14, color: col, height: 0.45 } }); w.addHinge(-1, g, x, y, { friction: 0.2 }); return g; };
    const g1 = gear(gx, gy, 1.15, 14, [0.95, 0.70, 0.32]), g2 = gear(gx + 2.15, gy - 1.2, 1.4, 17, [0.80, 0.50, 0.30]), g3 = gear(gx + 4.75, gy - 0.9, 1.3, 16, [0.95, 0.70, 0.32]);
    w.addGear(wheel, g1, -1); w.addGear(g1, g2, 1.4 / 1.15); w.addGear(g2, g3, 1.3 / 1.4);
    // 5) 大歯車の腕が緑の球を棚から押し出す
    const ax = gx + 4.75, ay = gy - 0.9; const arm = w.addBody({ x: ax, y: ay, shapes: [{ poly: [[-0.1, 0], [0.1, 0], [0.1, 2.5], [-0.1, 2.5]] }, { r: 0.24, x: 0, y: 2.5 }], density: 0.3, friction: 0.4, user: 'brass', cat: 4, mask: 8, vis: { mat: 14, color: [0.95, 0.70, 0.32], height: 0.66 } }); w.addHinge(-1, arm, ax, ay); w.addGear(g3, arm, -1);
    w.addBox(10.6, 10.55, 1.6, 0.2, brass()); const C = ball(10.35, 11.05, 0.4, [0.10, 0.52, 0.26], { cat: 8 | 1, density: 5, asleep: true });
    // 6) 坂を折り返して下る
    w.addSegment(15.2, 13, 15.2, 6.4, 0.2, wood); w.addSegment(15.2, 7.4, 13.6, 6.0, 0.2, brass()); w.addSegment(13.6, 6.0, 1.2, 4.7, 0.2, brass());
    // 7) 7 連の鎖に吊った振り子のおもりを打つ
    const cx = -0.1, cy = 9.4; let prev = -1, px = cx, py = cy; for (let i = 0; i < 7; i++) { const y = cy - 0.27 - i * 0.54; const l = w.addBody({ x: cx, y, shapes: [{ poly: [[-0.07, -0.25], [0.07, -0.25], [0.07, 0.25], [-0.07, 0.25]], box: true }], density: 5, cat: 2, mask: 0, user: 'metal', angularDamping: 0.3, vis: { mat: 14, color: [0.90, 0.66, 0.34], round: 0.07, height: 0.55 } }); w.addHinge(prev, l, px, py); prev = l; py = y - 0.27; }
    const bob = w.addCircle(cx, py - 0.45, 0.55, { density: 3, friction: 0.4, restitution: 0.4, user: 'ball', vis: { mat: 14, color: [0.95, 0.72, 0.36], height: 0.8 } }); w.addHinge(prev, bob, cx, py);
    // 8) おもりがレバーを叩き、色玉の扉が開く
    const lever = w.addBox(-1.4, 5.2, 0.24, 2.6, { density: 1, friction: 0.5, user: 'wood', vis: { mat: 0, color: [0.80, 0.10, 0.09], height: 0.7 } }); w.addHinge(-1, lever, -1.4, 4.2, { friction: 1.2, lower: -0.05, upper: 1.4 });
    const door = w.addBox(-4.35, 5.55, 0.2, 1.7, { density: 0.8, friction: 0.3, user: 'wood', gravityScale: 0, vis: { mat: 14, color: [0.95, 0.7, 0.3], height: 0.72 } }); const lock = w.addBond(0, door, -4.35, 6.3); 
    w.addSegment(-13.4, 5.6, -4.3, 4.6, 0.2, brass()); w.addSegment(-13.4, 5.5, -13.4, 9.6, 0.2, wood); w.addBox(-4.35, 8.0, 0.24, 3.2, wood); 
    const mb = []; for (let r = 0; r < 9; r++) for (let k = 0; k < 17; k++) { const x = -12.9 + k * 0.48 + (r % 2) * 0.2; if (x < -4.8) mb.push(ball(x, 6.1 + r * 0.47, 0.2, hsl((k * 0.05 + r * 0.07) % 1, 0.75, 0.52), { density: 1.4, friction: 0.25, restitution: 0.25 })); }
    // 9) 受け皿と鐘
    w.addSegment(-15.4, 0, -15.4, 2.6, 0.24, wood); w.addSegment(4.4, 0, 4.9, 2.4, 0.24, wood); const bell = w.addBody({ x: -1.2, y: 1.6, shapes: [{ r: 0.42 }], type: STATIC, restitution: 0.5, vis: { mat: 14, color: [1, 0.75, 0.35], height: 0.8 } });
    for (const [x, y, h] of [[-15.0, 7.7, 15.4], [-7.4, 6.6, 13.2], [13.4, 2.9, 5.8], [6.9, 6.2, 12.4]]) sim.deco.push({ x, y, w: 0.42, h, ...teal });
    sim.stage = 0; sim.start = A; let opened = false;
    sim.onStep((t) => {
      if (t > 1 && !sim.go) { sim.go = 1; w.gs[A] = 1; w.wake(A); }
      const st = [w.x[A] > -7.6, w.y[Bb] < 13, Math.abs(w.a[wheel]) > 0.25, w.y[C] < 10, w.x[C] < 1.6 && w.y[C] < 7, Math.abs(w.a[lever]) > 0.18]; st.forEach((q, i) => { if (q && sim.stage <= i) sim.stage = i + 1; });
      if (!opened && w.a[lever] > 0.18) { opened = true; w.breakBond(lock, false); w.gs[door] = -0.6; w.vy[door] = 7; w.mask[door] = 0; sim.spark(-4.35, 5.5, 40, { v: 7 }); sim.flash(-4.35, 5.5, { i: 16 }); }
      for (const h of w.events.hits) if ((h.A === bell || h.B === bell) && h.v > 2) sim.spark(h.x, h.y, 2, { v: 3 });
    });
  },
  paint(c, v, m, mv) {
    P.wall(c, v, '#5d2f22', '#371b16', [[-7, 14, 15, 'rgba(255,190,110,.42)']]); const s = 2.4; for (let y = -1; y * s < v.y1 + 2; y++) for (let x = Math.floor(v.x0 / s) - 1; x * s < v.x1; x++) { const X = v.X(x * s), Y = v.Y(y * s + s), W = s * v.s; const k = ((x * 73856093) ^ (y * 19349663)) & 7; c.fillStyle = `rgba(0,0,0,${0.05 + k * 0.018})`; c.fillRect(X, Y, W, W); c.strokeStyle = 'rgba(20,6,4,.6)'; c.lineWidth = 0.05 * v.s; c.strokeRect(X + 0.1 * v.s, Y + 0.1 * v.s, W - 0.2 * v.s, W - 0.2 * v.s); c.strokeStyle = 'rgba(255,200,150,.10)'; c.strokeRect(X + 0.16 * v.s, Y + 0.16 * v.s, W - 0.32 * v.s, W - 0.32 * v.s); c.fillStyle = '#17494a'; c.fillRect(X + W * 0.36, Y + W * 0.42, W * 0.28, W * 0.1); c.beginPath(); c.arc(X + W / 2, Y + W * 0.56, W * 0.055, 0, 7); c.fillStyle = '#d99a3e'; c.fill(); }
    P.fill(m, mv, 1);
  },
};

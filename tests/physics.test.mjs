import test from 'node:test';
import assert from 'node:assert/strict';
import { World, STATIC, KINEMATIC } from '../src/physics/world.js';
import { Fluid } from '../src/physics/fluid.js';
import { Cloth } from '../src/physics/cloth.js';
import { shatterBox, polyMass, rng } from '../src/physics/geometry.js';

const ground = (w) => w.addBox(0, -0.5, 60, 1, { type: STATIC });
const run = (w, n) => { for (let i = 0; i < n; i++) w.step(); };

test('自由落下が解析解と一致する', () => {
  const w = new World(); const b = w.addCircle(0, 30, 0.5);
  run(w, 60);
  assert.ok(Math.abs(w.y[b] - (30 - 0.5 * 9.81)) < 0.05, `y=${w.y[b]}`);
});
test('20 段の積み木が崩れず、沈み込まず、眠る', () => {
  const w = new World(); ground(w); const ids = [];
  for (let i = 0; i < 20; i++) ids.push(w.addBox(0, 0.25 + i * 0.5, 0.8, 0.5));
  run(w, 600);
  const top = ids.at(-1);
  assert.ok(Math.abs(w.x[top]) < 0.06, `x=${w.x[top]}`); assert.ok(w.y[top] > 9.6, `y=${w.y[top]}`); assert.equal(w.stats.awake, 0);
});
test('摩擦角：tanθ < μ なら止まり、tanθ > μ なら滑る', () => {
  for (const [mu, slides] of [[0.7, false], [0.3, true]]) {
    const w = new World(), a = Math.atan(0.5); w.addBox(0, 0, 40, 1, { type: STATIC, a, friction: mu });
    const b = w.addBox(-Math.sin(a) * 0.75, Math.cos(a) * 0.75, 0.5, 0.5, { a, friction: mu }), x0 = w.x[b];
    run(w, 60); assert.equal(Math.abs(w.x[b] - x0) > 0.2, slides, `mu=${mu} dx=${w.x[b] - x0}`);
  }
});
test('反発係数 0.8 の球が約 0.64 倍の高さまで跳ねる', () => {
  const w = new World(); ground(w); const b = w.addCircle(0, 4.5, 0.5, { restitution: 0.8 });
  let hit = false, peak = 0; for (let i = 0; i < 200; i++) { w.step(); if (w.vy[b] > 0) hit = true; if (hit) peak = Math.max(peak, w.y[b] - 0.5); if (hit && w.vy[b] < 0) break; }
  assert.ok(Math.abs(peak / 4 - 0.64) < 0.06, `ratio=${peak / 4}`);
});
test('結合は弱い荷重に耐え、過負荷で壊れる', () => {
  for (const [str, breaks] of [[50, false], [5, true]]) {
    const w = new World(); const a = w.addBox(0, 5, 1, 1, { type: STATIC }), b = w.addBox(1, 5, 1, 1);
    w.addBond(a, b, 0.5, 5, str, str); run(w, 60); assert.equal(w.broken > 0, breaks);
  }
});
test('振り子の長さが保たれる', () => {
  const w = new World(); const b = w.addCircle(4, 10, 0.4); w.addDistance(-1, b, 0, 10, 4, 10); run(w, 300);
  assert.ok(Math.abs(Math.hypot(w.x[b], w.y[b] - 10) - 4) < 0.03);
});
test('ボロノイ片の面積の合計が元の矩形と一致する', () => {
  const c = shatterBox(4, 2, 20, rng(3)); const a = c.reduce((s, p) => s + polyMass(p).area, 0);
  assert.ok(a > 7.6 && a <= 8.001, `area=${a}`);
});
test('水：軽い箱は浮き、重い箱は沈む', () => {
  const w = new World({ bounds: { x0: -5, y0: -2, x1: 5, y1: 12 } });
  w.addBox(0, -0.5, 8, 1, { type: STATIC }); w.addBox(-3.25, 3, 0.5, 8, { type: STATIC }); w.addBox(3.25, 3, 0.5, 8, { type: STATIC });
  const f = new Fluid({ world: w, box: { x0: -3, y0: 0, x1: 3, y1: 9 }, spacing: 0.12 }); f.fill(-3, 0, 3, 2.5);
  const l = w.addBox(-1.5, 3.2, 0.9, 0.9, { density: 400 }), h = w.addBox(1.5, 3.2, 0.9, 0.9, { density: 2500 });
  for (let i = 0; i < 600; i++) { w.step(); f.step(1 / 60); }
  const level = Math.max(...Array.from(f.y.slice(0, f.n)).sort((a, b) => a - b).slice(0, (f.n * 0.97) | 0));

  assert.ok(w.y[l] > level - 0.45 && w.y[l] < level + 0.5); assert.ok(w.y[h] < level / 2, `heavy=${w.y[h]} level=${level}`);
});
test('水：深い水柱が圧縮の反動で噴き上がらない', () => {
  const w = new World(), f = new Fluid({ world: w, box: { x0: -4, y0: 0, x1: 0, y1: 14 }, spacing: 0.135 }); f.fill(-4, 0, 0, 9.4);
  let top = 0, rho = 0; for (let i = 0; i < 150; i++) { f.step(1 / 60); top = Math.max(top, Array.from(f.y.slice(0, f.n)).sort((a, b) => a - b)[(f.n * 0.98) | 0]); for (let k = 0; k < f.n; k++) rho = Math.max(rho, f.rho[k]); }
  assert.ok(top < 9.7, `top=${top}`); assert.ok(rho < 1.4, `rho=${rho}`);
});
test('布：伸びすぎず、発散しない', () => {
  const w = new World(); const c = new Cloth({ world: w, x: 0, y: 5, w: 3, h: 3, nx: 20, ny: 20, pins: (i, j) => j === 0, wind: { x: 3, z: 3, gust: 0.5 } });
  for (let i = 0; i < 600; i++) c.step(1 / 60, i / 60);
  const lo = Math.min(...c.y); assert.ok(lo > 1.4 && lo < 3.2, `lo=${lo}`); assert.equal(c.torn, 0);
});
test('布：切り離した布が糸を引かない（伸び切った面が残らない）', () => {
  const w = new World(); const c = new Cloth({ world: w, x: 0, y: 5, w: 3, h: 3, nx: 20, ny: 20, pins: (i, j) => j === 0, wind: { x: 3, z: 3, gust: 0.5 } });
  for (let i = 0; i < 30; i++) c.step(1 / 60, i / 60);
  assert.ok(c.slice(-1, 3.52, 4, 3.47) > 20);
  for (let i = 30; i < 90; i++) c.step(1 / 60, i / 60);
  assert.ok(Math.min(...c.y) < -1, '下半分が落ちていない'); // つながったままなら下端は 1.4 以上。空気抵抗があるので自由落下（-2.9）には届かない
  let worst = 0; for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) if (c.quad[j * 20 + i]) { const a = j * 21 + i, b = a + 22; worst = Math.max(worst, Math.hypot(c.x[a] - c.x[b], c.y[a] - c.y[b], c.z[a] - c.z[b])); }
  assert.ok(worst < 0.15 * Math.SQRT2 * 2, `worst=${worst}`);
});
test('同じ初期条件なら結果が完全に一致する（決定性）', () => {
  const go = () => { const w = new World(); ground(w); const r = rng(1); for (let i = 0; i < 100; i++) w.addBox(r() * 4, 1 + i * 0.3, 0.4, 0.3, { a: r() }); run(w, 200); return Array.from(w.x.slice(0, w.nb)).concat(Array.from(w.y.slice(0, w.nb))); };
  assert.deepEqual(go(), go());
});

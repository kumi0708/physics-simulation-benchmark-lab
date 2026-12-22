// シミュレーション全体のまとめ役。
// 剛体・水・布を進め、破断や衝突のイベントを粉塵・火花・破片に変換する。描画には依存しない。
import { World, DYNAMIC } from './physics/world.js';
import { Fluid } from './physics/fluid.js';
import { Cloth } from './physics/cloth.js';
import { rng } from './physics/geometry.js';

export class Sim {
  constructor(scene, options = {}) {
    this.scene = scene; this.options = options; this.rand = rng(scene.seed ?? 7);
    this.worlds = []; this.cloths = []; this.fluid = null;
    this.deco = []; this.front = []; this.chips = []; this.sparks = []; this.splats = []; this.lights = []; this.flashes = []; this.labels = [];
    this.time = 0; this.frame = 0; this.shake = [0, 0]; this.trauma = 0; this.updates = []; this.overlay = null; this.drag = null; this.counters = {};
    this.env = { sun: [-0.5, 0.7, 0.6], sunColor: [2.2, 2, 1.7], sky: [0.35, 0.42, 0.55], ground: [0.2, 0.17, 0.15], shaft: 0.1, exposure: 1, ...scene.env };
    this.groundY = () => 0;
    scene.build(this);
  }
  world(o = {}) { const w = new World({ substeps: this.options.substeps ?? 4, ...o }); this.worlds.push(w); return w; }
  water(o) { return (this.fluid = new Fluid(o)); }
  cloth(o) { const c = new Cloth(o); this.cloths.push(c); return c; }
  onStep(f) { this.updates.push(f); }

  // ---------------------------------------------------------------- エフェクト
  puff(x, y, o = {}) { if (this.splats.length < 1100) this.splats.push({ x, y, r: 0.4, vx: 0, vy: 0, dust: 0, temp: 0, smoke: 0, ...o }); }
  flash(x, y, o = {}) { this.flashes.push({ x, y, r: 1, g: 0.6, b: 0.25, i: 9, radius: 2.5, life: 0.25, max: 0.25, z: 1, ...o }); if (this.flashes.length > 6) this.flashes.shift(); }
  spark(x, y, n, o = {}) {
    const R = this.rand; for (let i = 0; i < n && this.sparks.length < 2500; i++) { const a = o.dir !== undefined ? o.dir + (R() - 0.5) * (o.spread ?? 1) : R() * 6.283, v = (o.v ?? 6) * (0.3 + R()), l = (o.life ?? 0.7) * (0.4 + R() * 0.9);
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: (o.r ?? 6), g: (o.g ?? 2.6), b: (o.b ?? 0.6), size: (o.size ?? 0.035), life: l, fade: l * 0.7, g_: o.grav ?? -9.8, drag: o.drag ?? 0.6, stretch: o.stretch ?? 0.03, bounce: o.bounce ?? 0.3 }); }
  }
  chip(x, y, n, o = {}) {
    const R = this.rand; for (let i = 0; i < n; i++) { if (this.chips.length > 1600) this.chips.shift(); const a = R() * 6.283, v = (o.v ?? 3) * R();
      this.chips.push({ x: x + (R() - 0.5) * 0.2, y: y + (R() - 0.5) * 0.2, vx: Math.cos(a) * v + (o.vx ?? 0), vy: Math.sin(a) * v + 1, a: R() * 6, w: (R() - 0.5) * 20, r: (o.size ?? 0.06) * (0.4 + R()), k: 0.4 + R() * 0.6, color: o.color ?? [0.6, 0.56, 0.5], mat: o.mat ?? 1, seed: R(), life: 12 }); }
  }
  /** 割れた窓ガラスは荷重を支えないので、剛体を消して破片の粒子に置き換える */
  shatter(w, i) { this.chip(w.x[i], w.y[i], 5, { size: 0.09, color: [0.62, 0.80, 0.88], mat: 4, vx: w.vx[i], v: 2.5 }); w.kill(i); }
  bump(v) { this.trauma = Math.min(1, this.trauma + v); }
  allLights() { return [...this.flashes.map((f) => ({ ...f, i: f.i * (f.life / f.max) ** 2 })), ...this.lights.filter((l) => l.i > 0)]; }

  // ---------------------------------------------------------------- 1/60 秒進める
  step() {
    const dt = 1 / 60; this.splats.length = 0; this.time += dt; this.frame++;
    for (const f of this.updates) f(this.time, this.frame);
    for (const w of this.worlds) { w.step(dt); this.react(w); }
    if (this.fluid) this.fluid.step(dt);
    for (const c of this.cloths) { c.step(dt, this.time); for (const [x, y] of c.events) this.spark(x, y, 1, { v: 1.2, r: c.color[0] * 0.7, g: c.color[1] * 0.7, b: c.color[2] * 0.7, size: 0.03, life: 1.6, drag: 3, grav: -2, stretch: 0 }); c.events.length = 0; }
    this.particles(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.6); const k = this.trauma ** 2 * 0.22; this.shake[0] = Math.sin(this.time * 71) * k; this.shake[1] = Math.sin(this.time * 93 + 2) * k;
  }
  /** 破断・衝突イベント → 粉塵、破片、火花 */
  react(w) {
    const P = this.scene.fx ?? {}; let budget = 26;
    for (const b of w.events.breaks) {
      const m = w.user[b.A] ?? w.user[b.B] ?? '';
      if (P.onBreak) P.onBreak(this, w, b, m);
      if (m === 'glass') { this.spark(b.x, b.y, 3, { v: 3, r: 0.8, g: 1.1, b: 1.3, size: 0.02, life: 0.8, stretch: 0.01 }); this.chip(b.x, b.y, 1, { size: 0.05, color: [0.65, 0.82, 0.88], mat: 4 }); const g = m === 'glass' ? b.A : b.B; if (w.alive[g]) this.shatter(w, g); }
      else if (w.user[b.B] === 'glass' && w.alive[b.B]) this.shatter(w, b.B);
      else if (m === 'wood') { this.chip(b.x, b.y, 2, { size: 0.07, color: [0.62, 0.42, 0.24], mat: 2, v: 3 }); if (budget-- > 0) this.puff(b.x, b.y, { r: 0.35, dust: 0.05 }); }
      else if (budget-- > 0) { const R = this.rand; this.puff(b.x, b.y, { r: 0.5 + R() * 0.5, dust: (P.dust ?? 0.3), vx: (R() - 0.5) * 2, vy: (R() - 0.3) * 1.5 }); this.chip(b.x, b.y, 2, { color: m === 'brick' ? [0.62, 0.3, 0.2] : [0.62, 0.59, 0.54] }); }
    }
    let n = 0; for (const h of w.events.hits) {
      if (P.onHit) P.onHit(this, w, h);
      const ma = w.user[h.A], mb = w.user[h.B], metal = (ma === 'metal') + (mb === 'metal');
      if (h.v > 5 && metal && n < 8) { this.spark(h.x, h.y, metal === 2 ? 8 : 3, { v: h.v * 0.5 }); n++; }
      const dusty = ma === 'concrete' || mb === 'concrete' || ma === 'brick' || mb === 'brick' || ma === 'rock' || mb === 'rock';
      if (dusty && h.v > 2.6 && budget-- > 0) { this.puff(h.x, h.y, { r: 0.35 + Math.min(0.9, h.v * 0.06), dust: Math.min(0.5, h.v * 0.028) * (P.hitDust ?? 1), vx: (this.rand() - 0.5) * h.v * 0.5, vy: h.v * 0.08 }); if (this.rand() < 0.3) this.chip(h.x, h.y, 1, { v: h.v * 0.4 }); }
      if (h.p > 60 && h.v > 6) this.bump(Math.min(0.25, h.p * 0.0008));
    }
  }
  particles(dt) {
    let k = 0; for (const s of this.sparks) { s.life -= dt; if (s.life <= 0) continue; s.vy += s.g_ * dt; const d = Math.exp(-s.drag * dt); s.vx *= d; s.vy *= d; s.x += s.vx * dt; s.y += s.vy * dt; const g = this.groundY(s.x) + 0.02; if (s.y < g && s.g_ < 0) { s.y = g; s.vy *= -s.bounce; s.vx *= 0.7; } this.sparks[k++] = s; } this.sparks.length = k;
    k = 0; for (const c of this.chips) { c.life -= dt; if (c.life <= 0) continue; if (!c.rest) { c.vy -= 9.81 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.w * dt; const g = this.groundY(c.x) + c.r * c.k; if (c.y < g) { c.y = g; if (Math.abs(c.vy) < 0.8) c.rest = true; c.vy *= -0.3; c.vx *= 0.6; c.w *= 0.5; } } this.chips[k++] = c; } this.chips.length = k;
    k = 0; for (const f of this.flashes) { f.life -= dt; if (f.life > 0) this.flashes[k++] = f; } this.flashes.length = k;
  }

  // ---------------------------------------------------------------- 操作
  pointer(kind, tool, x, y) {
    if (kind === 'down') {
      this.last = [x, y];
      if (tool === 'blast') { for (const w of this.worlds) w.blast(x, y, 3.4, 13); this.fluid?.blast(x, y, 2.6, 9); for (const c of this.cloths) c.blast(x, y, 3, 14); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; this.puff(x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, { r: 0.8, dust: 0.25, temp: 0.8, smoke: 0.12, vx: Math.cos(a) * 7, vy: Math.sin(a) * 7 }); } this.flash(x, y, { i: 12, radius: 4 }); this.spark(x, y, 50, { v: 11 }); this.bump(0.6); return; }
      if (tool === 'ball') { const w = this.worldAt(x); w.addCircle(x, y, this.scene.ballRadius ?? 0.45, { density: this.scene.ballDensity ?? 6, friction: 0.5, restitution: 0.15, user: 'metal', vy: -2, vis: { mat: 13, color: [0.12, 0.12, 0.14], height: 0.8 } }); return; }
      if (tool === 'cut') return;
      for (const w of this.worlds) { const b = w.pick(x, y); if (b >= 0) { this.drag = { w, j: w.addDrag(b, x, y, w.mass[b] * 900) }; w.wake(b); return; } }
      for (const c of this.cloths) { let bi = -1, bd = 0.4; for (let i = 0; i < c.n; i++) { const d = Math.hypot(c.x[i] - x, c.y[i] - y); if (d < bd && c.im[i]) { bd = d; bi = i; } } if (bi >= 0) { this.drag = { c, i: bi, im: c.im[bi] }; c.im[bi] = 0; return; } }
    } else if (kind === 'move') {
      if (tool === 'cut' && this.last) { let n = 0; for (const c of this.cloths) n += c.slice(this.last[0], this.last[1], x, y); for (const w of this.worlds) for (const b of w.bonds) if (b.on) { const [bx, by] = w.worldPoint(b.A, b.ax, b.ay); if (Math.hypot(bx - x, by - y) < 0.35) w.breakBond(b); } this.last = [x, y]; }
      if (this.drag?.j) { this.drag.j.tx = x; this.drag.j.ty = y; } else if (this.drag?.c) { this.drag.c.x[this.drag.i] = x; this.drag.c.y[this.drag.i] = y; }
    } else { if (this.drag?.j) { this.drag.j.on = false; this.drag.w.joints = this.drag.w.joints.filter((j) => j.on); } else if (this.drag?.c) this.drag.c.im[this.drag.i] = this.drag.im; this.drag = null; this.last = null; }
  }
  worldAt(x) { return this.worlds.find((w) => w.range && x >= w.range[0] && x < w.range[1]) ?? this.worlds[0]; }
  stats() {
    const s = { bodies: 0, awake: 0, contacts: 0, bonds: 0, broken: 0, ms: 0, broad: 0, narrow: 0, solve: 0, particles: this.fluid?.n ?? 0, clothNodes: 0 };
    for (const w of this.worlds) { const q = w.stats; s.bodies += q.bodies; s.awake += q.awake; s.contacts += q.contacts; s.broad += q.broad; s.narrow += q.narrow; s.solve += q.solve; s.broken += w.broken; for (const b of w.bonds) if (b.on) s.bonds++; }
    s.fluid = this.fluid?.ms ?? 0; s.cloth = 0; for (const c of this.cloths) { s.cloth += c.ms; s.clothNodes += c.n; } s.ms = s.broad + s.narrow + s.solve + s.fluid + s.cloth; return s;
  }
}
export { DYNAMIC };

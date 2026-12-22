// WebGL2 レンダラー。3D ライブラリは使わず、
// 「2D の G バッファ → 距離場 → 2D ライティング → 流体合成 → ブルーム」を順に描く。
import * as SH from './shaders.js';

const F = 36; // 1 インスタンスあたりの float 数
export const PASSES = ['final', 'albedo', 'normal', 'sdf', 'shadow', 'light', 'smoke', 'velocity', 'water'];

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('WebGL2 / EXT_color_buffer_float に対応したブラウザが必要です');
    this.canvas = canvas; this.pass = 0; this.quality = 1;
    const P = (v, f) => this.program(v, f);
    this.p = {
      body: P(SH.BODY_VS, SH.BODY_FS), obst: P(SH.BODY_VS, SH.OBST_FS), cloth: P(SH.CLOTH_VS, SH.CLOTH_FS),
      seed: P(SH.FULL, SH.SEED_FS), jfa: P(SH.FULL, SH.JFA_FS), dist: P(SH.FULL, SH.DIST_FS),
      light: P(SH.FULL, SH.LIGHT_FS), shaft: P(SH.FULL, SH.SHAFT_FS), drop: P(SH.DROP_VS, SH.DROP_FS), water: P(SH.FULL, SH.WATER_FS),
      smoke: P(SH.FULL, SH.SMOKE_FS), spark: P(SH.SPARK_VS, SH.SPARK_FS), splat: P(SH.SPLAT_VS, SH.SPLAT_FS),
      down: P(SH.FULL, SH.DOWN_FS), up: P(SH.FULL, SH.UP_FS), final: P(SH.FULL, SH.FINAL_FS),
      advect: P(SH.FULL, SH.S.advect), force: P(SH.FULL, SH.S.force), div: P(SH.FULL, SH.S.div), jacobi: P(SH.FULL, SH.S.jacobi), grad: P(SH.FULL, SH.S.grad),
    };
    this.empty = gl.createVertexArray();
    this.inst = new Float32Array(9000 * F); this.count = 0;
    this.bodyVao = this.instanced([4, 4, 4, 4, 4, 4, 4, 4, 4]);
    this.dropVao = this.instanced([4]); this.dropData = new Float32Array(8000 * 4);
    this.sparkVao = this.instanced([4, 4]); this.sparkData = new Float32Array(9000 * 8);
    this.splatVao = this.instanced([4, 4]); this.splatData = new Float32Array(1200 * 8);
    this.clothVao = this.plain([2, 3, 2, 4, 4]);
    this.back = this.tex(); this.recv = this.tex();
    this.view = { cx: 0, cy: 0, hw: 16, hh: 9 }; this.t = {}; this.smokeActive = 0;
  }

  // ---------------------------------------------------------------- GL ヘルパー
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) + '\n' + s.split('\n').map((l, i) => i + 1 + ': ' + l).slice(0, 12).join('\n'));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = { l: gl.getUniformLocation(p, a.name), t: a.type }; }
    return { p, u };
  }
  instanced(sizes) { return this.attribs(sizes, 1); }
  plain(sizes) { return this.attribs(sizes, 0); }
  attribs(sizes, div) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer(), st = sizes.reduce((a, b) => a + b) * 4;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); let o = 0;
    sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(i, div); o += n * 4; });
    return { vao, buf };
  }
  upload(v, data, n) { const gl = this.gl; gl.bindVertexArray(v.vao); gl.bindBuffer(gl.ARRAY_BUFFER, v.buf); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n), gl.STREAM_DRAW); }
  tex() { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  target(w, h, fmts, linear = true) {
    const gl = this.gl, fb = gl.createFramebuffer(), tex = []; gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    fmts.forEach((f, i) => { const t = this.tex(); if (!linear) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); } gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); tex.push(t); });
    gl.drawBuffers(fmts.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { fb, tex, w, h };
  }
  pair(...a) { return { a: this.target(...a), b: this.target(...a), swap() { const t = this.a; this.a = this.b; this.b = t; } }; }
  free(t) { if (!t) return; for (const q of t.a ? [t.a, t.b] : [t]) { q.tex.forEach((x) => this.gl.deleteTexture(x)); this.gl.deleteFramebuffer(q.fb); } }
  /** プログラムを選び、uniform とテクスチャをまとめて設定する */
  use(p, u = {}) {
    const gl = this.gl; gl.useProgram(p.p); let unit = 0;
    for (const k in u) {
      const q = p.u[k], v = u[k]; if (!q || v === undefined) continue;
      switch (q.t) {
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(q.l, unit++); break;
        case gl.INT: gl.uniform1i(q.l, v); break; case gl.FLOAT: gl.uniform1f(q.l, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(q.l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(q.l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(q.l, v); break;
      }
    }
  }
  into(t) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : this.w, t ? t.h : this.h); }
  quad(t, p, u) { this.into(t); this.use(p, u); this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  // ---------------------------------------------------------------- サイズと背景
  resize(cssW, cssH, dpr, sceneView, pad = { l: 0, r: 0, t: 0, b: 0 }) {
    const gl = this.gl; let s = dpr * this.quality; s = Math.min(s, Math.sqrt(2.6e6 * this.quality / (cssW * cssH)));
    const w = Math.max(320, Math.round(cssW * s / 2) * 2), h = Math.max(200, Math.round(cssH * s / 2) * 2);
    // シーンの見せたい範囲を、UI の余白を除いた領域に収める
    const vw = sceneView.x1 - sceneView.x0, vh = sceneView.y1 - sceneView.y0, aw = cssW - pad.l - pad.r, ah = cssH - pad.t - pad.b;
    const mpp = Math.max(vw / aw, vh / ah); // 1 CSS px あたりのメートル
    const v = this.view; v.hw = cssW * mpp / 2; v.hh = cssH * mpp / 2;
    v.cx = (sceneView.x0 + sceneView.x1) / 2 + (pad.r - pad.l) / 2 * mpp; v.cy = (sceneView.y0 + sceneView.y1) / 2 + (pad.t - pad.b) / 2 * mpp;
    if (sceneView.floor && v.cy - v.hh < sceneView.floor) v.cy = v.hh + sceneView.floor;
    if (w !== this.w || h !== this.h) {
      this.canvas.width = this.w = w; this.canvas.height = this.h = h; for (const k in this.t) this.free(this.t[k]);
      const hw = w >> 1, hh = h >> 1, sw = Math.round(Math.sqrt(170000 * w / h) / 2) * 2, sh = Math.round(sw * h / w / 2) * 2, H4 = gl.RGBA16F;
      this.t = { g: this.target(w, h, [gl.RGBA8, gl.RGBA8, gl.RGBA8]), jfa: this.pair(hw, hh, [gl.RG16F], false), sdf: this.target(hw, hh, [gl.R16F]), hdr: this.pair(w, h, [H4]), half: this.target(hw, hh, [H4]), wat: this.target(hw, hh, [gl.RG16F]),
        vel: this.pair(sw, sh, [gl.RG16F]), den: this.pair(sw, sh, [H4]), prs: this.pair(sw, sh, [gl.R16F], false), dv: this.target(sw, sh, [gl.R16F], false), obs: this.target(sw, sh, [H4], false) };
      let bw = hw, bh = hh; this.nb = 0; for (let i = 0; i < 6 && bw > 8 && bh > 8; i++) { this.t['b' + i] = this.target(bw, bh, [gl.R11F_G11F_B10F]); bw >>= 1; bh >>= 1; this.nb++; }
    }
    this.clearSmoke();
  }
  clearSmoke() { const gl = this.gl; for (const k of ['vel', 'den', 'prs']) for (const s of ['a', 'b']) { this.into(this.t[k][s]); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } this.smokeActive = 0; }
  /** Canvas2D で描いた背景画と「影を受ける度合い」のマスクを転送 */
  setBackdrop(paint) {
    const gl = this.gl, mk = (s) => { const c = document.createElement('canvas'); c.width = Math.round(this.w * s); c.height = Math.round(this.h * s); return c; };
    const c = mk(1), m = mk(0.5), v = this.view;
    const info = (cv) => { const s = cv.width / (v.hw * 2); return { w: cv.width, h: cv.height, s, x0: v.cx - v.hw, x1: v.cx + v.hw, y0: v.cy - v.hh, y1: v.cy + v.hh, X: (x) => (x - v.cx + v.hw) * s, Y: (y) => (v.cy + v.hh - y) * s }; };
    paint(c.getContext('2d'), info(c), m.getContext('2d'), info(m));
    for (const [t, s] of [[this.back, c], [this.recv, m]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, s); }
  }

  // ---------------------------------------------------------------- インスタンスの収集
  push(x, y, c, s, hx, hy, kind, round, col, mat, em, seed, height, extra, verts, vx = 0, vy = 0, w = 0, flag = 0) {
    if ((this.count + 1) * F > this.inst.length) return;
    const d = this.inst; let o = this.count++ * F;
    d[o] = x; d[o + 1] = y; d[o + 2] = c; d[o + 3] = s; d[o + 4] = hx; d[o + 5] = hy; d[o + 6] = kind; d[o + 7] = round;
    d[o + 8] = col[0]; d[o + 9] = col[1]; d[o + 10] = col[2]; d[o + 11] = mat; d[o + 12] = em; d[o + 13] = seed; d[o + 14] = height; d[o + 15] = extra;
    if (verts) for (let i = 0; i < extra * 2; i++) d[o + 16 + i] = verts[i];
    d[o + 32] = vx; d[o + 33] = vy; d[o + 34] = w; d[o + 35] = flag;
  }
  gather(sim) {
    this.count = 0; const col0 = [0.7, 0.7, 0.7], put = (d) => this.push(d.x, d.y, Math.cos(d.a ?? 0), Math.sin(d.a ?? 0), d.w / 2, d.h / 2, d.kind ?? 0, d.round ?? 0, d.color ?? col0, d.mat ?? 0, d.emissive ?? 0, d.seed ?? 0, d.height ?? 0.2, d.extra ?? 0, null, 0, 0, 0, 4);
    for (const d of sim.deco) put(d);
    const { cx, cy, hw, hh } = this.view, L = cx - hw - 1, R = cx + hw + 1, B = cy - hh - 1, T = cy + hh + 1;
    for (const w of sim.worlds) {
      // ロープ・ケーブル
      for (const j of w.joints) if (j.on && j.kind === 'distance' && j.vis) {
        const [ax, ay] = w.worldPoint(j.A, j.ax, j.ay), [bx, by] = w.worldPoint(j.B, j.bx, j.by), l = Math.hypot(bx - ax, by - ay) || 1e-6;
        this.push((ax + bx) / 2, (ay + by) / 2, (bx - ax) / l, (by - ay) / l, l / 2, j.vis.w ?? 0.03, 0, 0, j.vis.color ?? [0.2, 0.2, 0.22], 3, 0, 0, 0.3, 0);
      }
      for (let pass = 0; pass < 2; pass++) for (let s = 0; s < w.ns; s++) {
        const v = w.vis[s], b = w.sBody[s]; if (!v || !w.alive[b] || (w.type[b] === 0 ? 0 : 1) !== pass) continue;
        if (w.maxx[s] < L || w.minx[s] > R || w.maxy[s] < B || w.miny[s] > T) if (!v.kind) continue;
        const a = w.a[b], c = Math.cos(a), n = Math.sin(a), x = w.x[b], y = w.y[b], mat = v.mat ?? 0, col = v.color ?? col0, h = v.height ?? 0.5, em = v.emissive ?? 0;
        if (v.kind) this.push(x + c * v.ox - n * v.oy, y + n * v.ox + c * v.oy, c, n, v.hw, v.hh, v.kind, 0, col, mat, em, v.seed, h, v.extra ?? 0, null, w.vx[b], w.vy[b], w.w[b]);
        else if (!w.sCount[s]) this.push(w.wx[s], w.wy[s], c, n, w.sr[s], w.sr[s], 1, 0, col, mat, em, v.seed, h, 0, null, w.vx[b], w.vy[b], w.w[b]);
        else if (v.box) this.push(x, y, c, n, w.sx[s], w.sy[s], 0, v.round ?? Math.min(0.03, Math.min(w.sx[s], w.sy[s]) * 0.25), col, mat, em, v.seed, h, 0, null, w.vx[b], w.vy[b], w.w[b], (v.flag ?? 0) + (pass ? 0 : 2));
        else this.push(x, y, c, n, w.sx[s], w.sy[s], 2, 0, col, mat, em, v.seed, h, w.sCount[s], w.lv.subarray(s * 16, s * 16 + 16), w.vx[b], w.vy[b], w.w[b], (v.flag ?? 0) + (pass ? 0 : 2));
      }
    }
    for (const d of sim.chips) this.push(d.x, d.y, Math.cos(d.a), Math.sin(d.a), d.r, d.r * d.k, 0, 0, d.color, d.mat, 0, d.seed, 0.02, 0);
    for (const d of sim.front) put(d);
  }

  // ---------------------------------------------------------------- 1 フレーム
  render(sim, advance = true) {
    const gl = this.gl, t = this.t, v = this.view, p = this.p, env = sim.env, view = [v.cx + sim.shake[0], v.cy + sim.shake[1], v.hw, v.hh], px = v.hw * 2 / this.w;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    this.gather(sim); this.upload(this.bodyVao, this.inst, this.count * F);
    const lights = sim.allLights(), nl = Math.min(8, lights.length), lp = new Float32Array(32), lc = new Float32Array(32);
    for (let i = 0; i < nl; i++) { const l = lights[i]; lp.set([l.x, l.y, l.radius, l.z ?? 0.6], i * 4); lc.set([l.r * l.i, l.g * l.i, l.b * l.i, 0], i * 4); }
    const sl = Math.hypot(...env.sun), common = { view, sdf: t.sdf.tex[0], g0: t.g.tex[0], g1: t.g.tex[1], sun: env.sun.map((x) => x / sl), sunCol: env.sunColor, skyCol: env.sky, gndCol: env.ground, lpos: lp, lcol: lc, nl, time: sim.time, pass: this.pass };
    if (advance && (sim.splats.length || this.smokeActive > 0)) this.stepSmoke(sim, view, px);
    // 1) G バッファ
    this.into(t.g); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.use(p.body, { view, px }); gl.bindVertexArray(this.bodyVao.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    if (sim.cloths.length) { const n = this.buildCloth(sim); this.use(p.cloth, { view }); gl.drawArrays(gl.TRIANGLES, 0, n); }
    gl.disable(gl.BLEND);
    // 2) ジャンプフラッディングで距離場を作る
    this.quad(t.jfa.a, p.seed, { g0: t.g.tex[0], g1: t.g.tex[1] });
    for (let s = 1 << Math.ceil(Math.log2(Math.max(t.sdf.w, t.sdf.h) / 2)); s >= 1; s >>= 1) { this.quad(t.jfa.b, p.jfa, { t: t.jfa.a.tex[0], stp: s }); t.jfa.swap(); }
    this.quad(t.sdf, p.dist, { t: t.jfa.a.tex[0], mpp: v.hw * 2 / t.sdf.w });
    // 3) 光芒と煙の自己影 → 4) 本番ライティング
    this.quad(t.half, p.shaft, { ...common, smoke: t.den.a.tex[0], shaft: env.shaft });
    this.quad(t.hdr.a, p.light, { ...common, g2: t.g.tex[2], back: this.back, recv: this.recv, ao_: env.ao ?? 0.55 });
    // 5) 水
    if (sim.fluid) {
      const f = sim.fluid, d = this.dropData, n = Math.min(f.n, d.length / 4); for (let i = 0; i < n; i++) { d[i * 4] = f.x[i]; d[i * 4 + 1] = f.y[i]; d[i * 4 + 2] = f.foam[i]; }
      this.upload(this.dropVao, d, n * 4); this.into(t.wat); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      this.use(p.drop, { view, rad: f.spacing * 2.2 }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND);
      this.quad(t.hdr.b, p.water, { ...common, src: t.hdr.a.tex[0], wat: t.wat.tex[0], wcol: env.water ?? [0.1, 0.55, 0.75], level: [env.level ?? 5, env.depth ?? 5] }); t.hdr.swap();
    }
    // 6) 煙・炎・光芒を重ねる
    if (this.pass === 0 || this.pass === 6) {
      if (this.pass === 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      this.quad(t.hdr.a, p.smoke, { ...common, smoke: t.den.a.tex[0], half_: t.half.tex[0], dustCol: env.dust ?? [0.72, 0.64, 0.54], smokeCol: env.smoke ?? [0.25, 0.25, 0.28], shaft: env.shaft });
      if (this.pass === 0) this.sparks(sim, view); gl.disable(gl.BLEND);
    }
    // 7) ブルーム
    if (this.pass === 0) {
      let src = t.hdr.a.tex[0]; for (let i = 0; i < this.nb; i++) { this.quad(t['b' + i], p.down, { t: src, first: i ? 0 : 1 }); src = t['b' + i].tex[0]; }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = this.nb - 1; i > 0; i--) this.quad(t['b' + (i - 1)], p.up, { t: t['b' + i].tex[0] }); gl.disable(gl.BLEND);
    }
    // 8) トーンマップ
    this.quad(null, p.final, { hdr: t.hdr.a.tex[0], bloom: t.b0.tex[0], g0: t.g.tex[0], g1: t.g.tex[1], sdf: t.sdf.tex[0], vel: t.vel.a.tex[0], pass: this.pass, exposure: env.exposure ?? 1, vig: env.vignette ?? 0.45, time: sim.time, view });
  }
  sparks(sim, view) {
    const gl = this.gl, d = this.sparkData; let n = 0;
    for (const s of sim.sparks) { if (n * 8 + 8 > d.length) break; const k = Math.min(1, s.life / s.fade); d.set([s.x, s.y, s.vx * s.stretch, s.vy * s.stretch, s.r * k, s.g * k, s.b * k, s.size], n++ * 8); }
    if (!n) return; this.upload(this.sparkVao, d, n * 8); this.into(this.t.hdr.a); gl.blendFunc(gl.ONE, gl.ONE); this.use(this.p.spark, { view }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  buildCloth(sim) {
    let n = 0; for (const c of sim.cloths) n += c.nx * c.ny * 6; const S = 15; if (!this.cd || this.cd.length < n * S) this.cd = new Float32Array(n * S); const d = this.cd; let o = 0, cnt = 0;
    for (const c of sim.cloths) { const W = c.nx + 1; for (let j = 0; j < c.ny; j++) for (let i = 0; i < c.nx; i++) { if (!c.quad[j * c.nx + i]) continue; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) {
      const k = (j + b) * W + i + a; d[o++] = c.x[k]; d[o++] = c.y[k]; d[o++] = c.nmx[k]; d[o++] = c.nmy[k]; d[o++] = c.nmz[k]; d[o++] = (i + a) / c.nx; d[o++] = (j + b) / c.ny; d[o++] = c.color[0]; d[o++] = c.color[1]; d[o++] = c.color[2]; d[o++] = c.style; d[o++] = c.color2[0]; d[o++] = c.color2[1]; d[o++] = c.color2[2]; d[o++] = c.nx / c.ny; cnt++; } } }
    this.upload(this.clothVao, d, o); return cnt;
  }

  /** 格子流体を 1 ステップ進める：移流 → 外力 → 発散 → 圧力（ヤコビ法）→ 勾配を引く */
  stepSmoke(sim, view, px) {
    const gl = this.gl, t = this.t, p = this.p, s = t.vel.a, size = [view[2] * 2, view[3] * 2], cell = [1 / s.w, 1 / s.h], dt = 1 / 60, c = { cell, size, dt };
    // 格子間隔で割った速度を使うため、圧力は「格子単位」で解く
    const e = { ...{ buoyancy: 14, weight: 1.2, curl: 5, smokeRise: 2.5, wind: [0, 0], fade: [0.994, 0.965, 0.992] }, ...(sim.env.gas ?? {}) };
    this.smokeActive = sim.splats.length ? 600 : this.smokeActive - 1;
    this.into(t.obs); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.use(p.obst, { view, px: size[0] / s.w }); gl.bindVertexArray(this.bodyVao.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    this.quad(t.den.b, p.advect, { ...c, vel: t.vel.a.tex[0], src: t.den.a.tex[0], obs: t.obs.tex[0], fade: [...e.fade, 1] }); t.den.swap();
    this.quad(t.vel.b, p.advect, { ...c, vel: t.vel.a.tex[0], src: t.vel.a.tex[0], obs: t.obs.tex[0], fade: [0.997, 0.997, 1, 1] }); t.vel.swap();
    const n = Math.min(sim.splats.length, this.splatData.length / 8);
    if (n) {
      for (let i = 0; i < n; i++) { const q = sim.splats[i]; this.splatData.set([q.x, q.y, q.r, q.vx, q.vy, q.dust, q.temp, q.smoke], i * 8); }
      this.upload(this.splatVao, this.splatData, n * 8); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (const [m, q] of [[0, t.vel.a], [1, t.den.a]]) { this.into(q); this.use(p.splat, { view, mode: m }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
      gl.disable(gl.BLEND);
    }
    this.quad(t.vel.b, p.force, { ...c, vel: t.vel.a.tex[0], den: t.den.a.tex[0], k: [e.buoyancy, e.weight, e.curl, e.smokeRise], wind: e.wind, time: sim.time }); t.vel.swap();
    this.quad(t.dv, p.div, { ...c, vel: t.vel.a.tex[0], obs: t.obs.tex[0] });
    for (let i = 0; i < 28; i++) { this.quad(t.prs.b, p.jacobi, { ...c, p: t.prs.a.tex[0], dv: t.dv.tex[0], obs: t.obs.tex[0] }); t.prs.swap(); }
    this.quad(t.vel.b, p.grad, { ...c, p: t.prs.a.tex[0], vel: t.vel.a.tex[0], obs: t.obs.tex[0] }); t.vel.swap();
  }
}

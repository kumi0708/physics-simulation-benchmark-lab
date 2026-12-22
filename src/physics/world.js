// 2D 剛体ワールド
// 1 フレーム = ブロードフェーズ 1 回 + ナローフェーズ 1 回 + サブステップ n 回。
// ソルバーは「ソフト拘束付きの逐次インパルス法（TGS Soft）」。
import { collidePolys, collidePolyCircle, collideCircles, manifold, MAX_VERTS, STRIDE } from './collide.js';
import { polyMass, boxVerts } from './geometry.js';

export const STATIC = 0, KINEMATIC = 1, DYNAMIC = 2;
const SLOP = 0.004, MARGIN = 0.02;
const HASH = 1 << 17, HMASK = HASH - 1;
const hash = (k) => (Math.imul(k ^ (k >>> 15), 0x9e3779b1) >>> 13) & HMASK;

/** ソフト拘束の係数。質量に依存しない「ばね・ダンパ」を陰的に解いたもの */
function softness(hertz, zeta, h) {
  const w = 2 * Math.PI * hertz, a1 = 2 * zeta + h * w, a2 = h * w * a1, a3 = 1 / (1 + a2);
  return { bias: w / a1, mass: a2 * a3, impulse: a3 };
}

export class World {
  constructor(o = {}) {
    this.gravity = o.gravity ?? -9.81;
    this.substeps = o.substeps ?? 4;
    this.warmStart = o.warmStart ?? true;
    this.relax = o.relax ?? true;
    this.allowSleep = o.allowSleep ?? true;
    this.breakable = o.breakable ?? true;
    this.bounds = o.bounds ?? { x0: -40, y0: -10, x1: 40, y1: 40 };
    this.cell = o.cell ?? 0.8;
    const N = this.maxBodies = o.maxBodies ?? 6000, S = this.maxShapes = o.maxShapes ?? (N * 1.5) | 0;
    const f = (n) => new Float64Array(n);
    // --- 剛体（SoA：配列の構造体）---
    this.nb = 0;
    this.type = new Uint8Array(N); this.alive = new Uint8Array(N); this.asleep = new Uint8Array(N);
    this.x = f(N); this.y = f(N); this.a = f(N);
    this.vx = f(N); this.vy = f(N); this.w = f(N);
    this.im = f(N); this.ii = f(N); this.mass = f(N);
    this.dx = f(N); this.dy = f(N); this.da = f(N); // フレーム内の移動量
    this.gs = f(N).fill(1); this.ad = f(N); this.idle = f(N);
    this.cat = new Int32Array(N).fill(1); this.mask = new Int32Array(N).fill(-1);
    this.user = new Array(N).fill(null); this.bStart = new Int32Array(N);
    this.nextInIsland = Int32Array.from({ length: N }, (_, i) => i); // 同じ島で眠った剛体の循環リスト
    // --- 形状 ---
    this.ns = 0;
    this.sBody = new Int32Array(S); this.sCount = new Uint8Array(S); // 0 は円
    this.sr = f(S); this.sx = f(S); this.sy = f(S);
    this.sFric = f(S); this.sRest = f(S);
    this.lv = f(S * STRIDE); this.ln = f(S * STRIDE);
    this.wv = f(S * STRIDE); this.wn = f(S * STRIDE);
    this.wx = f(S); this.wy = f(S);
    this.minx = f(S); this.miny = f(S); this.maxx = f(S); this.maxy = f(S);
    this.vis = new Array(S).fill(null);
    // --- 接触 ---
    const C = this.maxContacts = o.maxContacts ?? N * 6;
    this.nc = 0;
    this.cKey = new Int32Array(C); this.cA = new Int32Array(C); this.cB = new Int32Array(C);
    this.cn = new Uint8Array(C); this.cnx = f(C); this.cny = f(C); this.cf = f(C); this.ce = f(C);
    const P = C * 2;
    this.pax = f(P); this.pay = f(P); this.pbx = f(P); this.pby = f(P); this.ps = f(P);
    this.pn = f(P); this.pt = f(P); this.pmn = f(P); this.pmt = f(P); this.prv = f(P); this.pmax = f(P);
    this.pid = new Int32Array(P);
    this.oKey = new Int32Array(C); this.on = f(P); this.ot = f(P); this.oid = new Int32Array(P); this.ocn = new Uint8Array(C);
    this.table = new Int32Array(HASH);
    // --- 結合（壊れる溶接ジョイント）---
    this.bonds = []; this.bondKeys = new Map();
    this.joints = [];
    this.events = { hits: [], breaks: [] };
    this.onRemove = null;
    this.time = 0; this.frame = 0; this.broken = 0;
    this.stats = { bodies: 0, awake: 0, contacts: 0, pairs: 0, broad: 0, narrow: 0, solve: 0 };
    const b = this.bounds;
    this.gw = Math.ceil((b.x1 - b.x0) / this.cell) + 1; this.gh = Math.ceil((b.y1 - b.y0) / this.cell) + 1;
    this.cellStart = new Int32Array(this.gw * this.gh + 1);
    this.cellItems = new Int32Array(S * 12);
    this.big = []; this.isBig = new Uint8Array(S);
    this.uf = new Int32Array(N); this.ufMin = f(N);
  }

  // ------------------------------------------------------------ 生成
  /**
   * @param o {x,y,a,type,density,friction,restitution,shapes:[{poly}|{r,x,y}],vis}
   * shapes の座標はボディ原点基準。内部では重心を原点に取り直す。
   */
  addBody(o) {
    if (this.nb >= this.maxBodies || this.ns + o.shapes.length > this.maxShapes) return -1;
    const i = this.nb++;
    const type = o.type ?? DYNAMIC, rho = o.density ?? 1;
    let m = 0, cx = 0, cy = 0, I = 0;
    const parts = o.shapes.map((s) => {
      const q = s.poly ? polyMass(s.poly) : { area: Math.PI * s.r * s.r, cx: s.x ?? 0, cy: s.y ?? 0, I: Math.PI * s.r ** 4 / 2 };
      const k = (s.density ?? 1) * rho;
      m += q.area * k; cx += q.cx * q.area * k; cy += q.cy * q.area * k;
      return [q, k];
    });
    cx /= m; cy /= m;
    for (const [q, k] of parts) I += k * (q.I + q.area * ((q.cx - cx) ** 2 + (q.cy - cy) ** 2));
    const a = o.a ?? 0, c = Math.cos(a), s = Math.sin(a);
    this.type[i] = type; this.alive[i] = 1; this.asleep[i] = type === DYNAMIC && o.asleep ? 1 : 0; this.idle[i] = 0;
    this.x[i] = o.x + c * cx - s * cy; this.y[i] = o.y + s * cx + c * cy; this.a[i] = a;
    this.vx[i] = o.vx ?? 0; this.vy[i] = o.vy ?? 0; this.w[i] = o.w ?? 0;
    this.mass[i] = m;
    this.im[i] = type === DYNAMIC ? 1 / m : 0; this.ii[i] = type === DYNAMIC && !o.fixedRotation ? 1 / I : 0;
    this.gs[i] = o.gravityScale ?? 1; this.ad[i] = o.angularDamping ?? 0.02;
    this.cat[i] = o.cat ?? 1; this.mask[i] = o.mask ?? -1;
    this.user[i] = o.user ?? null;
    this.bStart[i] = this.ns;
    o.shapes.forEach((sh) => {
      const j = this.ns++;
      this.sBody[j] = i;
      this.sFric[j] = sh.friction ?? o.friction ?? 0.6; this.sRest[j] = sh.restitution ?? o.restitution ?? 0;
      if (sh.poly) {
        const n = this.sCount[j] = Math.min(MAX_VERTS, sh.poly.length);
        let hw = 0, hh = 0;
        for (let q = 0; q < n; q++) {
          const p = sh.poly[q], r = sh.poly[(q + 1) % n];
          const lx = p[0] - cx, ly = p[1] - cy, ex = r[0] - p[0], ey = r[1] - p[1], l = Math.hypot(ex, ey) || 1;
          this.lv[j * STRIDE + q * 2] = lx; this.lv[j * STRIDE + q * 2 + 1] = ly;
          this.ln[j * STRIDE + q * 2] = ey / l; this.ln[j * STRIDE + q * 2 + 1] = -ex / l;
          hw = Math.max(hw, Math.abs(lx)); hh = Math.max(hh, Math.abs(ly));
        }
        this.sr[j] = 0; this.sx[j] = hw; this.sy[j] = hh; // 多角形では半幅・半高を保持（描画用）
      } else {
        this.sCount[j] = 0; this.sr[j] = sh.r;
        this.sx[j] = (sh.x ?? 0) - cx; this.sy[j] = (sh.y ?? 0) - cy;
      }
      // 描画情報：box のときは高速な矩形 SDF を使う
      const v = sh.vis === null ? null : { ...(o.vis ?? {}), ...(sh.vis ?? {}) };
      if (v) { v.box = !!sh.box; v.ox = -cx; v.oy = -cy; v.seed = v.seed ?? ((i * 0.6180339) % 1); }
      this.vis[j] = v;
    });
    this.updateBody(i);
    return i;
  }
  addBox(x, y, w, h, o = {}) { return this.addBody({ ...o, x, y, shapes: [{ poly: boxVerts(w, h), box: true }] }); }
  addCircle(x, y, r, o = {}) { return this.addBody({ ...o, x, y, shapes: [{ r }] }); }
  addPoly(x, y, poly, o = {}) { return this.addBody({ ...o, x, y, shapes: [{ poly }] }); }
  /** 太さのある線分（坂や床に使う） */
  addSegment(x0, y0, x1, y1, t, o = {}) {
    return this.addBox((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0), t, { type: STATIC, ...o, a: Math.atan2(y1 - y0, x1 - x0) });
  }

  kill(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0; this.im[i] = this.ii[i] = 0; this.vx[i] = this.vy[i] = this.w[i] = 0;
    for (const b of this.bonds) if (b.on && (b.A === i || b.B === i)) this.breakBond(b, false);
    for (const j of this.joints) if (j.A === i || j.B === i) j.on = false;
  }

  /** 剛体を起こす。一緒に眠った島の仲間も全員起こさないと、宙に固まった塊が残ってしまう */
  wake(i) {
    if (this.type[i] !== DYNAMIC) return;
    this.idle[i] = 0;
    if (!this.asleep[i]) return;
    let k = i;
    do { const n = this.nextInIsland[k]; this.asleep[k] = 0; this.idle[k] = 0; this.nextInIsland[k] = k; k = n; } while (k !== i && this.asleep[k]);
  }

  // ------------------------------------------------------------ 結合とジョイント
  bondKey(a, b) { return a < b ? a * 65536 + b : b * 65536 + a; }
  /** 2 剛体を溶接する。strength [N] と torque [N·m] を超える負荷で壊れる */
  addBond(A, B, x, y, strength = Infinity, torque = Infinity, kind = 0) {
    const loc = (i) => { const c = Math.cos(this.a[i]), s = Math.sin(this.a[i]), dx = x - this.x[i], dy = y - this.y[i]; return [c * dx + s * dy, -s * dx + c * dy]; };
    const [ax, ay] = loc(A), [bx, by] = loc(B);
    const b = { on: true, A, B, ax, ay, bx, by, ref: this.a[B] - this.a[A], strength, torque, kind,
      jx: 0, jy: 0, jw: 0, px: 0, py: 0, pw: 0, rax: 0, ray: 0, rbx: 0, rby: 0, cx: 0, cy: 0, ca: 0, load: 0,
      k11: 0, k12: 0, k22: 0, kw: 0 };
    this.bonds.push(b);
    const key = this.bondKey(A, B);
    this.bondKeys.set(key, (this.bondKeys.get(key) ?? 0) + 1);
    return b;
  }
  /**
   * 隣り合う剛体を自動で結合する。tol だけ離れた「接触」を検出し、
   * 接触長に比例した強度を与える（長く接しているほど強い）。
   */
  autoBond(ids, strengthOf, tol = 0.03) {
    const set = new Set(ids), shapes = [];
    for (let s = 0; s < this.ns; s++) if (set.has(this.sBody[s])) shapes.push(s);
    shapes.sort((p, q) => this.minx[p] - this.minx[q]);
    let made = 0;
    for (let i = 0; i < shapes.length; i++) {
      const p = shapes[i], A = this.sBody[p];
      for (let j = i + 1; j < shapes.length; j++) {
        const q = shapes[j], B = this.sBody[q];
        if (this.minx[q] > this.maxx[p] + tol) break;
        if (A === B || this.miny[q] > this.maxy[p] + tol || this.miny[p] > this.maxy[q] + tol) continue;
        if (!this.im[A] && !this.im[B]) continue;
        if (this.bondKeys.has(this.bondKey(A, B))) continue;
        const n = this.collide(p, q, tol);
        if (n < 2) continue;
        const m = manifold, len = Math.hypot(m.x[1] - m.x[0], m.y[1] - m.y[0]);
        if (len < 0.04) continue;
        const st = strengthOf(this.user[A], this.user[B], len);
        if (!st) continue;
        // 曲げ強度は断面係数にならい長さの 2 乗に比例させる
        this.addBond(A, B, (m.x[0] + m.x[1]) / 2, (m.y[0] + m.y[1]) / 2, st * len, st * len * len * 0.35);
        made++;
      }
    }
    return made;
  }
  breakBond(b, event = true) {
    if (!b.on) return;
    b.on = false;
    const key = this.bondKey(b.A, b.B), c = (this.bondKeys.get(key) ?? 1) - 1;
    if (c > 0) this.bondKeys.set(key, c); else this.bondKeys.delete(key);
    this.wake(b.A); this.wake(b.B);
    if (event) {
      this.broken++;
      const c2 = Math.cos(this.a[b.A]), s2 = Math.sin(this.a[b.A]);
      this.events.breaks.push({ x: this.x[b.A] + c2 * b.ax - s2 * b.ay, y: this.y[b.A] + s2 * b.ax + c2 * b.ay, A: b.A, B: b.B, load: b.load });
    }
  }
  /** 回転ジョイント（モーター付き）。B = -1 ならワールドに固定 */
  addHinge(A, B, x, y, o = {}) {
    const j = { kind: 'hinge', on: true, A, B, motor: o.motor ?? null, maxTorque: o.maxTorque ?? 0, friction: o.friction ?? 0, lower: o.lower, upper: o.upper,
      jx: 0, jy: 0, jw: 0, jl: 0, ju: 0 };
    this.anchor(j, x, y); this.joints.push(j);
    if (A >= 0 && B >= 0) this.bondKeys.set(this.bondKey(A, B), 1e6); // 軸でつながる相手とは衝突させない
    return j;
  }
  /** 距離ジョイント。rope=true なら伸びだけを止めるロープ */
  addDistance(A, B, xa, ya, xb, yb, o = {}) {
    const j = { kind: 'distance', on: true, A, B, len: o.len ?? Math.hypot(xb - xa, yb - ya), rope: !!o.rope, hertz: o.hertz ?? 0, zeta: o.zeta ?? 0.5, j: 0, vis: o.vis ?? null };
    this.anchor(j, xa, ya, xb, yb); this.joints.push(j); return j;
  }
  /** マウス用：点をターゲットへ引っ張るソフト拘束 */
  addDrag(A, x, y, maxForce) {
    const j = { kind: 'drag', on: true, A, B: -1, jx: 0, jy: 0, maxForce, tx: x, ty: y };
    this.anchor(j, x, y); this.joints.push(j); return j;
  }
  /** 歯車拘束：wA + ratio * wB = 0 */
  addGear(A, B, ratio) { const j = { kind: 'gear', on: true, A, B, ratio, j: 0, a0: this.a[A] + ratio * this.a[B] }; this.joints.push(j); return j; }
  anchor(j, xa, ya, xb = xa, yb = ya) {
    const loc = (i, x, y) => { if (i < 0) return [x, y]; const c = Math.cos(this.a[i]), s = Math.sin(this.a[i]), dx = x - this.x[i], dy = y - this.y[i]; return [c * dx + s * dy, -s * dx + c * dy]; };
    [j.ax, j.ay] = loc(j.A, xa, ya); [j.bx, j.by] = loc(j.B, xb, yb);
    j.ref = (j.B >= 0 ? this.a[j.B] : 0) - (j.A >= 0 ? this.a[j.A] : 0);
  }
  worldPoint(i, lx, ly) {
    if (i < 0) return [lx, ly];
    const c = Math.cos(this.a[i]), s = Math.sin(this.a[i]);
    return [this.x[i] + c * lx - s * ly, this.y[i] + s * lx + c * ly];
  }

  // ------------------------------------------------------------ 形状の更新
  updateShapes() {
    for (let s = 0; s < this.ns; s++) {
      const b = this.sBody[s];
      if (this.type[b] !== STATIC && !this.asleep[b] && this.alive[b]) this.updateShape(s, b);
    }
  }
  updateBody(i) { for (let s = this.bStart[i]; s < this.ns && this.sBody[s] === i; s++) this.updateShape(s, i); }
  updateShape(s, b) {
    const { wv, wn, lv, ln } = this;
    const c = Math.cos(this.a[b]), n = Math.sin(this.a[b]), x = this.x[b], y = this.y[b], cnt = this.sCount[s];
    // AABB は速度ぶん膨らませ、次フレームで届く相手を取りこぼさない
    const pad = MARGIN / 2 + Math.min(0.16, (Math.abs(this.vx[b]) + Math.abs(this.vy[b])) / 60);
    if (!cnt) {
      const wx = this.wx[s] = x + c * this.sx[s] - n * this.sy[s], wy = this.wy[s] = y + n * this.sx[s] + c * this.sy[s], r = this.sr[s] + pad;
      this.minx[s] = wx - r; this.maxx[s] = wx + r; this.miny[s] = wy - r; this.maxy[s] = wy + r;
      return;
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = s * STRIDE, e = k + cnt * 2; k < e; k += 2) {
      const vx = x + c * lv[k] - n * lv[k + 1], vy = y + n * lv[k] + c * lv[k + 1];
      wv[k] = vx; wv[k + 1] = vy;
      wn[k] = c * ln[k] - n * ln[k + 1]; wn[k + 1] = n * ln[k] + c * ln[k + 1];
      if (vx < x0) x0 = vx; if (vx > x1) x1 = vx; if (vy < y0) y0 = vy; if (vy > y1) y1 = vy;
    }
    this.wx[s] = x; this.wy[s] = y;
    this.minx[s] = x0 - pad; this.maxx[s] = x1 + pad; this.miny[s] = y0 - pad; this.maxy[s] = y1 + pad;
  }

  collide(p, q, margin) {
    const cp = this.sCount[p], cq = this.sCount[q];
    if (cp && cq) return collidePolys(this.wv, this.wn, p * STRIDE, cp, q * STRIDE, cq, margin);
    if (cp) return collidePolyCircle(this.wv, this.wn, p * STRIDE, cp, this.wx[q], this.wy[q], this.sr[q], margin);
    if (cq) {
      const n = collidePolyCircle(this.wv, this.wn, q * STRIDE, cq, this.wx[p], this.wy[p], this.sr[p], margin);
      manifold.nx = -manifold.nx; manifold.ny = -manifold.ny;
      return n;
    }
    return collideCircles(this.wx[p], this.wy[p], this.sr[p], this.wx[q], this.wy[q], this.sr[q], margin);
  }

  // ------------------------------------------------------------ ブロードフェーズ
  /** 一様グリッド + 計数ソート。大きな形状だけは総当たりリストに分ける */
  broadphase() {
    const { cell, gw, gh, cellStart, cellItems, bounds, minx, miny, maxx, maxy } = this, inv = 1 / cell;
    const nCell = gw * gh;
    cellStart.fill(0); this.big.length = 0; this.isBig.fill(0);
    const cx = (v) => { const c = ((v - bounds.x0) * inv) | 0; return c < 0 ? 0 : c >= gw ? gw - 1 : c; };
    const cy = (v) => { const c = ((v - bounds.y0) * inv) | 0; return c < 0 ? 0 : c >= gh ? gh - 1 : c; };
    this._cx = cx; this._cy = cy;
    let total = 0;
    for (let s = 0; s < this.ns; s++) {
      if (!this.alive[this.sBody[s]]) continue;
      const w = cx(maxx[s]) - cx(minx[s]) + 1, h = cy(maxy[s]) - cy(miny[s]) + 1;
      if (w * h > 12) { this.big.push(s); this.isBig[s] = 1; continue; }
      const x0 = cx(minx[s]), x1 = x0 + w, y0 = cy(miny[s]), y1 = y0 + h;
      for (let gy = y0; gy < y1; gy++) for (let gx = x0; gx < x1; gx++) cellStart[gy * gw + gx]++;
      total += w * h;
    }
    let acc = 0;
    for (let i = 0; i <= nCell; i++) { acc += cellStart[i] ?? 0; cellStart[i] = acc; }
    for (let s = 0; s < this.ns; s++) {
      if (!this.alive[this.sBody[s]]) continue;
      const x0 = cx(minx[s]), x1 = cx(maxx[s]), y0 = cy(miny[s]), y1 = cy(maxy[s]);
      if (this.isBig[s]) continue;
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) cellItems[--cellStart[gy * gw + gx]] = s;
    }
  }

  pairs(dt) {
    const { cellStart, cellItems, gw, gh, minx, miny, maxx, maxy } = this;
    let pairs = 0;
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const c = gy * gw + gx, s0 = cellStart[c], s1 = cellStart[c + 1];
      for (let i = s0; i < s1; i++) {
        const p = cellItems[i];
        for (let j = i + 1; j < s1; j++) {
          const q = cellItems[j];
          if (minx[p] > maxx[q] || minx[q] > maxx[p] || miny[p] > maxy[q] || miny[q] > maxy[p]) continue;
          // 複数セルに跨るペアは「重なり領域の左下のセル」でだけ処理して重複を防ぐ
          if (this._cx(Math.max(minx[p], minx[q])) !== gx || this._cy(Math.max(miny[p], miny[q])) !== gy) continue;
          pairs++;
          this.contact(p, q, dt);
        }
      }
    }
    for (let i = 0; i < this.big.length; i++) {
      const p = this.big[i];
      for (let q = 0; q < this.ns; q++) {
        if (q === p || !this.alive[this.sBody[q]]) continue;
        if (minx[p] > maxx[q] || minx[q] > maxx[p] || miny[p] > maxy[q] || miny[q] > maxy[p]) continue;
        if (this.isBig[q] && q < p) continue; // 大きな形状同士は一度だけ
        pairs++;
        this.contact(p, q, dt);
      }
    }
    this.stats.pairs = pairs;
  }

  // ------------------------------------------------------------ 接触の生成
  contact(p, q, dt) {
    if (p > q) { const t = p; p = q; q = t; }
    const A = this.sBody[p], B = this.sBody[q];
    if (A === B) return;
    const { im, ii, asleep, type } = this;
    if (type[A] !== DYNAMIC && type[B] !== DYNAMIC) return;
    if (!(this.cat[A] & this.mask[B]) || !(this.cat[B] & this.mask[A])) return;
    const idleA = asleep[A] || type[A] === STATIC, idleB = asleep[B] || type[B] === STATIC;
    if (idleA && idleB) return;
    if (this.bondKeys.size && this.bondKeys.has(this.bondKey(A, B))) return;
    const rvx = this.vx[B] - this.vx[A], rvy = this.vy[B] - this.vy[A];
    const spec = Math.min(0.18, Math.max(MARGIN, Math.sqrt(rvx * rvx + rvy * rvy) * dt * 0.6));
    const n = this.collide(p, q, spec);
    if (!n || this.nc >= this.maxContacts) return;
    const key = (p << 16) | q;
    // 眠っている剛体は、速く動く相手に触れたときだけ起こす
    if (idleA !== idleB && type[idleA ? A : B] === DYNAMIC) {
      const m = idleA ? B : A, sp = this.vx[m] ** 2 + this.vy[m] ** 2 + this.w[m] ** 2 * 0.05;
      if (sp > 0.0036) this.wake(idleA ? A : B);
    }
    const c = this.nc++, m = manifold;
    this.cKey[c] = key; this.cA[c] = A; this.cB[c] = B; this.cn[c] = n;
    const nx = this.cnx[c] = m.nx, ny = this.cny[c] = m.ny;
    this.cf[c] = Math.sqrt(this.sFric[p] * this.sFric[q]); this.ce[c] = Math.max(this.sRest[p], this.sRest[q]);
    let old = -1;
    if (this.warmStart) { let h = hash(key); for (; ;) { const e = this.table[h]; if (!e) break; if (this.oKey[e - 1] === key) { old = e - 1; break; } h = (h + 1) & HMASK; } }
    // 眠っている側は質量無限大として扱う
    const ima = asleep[A] ? 0 : im[A], imb = asleep[B] ? 0 : im[B], iia = asleep[A] ? 0 : ii[A], iib = asleep[B] ? 0 : ii[B];
    for (let k = 0; k < n; k++) {
      const i = c * 2 + k;
      const ax = this.pax[i] = m.x[k] - this.x[A], ay = this.pay[i] = m.y[k] - this.y[A];
      const bx = this.pbx[i] = m.x[k] - this.x[B], by = this.pby[i] = m.y[k] - this.y[B];
      this.ps[i] = m.s[k]; this.pid[i] = m.id[k]; this.pn[i] = 0; this.pt[i] = 0; this.pmax[i] = 0;
      const ran = ax * ny - ay * nx, rbn = bx * ny - by * nx, rat = ax * nx + ay * ny, rbt = bx * nx + by * ny;
      const kn = ima + imb + iia * ran * ran + iib * rbn * rbn, kt = ima + imb + iia * rat * rat + iib * rbt * rbt;
      this.pmn[i] = kn > 0 ? 1 / kn : 0; this.pmt[i] = kt > 0 ? 1 / kt : 0;
      this.prv[i] = nx * (this.vx[B] - this.w[B] * by - this.vx[A] + this.w[A] * ay) + ny * (this.vy[B] + this.w[B] * bx - this.vy[A] - this.w[A] * ax);
      if (old >= 0) for (let o = 0; o < this.ocn[old]; o++) if (this.oid[old * 2 + o] === m.id[k]) { this.pn[i] = this.on[old * 2 + o]; this.pt[i] = this.ot[old * 2 + o]; }
    }
  }

  /** 前フレームの撃力をハッシュ表に退避（ウォームスタート用） */
  storeImpulses() {
    const t = this.table; t.fill(0);
    for (let c = 0; c < this.nc; c++) {
      const k = this.oKey[c] = this.cKey[c]; this.ocn[c] = this.cn[c];
      for (let i = c * 2, e = i + 2; i < e; i++) { this.on[i] = this.pn[i]; this.ot[i] = this.pt[i]; this.oid[i] = this.pid[i]; }
      let h = hash(k); while (t[h]) h = (h + 1) & HMASK; t[h] = c + 1;
    }
    this.nc = 0;
  }

  // ------------------------------------------------------------ ステップ
  step(dt = 1 / 60) {
    const t0 = performance.now(), ev = this.events;
    ev.hits.length = 0; ev.breaks.length = 0;
    this.storeImpulses();
    this.updateShapes();
    this.broadphase();
    const t1 = performance.now();
    this.pairs(dt);
    const t2 = performance.now();
    this.prepareBonds();
    const n = this.substeps, h = dt / n, N = this.nb;
    const soft = softness(Math.min(60, 0.25 / h), 10, h), hard = softness(Math.min(120, 0.5 / h), 10, h), js = softness(Math.min(60, 0.5 / h), 4, h);
    this.dx.fill(0, 0, N); this.dy.fill(0, 0, N); this.da.fill(0, 0, N);
    for (let s = 0; s < n; s++) {
      this.integrateVelocities(h);
      this.warm();
      this.solveJoints(h, js, true); this.solveBonds(h, js, true); this.solveContacts(h, soft, hard, true);
      this.integratePositions(h);
      if (this.relax) { this.solveJoints(h, js, false); this.solveBonds(h, js, false); this.solveContacts(h, soft, hard, false); }
    }
    this.restitution();
    this.finish(dt, h);
    this.time += dt; this.frame++;
    const st = this.stats;
    st.broad = t1 - t0; st.narrow = t2 - t1; st.solve = performance.now() - t2; st.contacts = this.nc;
  }

  integrateVelocities(h) {
    const g = this.gravity * h;
    for (let i = 0; i < this.nb; i++) {
      if (this.type[i] !== DYNAMIC || this.asleep[i] || !this.alive[i]) continue;
      this.vy[i] += g * this.gs[i];
      this.w[i] *= 1 / (1 + h * this.ad[i]);
      const v2 = this.vx[i] ** 2 + this.vy[i] ** 2;
      if (v2 > 1600) { const k = 40 / Math.sqrt(v2); this.vx[i] *= k; this.vy[i] *= k; }
      if (this.w[i] > 60) this.w[i] = 60; else if (this.w[i] < -60) this.w[i] = -60;
    }
  }
  integratePositions(h) {
    for (let i = 0; i < this.nb; i++) {
      if (this.type[i] === STATIC || this.asleep[i] || !this.alive[i]) continue;
      const dx = this.vx[i] * h, dy = this.vy[i] * h, da = this.w[i] * h;
      this.x[i] += dx; this.y[i] += dy; this.a[i] += da;
      this.dx[i] += dx; this.dy[i] += dy; this.da[i] += da;
    }
  }

  warm() {
    const { vx, vy, w, im, ii, asleep } = this;
    if (!this.warmStart) { this.pn.fill(0, 0, this.nc * 2); this.pt.fill(0, 0, this.nc * 2); for (const b of this.bonds) b.jx = b.jy = b.jw = 0; return; }
    for (let c = 0; c < this.nc; c++) {
      const A = this.cA[c], B = this.cB[c], nx = this.cnx[c], ny = this.cny[c];
      const ma = asleep[A] ? 0 : im[A], mb = asleep[B] ? 0 : im[B], ia = asleep[A] ? 0 : ii[A], ib = asleep[B] ? 0 : ii[B];
      for (let i = c * 2, e = i + this.cn[c]; i < e; i++) {
        const px = nx * this.pn[i] - ny * this.pt[i], py = ny * this.pn[i] + nx * this.pt[i];
        vx[A] -= ma * px; vy[A] -= ma * py; w[A] -= ia * (this.pax[i] * py - this.pay[i] * px);
        vx[B] += mb * px; vy[B] += mb * py; w[B] += ib * (this.pbx[i] * py - this.pby[i] * px);
      }
    }
    for (const b of this.bonds) {
      if (!b.on || b.skip) continue;
      const { A, B } = b;
      vx[A] -= im[A] * b.jx; vy[A] -= im[A] * b.jy; w[A] -= ii[A] * (b.rax * b.jy - b.ray * b.jx + b.jw);
      vx[B] += im[B] * b.jx; vy[B] += im[B] * b.jy; w[B] += ii[B] * (b.rbx * b.jy - b.rby * b.jx + b.jw);
    }
  }

  /** 接触拘束。摩擦 → 法線の順に解き、法線側を最後にして貫通を優先的に防ぐ */
  solveContacts(h, soft, hard, useBias) {
    const { vx, vy, w, im, ii, dx, dy, da, asleep, pax, pay, pbx, pby, pn, pt, pmn, pmt, ps, pmax } = this, inv = 1 / h;
    for (let c = 0, nc = this.nc; c < nc; c++) {
      const A = this.cA[c], B = this.cB[c], nx = this.cnx[c], ny = this.cny[c], fr = this.cf[c];
      const ma = asleep[A] ? 0 : im[A], mb = asleep[B] ? 0 : im[B], ia = asleep[A] ? 0 : ii[A], ib = asleep[B] ? 0 : ii[B];
      const sf = ma === 0 || mb === 0 ? hard : soft;
      let vax = vx[A], vay = vy[A], wa = w[A], vbx = vx[B], vby = vy[B], wb = w[B];
      const ddx = dx[B] - dx[A], ddy = dy[B] - dy[A], daa = da[A], dab = da[B];
      const i0 = c * 2, e = i0 + this.cn[c];
      for (let i = i0; i < e; i++) {
        const ax = pax[i], ay = pay[i], bx = pbx[i], by = pby[i];
        const vt = -ny * (vbx - wb * by - vax + wa * ay) + nx * (vby + wb * bx - vay - wa * ax);
        const lim = fr * pn[i], old = pt[i];
        let j = old - pmt[i] * vt;
        j = j > lim ? lim : j < -lim ? -lim : j; pt[i] = j; j -= old;
        const px = -ny * j, py = nx * j;
        vax -= ma * px; vay -= ma * py; wa -= ia * (ax * py - ay * px);
        vbx += mb * px; vby += mb * py; wb += ib * (bx * py - by * px);
      }
      for (let i = i0; i < e; i++) {
        const ax = pax[i], ay = pay[i], bx = pbx[i], by = pby[i];
        // 剛体の微小移動・微小回転から現在の隙間を更新（形状判定をやり直さない）
        const s = ps[i] + nx * (ddx - dab * by + daa * ay) + ny * (ddy + dab * bx - daa * ax);
        let bias = 0, ms = 1, is = 0;
        if (s > 0) bias = s * inv;
        else if (useBias) { const d = s + SLOP < 0 ? s + SLOP : 0; bias = Math.max(sf.bias * d, -4); ms = sf.mass; is = sf.impulse; }
        const vn = nx * (vbx - wb * by - vax + wa * ay) + ny * (vby + wb * bx - vay - wa * ax);
        const old = pn[i];
        let j = old - pmn[i] * ms * (vn + bias) - is * old;
        if (j < 0) j = 0; pn[i] = j; if (j > pmax[i]) pmax[i] = j; j -= old;
        const px = nx * j, py = ny * j;
        vax -= ma * px; vay -= ma * py; wa -= ia * (ax * py - ay * px);
        vbx += mb * px; vby += mb * py; wb += ib * (bx * py - by * px);
      }
      vx[A] = vax; vy[A] = vay; w[A] = wa; vx[B] = vbx; vy[B] = vby; w[B] = wb;
    }
  }

  restitution() {
    const { vx, vy, w, im, ii, asleep } = this;
    for (let c = 0; c < this.nc; c++) {
      const e = this.ce[c]; if (e === 0) continue;
      const A = this.cA[c], B = this.cB[c], nx = this.cnx[c], ny = this.cny[c];
      const ma = asleep[A] ? 0 : im[A], mb = asleep[B] ? 0 : im[B], ia = asleep[A] ? 0 : ii[A], ib = asleep[B] ? 0 : ii[B];
      for (let i = c * 2, end = i + this.cn[c]; i < end; i++) {
        if (this.prv[i] > -0.6 || this.pmax[i] === 0) continue;
        const ax = this.pax[i], ay = this.pay[i], bx = this.pbx[i], by = this.pby[i];
        const vn = nx * (vx[B] - w[B] * by - vx[A] + w[A] * ay) + ny * (vy[B] + w[B] * bx - vy[A] - w[A] * ax);
        const j = Math.max(-this.pn[i], -this.pmn[i] * (vn + e * this.prv[i]));
        this.pn[i] += j;
        const px = nx * j, py = ny * j;
        vx[A] -= ma * px; vy[A] -= ma * py; w[A] -= ia * (ax * py - ay * px);
        vx[B] += mb * px; vy[B] += mb * py; w[B] += ib * (bx * py - by * px);
      }
    }
  }

  prepareBonds() {
    const { x, y, a, im, ii, asleep, type } = this;
    if (this.frame % 30 === 0) this.bonds = this.bonds.filter((b) => b.on);
    for (const b of this.bonds) {
      if (!b.on) continue;
      const { A, B } = b;
      const sa = asleep[A] || type[A] === STATIC, sb = asleep[B] || type[B] === STATIC;
      b.skip = sa && sb;
      if (b.skip) continue;
      if (asleep[A]) this.wake(A); if (asleep[B]) this.wake(B);
      const ca = Math.cos(a[A]), na = Math.sin(a[A]), cb = Math.cos(a[B]), nb = Math.sin(a[B]);
      const rax = b.rax = ca * b.ax - na * b.ay, ray = b.ray = na * b.ax + ca * b.ay;
      const rbx = b.rbx = cb * b.bx - nb * b.by, rby = b.rby = nb * b.bx + cb * b.by;
      b.cx = x[B] + rbx - x[A] - rax; b.cy = y[B] + rby - y[A] - ray; b.ca = a[B] - a[A] - b.ref;
      const m = im[A] + im[B], ia = ii[A], ib = ii[B];
      const k11 = m + ia * ray * ray + ib * rby * rby, k12 = -ia * rax * ray - ib * rbx * rby, k22 = m + ia * rax * rax + ib * rbx * rbx;
      const det = 1 / (k11 * k22 - k12 * k12);
      b.k11 = k22 * det; b.k12 = -k12 * det; b.k22 = k11 * det; b.kw = 1 / (ia + ib);
      b.px = b.py = b.pw = 0;
    }
  }
  solveBonds(h, js, useBias) {
    const { vx, vy, w, im, ii, dx, dy, da } = this;
    const br = useBias ? js.bias : 0, ms = useBias ? js.mass : 1, is = useBias ? js.impulse : 0;
    for (let k = 0, n = this.bonds.length; k < n; k++) {
      const b = this.bonds[k];
      if (!b.on || b.skip) continue;
      const A = b.A, B = b.B, ma = im[A], mb = im[B], ia = ii[A], ib = ii[B];
      let j = -b.kw * ms * (w[B] - w[A] + br * (b.ca + da[B] - da[A])) - is * b.jw;
      b.jw += j; w[A] -= ia * j; w[B] += ib * j;
      const { rax, ray, rbx, rby } = b;
      const ex = b.cx + dx[B] - dx[A] - da[B] * rby + da[A] * ray, ey = b.cy + dy[B] - dy[A] + da[B] * rbx - da[A] * rax;
      const cx = vx[B] - w[B] * rby - vx[A] + w[A] * ray + br * ex, cy = vy[B] + w[B] * rbx - vy[A] - w[A] * rax + br * ey;
      const jx = -ms * (b.k11 * cx + b.k12 * cy) - is * b.jx, jy = -ms * (b.k12 * cx + b.k22 * cy) - is * b.jy;
      b.jx += jx; b.jy += jy;
      vx[A] -= ma * jx; vy[A] -= ma * jy; w[A] -= ia * (rax * jy - ray * jx);
      vx[B] += mb * jx; vy[B] += mb * jy; w[B] += ib * (rbx * jy - rby * jx);
      if (!useBias || !this.relax) { const l = b.jx * b.jx + b.jy * b.jy, t = Math.abs(b.jw); if (l > b.px) b.px = l; if (t > b.pw) b.pw = t; }
    }
  }

  solveJoints(h, js, useBias) {
    const { x, y, a, vx, vy, w, im, ii } = this;
    for (const j of this.joints) {
      if (!j.on) continue;
      const A = j.A, B = j.B, ma = A < 0 ? 0 : im[A], mb = B < 0 ? 0 : im[B], ia = A < 0 ? 0 : ii[A], ib = B < 0 ? 0 : ii[B];
      if (A >= 0 && this.asleep[A]) this.wake(A); if (B >= 0 && this.asleep[B]) this.wake(B);
      const wa = A < 0 ? 0 : w[A], wb = B < 0 ? 0 : w[B];
      if (j.kind === 'gear') {
        const k = 1 / (ia + j.ratio * j.ratio * ib), C = useBias ? 0.2 / h * (a[A] + j.ratio * a[B] - j.a0) : 0;
        const p = -k * (wa + j.ratio * wb + C); w[A] += ia * p; w[B] += ib * j.ratio * p; continue;
      }
      const [pax, pay] = this.worldPoint(A, j.ax, j.ay);
      const rax = A < 0 ? 0 : pax - x[A], ray = A < 0 ? 0 : pay - y[A];
      let pbx, pby;
      if (j.kind === 'drag') { pbx = j.tx; pby = j.ty; } else[pbx, pby] = this.worldPoint(B, j.bx, j.by);
      const rbx = B < 0 ? 0 : pbx - x[B], rby = B < 0 ? 0 : pby - y[B];
      const ex = pbx - pax, ey = pby - pay;
      const cvx = (B < 0 ? 0 : vx[B] - wb * rby) - (A < 0 ? 0 : vx[A] - wa * ray), cvy = (B < 0 ? 0 : vy[B] + wb * rbx) - (A < 0 ? 0 : vy[A] + wa * rax);
      const apply = (px, py) => {
        if (A >= 0) { vx[A] -= ma * px; vy[A] -= ma * py; w[A] -= ia * (rax * py - ray * px); }
        if (B >= 0) { vx[B] += mb * px; vy[B] += mb * py; w[B] += ib * (rbx * py - rby * px); }
      };
      if (j.kind === 'distance') {
        const l = Math.hypot(ex, ey) || 1e-9, nx = ex / l, ny = ey / l, C = l - j.len;
        if (j.rope && C < 0) continue;
        const ca = rax * ny - ray * nx, cb = rbx * ny - rby * nx, k = 1 / (ma + mb + ia * ca * ca + ib * cb * cb);
        const s = j.hertz ? softness(j.hertz, j.zeta, h) : js;
        if (j.hertz && !useBias) continue;
        let p = -k * (useBias ? s.mass : 1) * (cvx * nx + cvy * ny + (useBias ? s.bias * C : 0));
        if (j.rope && p > 0) p = 0;
        apply(nx * p, ny * p); continue;
      }
      if (j.kind === 'hinge') {
        // モーター・軸摩擦・角度制限
        const k = 1 / (ia + ib || 1), rel = (B < 0 ? 0 : w[B]) - (A < 0 ? 0 : w[A]);
        const motor = j.motor !== null, lim = (motor ? j.maxTorque : j.friction) * h;
        if (lim > 0) { let p = -k * (rel - (motor ? j.motor : 0)); p = Math.max(-lim, Math.min(lim, p)); if (A >= 0) w[A] -= ia * p; if (B >= 0) w[B] += ib * p; }
        if (j.lower !== undefined) {
          const ang = (B < 0 ? 0 : a[B]) - (A < 0 ? 0 : a[A]) - j.ref, r2 = (B < 0 ? 0 : w[B]) - (A < 0 ? 0 : w[A]);
          let p = 0;
          if (ang < j.lower) p = Math.max(0, -k * (r2 + (useBias ? 0.2 / h * (ang - j.lower) : 0)));
          else if (ang > j.upper) p = Math.min(0, -k * (r2 + (useBias ? 0.2 / h * (ang - j.upper) : 0)));
          if (p) { if (A >= 0) w[A] -= ia * p; if (B >= 0) w[B] += ib * p; }
        }
      }
      const s = j.kind === 'drag' ? softness(5, 0.7, h) : js;
      if (j.kind === 'drag' && !useBias) continue;
      const cx = (B < 0 ? 0 : vx[B] - w[B] * rby) - (A < 0 ? 0 : vx[A] - w[A] * ray) + (useBias ? s.bias * ex : 0);
      const cy = (B < 0 ? 0 : vy[B] + w[B] * rbx) - (A < 0 ? 0 : vy[A] + w[A] * rax) + (useBias ? s.bias * ey : 0);
      const m = ma + mb, k11 = m + ia * ray * ray + ib * rby * rby, k12 = -ia * rax * ray - ib * rbx * rby, k22 = m + ia * rax * rax + ib * rbx * rbx;
      const det = 1 / (k11 * k22 - k12 * k12), ms = useBias ? s.mass : 1;
      let px = -ms * det * (k22 * cx - k12 * cy), py = -ms * det * (-k12 * cx + k11 * cy);
      if (j.kind === 'drag') { const l = Math.hypot(px, py), lim = j.maxForce * h; if (l > lim) { px *= lim / l; py *= lim / l; } }
      apply(px, py);
    }
  }

  // ------------------------------------------------------------ 後処理
  finish(dt, h) {
    const ev = this.events, { x, y, vx, vy, w, bounds } = this;
    // 結合にかかった力から破断判定
    for (const b of this.bonds) {
      if (!b.on || b.skip) continue;
      b.load = Math.max(Math.sqrt(b.px) / h / b.strength, b.pw / h / b.torque);
      if (this.breakable && b.load > 1) this.breakBond(b);
    }
    // 強い衝突をイベントとして通知（粉塵・火花・破片の発生源）
    for (let c = 0; c < this.nc; c++) {
      const i = c * 2, rv = -Math.min(this.prv[i], this.cn[c] > 1 ? this.prv[i + 1] : 0);
      if (rv > 1.2 && this.pmax[i] + (this.cn[c] > 1 ? this.pmax[i + 1] : 0) > 0) {
        const A = this.cA[c], B = this.cB[c];
        ev.hits.push({ x: x[A] + this.pax[i], y: y[A] + this.pay[i], v: rv, p: this.pmax[i], nx: this.cnx[c], ny: this.cny[c], A, B });
      }
    }
    // 範囲外の剛体を除去
    let alive = 0, awake = 0;
    for (let i = 0; i < this.nb; i++) {
      if (!this.alive[i] || this.type[i] !== DYNAMIC) continue;
      if (!(x[i] > bounds.x0 && x[i] < bounds.x1 && y[i] > bounds.y0 && y[i] < bounds.y1 * 3)) { this.kill(i); continue; }
      alive++; if (!this.asleep[i]) awake++;
    }
    this.stats.bodies = alive; this.stats.awake = awake;
    if (this.allowSleep) this.sleep(dt);
  }

  /** 接触・結合でつながった島（アイランド）単位で眠らせる */
  sleep(dt) {
    const { uf, ufMin, idle, asleep, type, vx, vy, w, nb } = this;
    const find = (i) => { while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i]; } return i; };
    for (let i = 0; i < nb; i++) {
      uf[i] = i;
      if (type[i] !== DYNAMIC || asleep[i]) continue;
      const v = vx[i] ** 2 + vy[i] ** 2 + w[i] ** 2 * 0.05;
      idle[i] = v < 0.0025 ? idle[i] + dt : 0;
    }
    const join = (A, B) => { if (type[A] !== DYNAMIC || type[B] !== DYNAMIC || asleep[A] || asleep[B]) return; const p = find(A), q = find(B); if (p !== q) uf[p] = q; };
    for (let c = 0; c < this.nc; c++) if (this.pmax[c * 2] > 0 || this.cn[c] > 1) join(this.cA[c], this.cB[c]);
    for (let c = 0; c < this.nc; c++) { // 動く台に触れているものは眠らせない
      const A = this.cA[c], B = this.cB[c];
      if (type[A] === KINEMATIC && (vx[A] || vy[A] || w[A])) idle[B] = 0; if (type[B] === KINEMATIC && (vx[B] || vy[B] || w[B])) idle[A] = 0;
    }
    for (const b of this.bonds) if (b.on) join(b.A, b.B);
    for (const j of this.joints) if (j.on) { if (j.A >= 0 && j.B >= 0) join(j.A, j.B); if (j.kind === 'drag' || j.motor) { if (j.A >= 0) idle[j.A] = 0; if (j.B >= 0) idle[j.B] = 0; } }
    ufMin.fill(Infinity, 0, nb);
    for (let i = 0; i < nb; i++) if (type[i] === DYNAMIC && !asleep[i] && this.alive[i]) { const r = find(i); if (idle[i] < ufMin[r]) ufMin[r] = idle[i]; }
    for (let i = 0; i < nb; i++) if (type[i] === DYNAMIC && !asleep[i] && this.alive[i] && ufMin[find(i)] > 0.6) { const r = find(i); if (r !== i) { this.nextInIsland[i] = this.nextInIsland[r]; this.nextInIsland[r] = i; } this.updateBody(i); asleep[i] = 1; vx[i] = vy[i] = w[i] = 0; }
  }

  // ------------------------------------------------------------ 操作
  /** 点を含む動的剛体を返す */
  pick(px, py, pad = 0.12) {
    let best = -1, bd = pad;
    for (let s = 0; s < this.ns; s++) {
      const b = this.sBody[s];
      if (this.type[b] !== DYNAMIC || !this.alive[b]) continue;
      const d = this.shapeDistance(s, px, py);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  shapeDistance(s, px, py) {
    if (!this.sCount[s]) return Math.hypot(px - this.wx[s], py - this.wy[s]) - this.sr[s];
    let d = -Infinity;
    for (let k = s * STRIDE, e = k + this.sCount[s] * 2; k < e; k += 2) d = Math.max(d, this.wn[k] * (px - this.wv[k]) + this.wn[k + 1] * (py - this.wv[k + 1]));
    return d;
  }
  /** 爆風：距離に応じた撃力と、近傍の結合の破壊 */
  blast(px, py, radius, speed) {
    for (const b of this.bonds) if (b.on) { const [bx, by] = this.worldPoint(b.A, b.ax, b.ay); if (Math.hypot(bx - px, by - py) < radius * 0.45) this.breakBond(b); }
    for (let i = 0; i < this.nb; i++) {
      if (this.type[i] !== DYNAMIC || !this.alive[i]) continue;
      const dx = this.x[i] - px, dy = this.y[i] - py, d = Math.hypot(dx, dy);
      if (d > radius) continue;
      this.wake(i);
      const k = speed * (1 - d / radius) * Math.min(1, 1.4 / Math.sqrt(this.mass[i] * 0.4 + 0.6));
      this.vx[i] += (dx / (d + 0.01)) * k; this.vy[i] += (dy / (d + 0.01)) * k + k * 0.3;
      this.w[i] += (((i * 7919) % 13) / 6 - 1) * k * 0.6;
    }
  }
  /** 最大貫通量（ベンチマーク・テスト用） */
  maxPenetration() { let m = 0; for (let c = 0; c < this.nc; c++) for (let k = 0; k < this.cn[c]; k++) m = Math.min(m, this.ps[c * 2 + k]); return -m; }
  energy() { let e = 0; for (let i = 0; i < this.nb; i++) if (this.type[i] === DYNAMIC && this.alive[i]) e += 0.5 * this.mass[i] * (this.vx[i] ** 2 + this.vy[i] ** 2) - this.mass[i] * this.gravity * this.y[i]; return e; }
}

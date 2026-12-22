// 布：XPBD（コンプライアンス付き位置ベース法）
// 面内だけだと「しわ」が作れないため、各質点に奥行き z を持たせた 2.5D で解き、
// 描画は z を捨てた正射影で行う。しわの陰影は z から求めた法線で付ける。
import { STRIDE } from './collide.js';
import { DYNAMIC } from './world.js';

const noise = (x, y, t) => Math.sin(x * 1.3 + t * 2.1 + Math.sin(y * 0.9 - t * 1.4) * 1.7) * 0.6 + Math.sin(x * 2.9 - y * 1.7 + t * 3.7) * 0.4;

export class Cloth {
  /** o: {world,x,y,w,h,nx,ny,pins:(i,j)=>bool,mat,color,...} 左上が (x, y) */
  constructor(o) {
    this.world = o.world; this.nx = o.nx; this.ny = o.ny;
    this.substeps = o.substeps ?? 10; this.wind = o.wind ?? { x: 0, z: 0, gust: 0 };
    this.tear = o.tear ?? 1.9; this.damping = o.damping ?? 0.35; this.style = o.style ?? 0; this.color = o.color ?? [0.8, 0.2, 0.2]; this.color2 = o.color2 ?? [1, 1, 1];
    this.pointMass = o.pointMass ?? 0.05; this.phase = o.phase ?? 0;
    const N = this.n = (o.nx + 1) * (o.ny + 1), f = () => new Float64Array(N);
    this.x = f(); this.y = f(); this.z = f(); this.px = f(); this.py = f(); this.pz = f(); this.vx = f(); this.vy = f(); this.vz = f();
    this.im = f(); this.nmx = new Float32Array(N); this.nmy = new Float32Array(N); this.nmz = new Float32Array(N);
    this.id = (i, j) => j * (o.nx + 1) + i;
    for (let j = 0; j <= o.ny; j++) for (let i = 0; i <= o.nx; i++) {
      const k = this.id(i, j);
      this.x[k] = o.x + (i / o.nx) * o.w; this.y[k] = o.y - (j / o.ny) * o.h; this.z[k] = Math.sin(i * 0.9 + j * 0.35 + this.phase) * 0.06;
      this.im[k] = o.pins(i, j) ? 0 : 1 / this.pointMass;
    }
    // 拘束リスト：構造（縦横）・せん断（斜め）・曲げ（1 つ飛ばし）
    const E = [];
    const add = (a, b, c, kind) => E.push([a, b, Math.hypot(this.x[a] - this.x[b], this.y[a] - this.y[b]) * (kind === 0 ? o.slack ?? 1 : 1), c, kind]);
    for (let j = 0; j <= o.ny; j++) for (let i = 0; i <= o.nx; i++) {
      if (i < o.nx) add(this.id(i, j), this.id(i + 1, j), 1e-6, 0);
      if (j < o.ny) add(this.id(i, j), this.id(i, j + 1), 1e-6, 0);
      if (i < o.nx && j < o.ny) { add(this.id(i, j), this.id(i + 1, j + 1), 2e-3, 1); add(this.id(i + 1, j), this.id(i, j + 1), 2e-3, 1); }
      if (i + 2 <= o.nx) add(this.id(i, j), this.id(i + 2, j), 4e-2, 2);
      if (j + 2 <= o.ny) add(this.id(i, j), this.id(i, j + 2), 4e-2, 2);
    }
    this.ne = E.length; this.ea = Int32Array.from(E, (e) => e[0]); this.eb = Int32Array.from(E, (e) => e[1]);
    this.el = Float64Array.from(E, (e) => e[2]); this.ec = Float64Array.from(E, (e) => e[3]); this.ek = Uint8Array.from(E, (e) => e[4]); this.on = new Uint8Array(E.length).fill(1);
    this.quad = new Uint8Array(o.nx * o.ny).fill(1);
    this.torn = 0; this.ms = 0; this.events = [];
  }
  step(dt, time) {
    const t0 = performance.now(), { x, y, z, px, py, pz, vx, vy, vz, im, n, ea, eb, el, ec, on, ek } = this, h = dt / this.substeps, g = this.world.gravity;
    const { x: wx, z: wz, gust } = this.wind, damp = Math.exp(-this.damping * h), D = 2.6;
    this.normals();
    for (let s = 0; s < this.substeps; s++) {
      const t = time + s * h;
      for (let i = 0; i < n; i++) {
        if (!im[i]) { px[i] = x[i]; py[i] = y[i]; pz[i] = z[i]; continue; }
        // 風圧は法線方向の相対風速に比例（面が風を受けた向きに押される）
        const q = 1 + gust * noise(x[i] * 0.5, y[i] * 0.5, t), rx = wx * q - vx[i], ry = 0.25 * wx * gust * noise(y[i], x[i], t * 1.3) - vy[i], rz = wz * noise(x[i] * 0.8 + 7, y[i] * 0.6, t * 1.2) - vz[i];
        const f = (rx * this.nmx[i] + ry * this.nmy[i] + rz * this.nmz[i]) * D;
        vx[i] = (vx[i] + (f * this.nmx[i] + rx * 0.35) * h) * damp; vy[i] = (vy[i] + (g + f * this.nmy[i] + ry * 0.1) * h) * damp; vz[i] = (vz[i] + f * this.nmz[i] * h) * damp;
        px[i] = x[i]; py[i] = y[i]; pz[i] = z[i];
        x[i] += vx[i] * h; y[i] += vy[i] * h; z[i] += vz[i] * h;
      }
      const ih2 = 1 / (h * h);
      for (let k = 0; k < this.ne; k++) {
        if (!on[k]) continue;
        const a = ea[k], b = eb[k], w = im[a] + im[b]; if (!w) continue;
        const dx = x[b] - x[a], dy = y[b] - y[a], dz = z[b] - z[a], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        if (l > el[k] * this.tear) { this.cut(k); continue; }
        const c = (l - el[k]) / (w + ec[k] * ih2) / l;
        x[a] += im[a] * c * dx; y[a] += im[a] * c * dy; z[a] += im[a] * c * dz;
        x[b] -= im[b] * c * dx; y[b] -= im[b] * c * dy; z[b] -= im[b] * c * dz;
      }
      this.collide(h);
      for (let i = 0; i < n; i++) if (im[i]) { vx[i] = (x[i] - px[i]) / h; vy[i] = (y[i] - py[i]) / h; vz[i] = (z[i] - pz[i]) / h; }
    }
    this.normals();
    this.ms = performance.now() - t0;
  }
  /** 剛体の円を「球」とみなして布を膨らませる。反作用は剛体へ返す */
  collide(h) {
    const w = this.world, { x, y, z, im, n } = this;
    for (let s = 0; s < w.ns; s++) {
      const b = w.sBody[s];
      if (!w.alive[b] || w.sCount[s] || w.type[b] !== DYNAMIC) continue;
      const cx = w.wx[s], cy = w.wy[s], r = w.sr[s] + 0.03; let ix = 0, iy = 0;
      for (let i = 0; i < n; i++) {
        if (!im[i]) continue;
        const dx = x[i] - cx, dy = y[i] - cy, d2 = dx * dx + dy * dy + z[i] * z[i];
        if (d2 >= r * r) continue;
        const d = Math.sqrt(d2) || 1e-9, k = (r - d) / d;
        const mx = dx * k, my = dy * k; x[i] += mx; y[i] += my; z[i] += (z[i] < 0 ? -1 : 1) * Math.max(Math.abs(z[i] * k), 0.001);
        ix -= mx * this.pointMass / h; iy -= my * this.pointMass / h;
      }
      if (ix || iy) { w.wake(b); const lim = w.mass[b] * 0.8, l = Math.hypot(ix, iy), q = l > lim ? lim / l : 1; w.vx[b] += ix * q * w.im[b]; w.vy[b] += iy * q * w.im[b]; }
    }
  }
  normals() {
    const { nx, ny, x, y, z } = this, W = nx + 1;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const k = j * W + i, l = i ? k - 1 : k, r = i < nx ? k + 1 : k, u = j ? k - W : k, d = j < ny ? k + W : k;
      const ax = x[r] - x[l], ay = y[r] - y[l], az = z[r] - z[l], bx = x[u] - x[d], by = y[u] - y[d], bz = z[u] - z[d];
      let nX = ay * bz - az * by, nY = az * bx - ax * bz, nZ = ax * by - ay * bx; const q = (nZ < 0 ? -1 : 1) / (Math.hypot(nX, nY, nZ) || 1);
      this.nmx[k] = nX * q; this.nmy[k] = nY * q; this.nmz[k] = nZ * q;
    }
  }
  /** 拘束を切り、その拘束が属する布片を消す（裂け目になる）。斜めや曲げを残すと、切れた布が糸を引いてしまう */
  cut(k) {
    if (!this.on[k]) return; this.on[k] = 0;
    const a = this.ea[k], b = this.eb[k], W = this.nx + 1, i = Math.min(a % W, b % W), j = (a / W) | 0;
    if (this.ek[k] === 2) return; // 曲げ拘束は面を持たない
    if (i < this.nx && j < this.ny) this.quad[j * this.nx + i] = 0;
    if (this.ek[k] === 1) return;
    this.torn++;
    if (this.events.length < 60) this.events.push([(this.x[a] + this.x[b]) / 2, (this.y[a] + this.y[b]) / 2]);
  }
  /** 線分 (ax,ay)-(bx,by) と交差する拘束をすべて切る */
  slice(ax, ay, bx, by) {
    const o = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px); let c = 0;
    for (let k = 0; k < this.ne; k++) {
      if (!this.on[k]) continue;
      const p = this.ea[k], q = this.eb[k], X = this.x, Y = this.y;
      if (o(ax, ay, bx, by, X[p], Y[p]) * o(ax, ay, bx, by, X[q], Y[q]) < 0 && o(X[p], Y[p], X[q], Y[q], ax, ay) * o(X[p], Y[p], X[q], Y[q], bx, by) < 0) { this.cut(k); c++; }
    }
    return c;
  }
  blast(cx, cy, r, v) { for (let i = 0; i < this.n; i++) { const dx = this.x[i] - cx, dy = this.y[i] - cy, d = Math.hypot(dx, dy); if (d < r && this.im[i]) { const k = v * (1 - d / r) / (d + 0.1); this.vx[i] += dx * k; this.vy[i] += dy * k; this.vz[i] += v * (1 - d / r) * 0.6; } } }
}

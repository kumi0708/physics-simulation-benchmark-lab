// 粒子法の水：PBF（Position Based Fluids）
// 密度拘束 ρi/ρ0 - 1 <= 0 を位置補正で解く。剛体とは双方向に連成し、
// 浮力は「水圧で押された粒子が剛体を押し返す撃力」から自然に生まれる。
import { STRIDE } from './collide.js';
import { DYNAMIC } from './world.js';

export class Fluid {
  constructor(o) {
    this.world = o.world;
    this.spacing = o.spacing ?? 0.12;                 // 静止時の粒子間隔
    this.H = this.spacing * 2.1;                      // 影響半径
    this.density = o.density ?? 1000;                 // 剛体の density と同じ単位
    this.max = o.max ?? 6000;
    this.iterations = o.iterations ?? 3; this.substeps = o.substeps ?? 3;
    this.viscosity = o.viscosity ?? 0.02; this.sor = o.sor ?? 0.5; // 緩和係数。1 だと深い水柱が圧縮の反動で噴き上がる
    this.box = o.box;                                 // {x0,y0,x1,y1}
    const N = this.max, f = () => new Float64Array(N);
    this.n = 0;
    this.x = f(); this.y = f(); this.vx = f(); this.vy = f(); this.px = f(); this.py = f();
    this.lambda = f(); this.rho = f(); this.ddx = f(); this.ddy = f(); this.foam = new Float32Array(N);
    this.mass = this.density * this.spacing * this.spacing;
    this.gw = Math.ceil((this.box.x1 - this.box.x0) / this.H) + 2; this.gh = Math.ceil((this.box.y1 - this.box.y0) / this.H) + 2;
    this.start = new Int32Array(this.gw * this.gh + 1); this.items = new Int32Array(N); this.cellOf = new Int32Array(N);
    this.nbr = new Int32Array(N * 40); this.nn = new Int32Array(N);
    // 正方格子に並べたときの密度を ρ0 とする（カーネルの正規化定数が不要になる）
    const H = this.H, d = this.spacing; let r0 = 0;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const r2 = (i * i + j * j) * d * d; if (r2 < H * H) r0 += (1 - r2 / (H * H)) ** 3; }
    this.rho0 = r0;
    this.ms = 0;
  }
  add(x, y, vx = 0, vy = 0) {
    if (this.n >= this.max) return;
    const i = this.n++; this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.foam[i] = 0;
  }
  fill(x0, y0, x1, y1) {
    const d = this.spacing;
    for (let y = y0 + d / 2; y < y1; y += d) for (let x = x0 + d / 2; x < x1; x += d) this.add(x + (Math.sin(y * 91 + x * 37)) * d * 0.05, y);
  }

  grid() {
    const { px, py, start, items, cellOf, gw, box, H, n } = this, inv = 1 / H;
    start.fill(0);
    for (let i = 0; i < n; i++) { const c = cellOf[i] = (((py[i] - box.y0) * inv + 1) | 0) * gw + (((px[i] - box.x0) * inv + 1) | 0); start[c]++; }
    let a = 0; for (let i = 0; i < start.length; i++) { a += start[i]; start[i] = a; }
    for (let i = n - 1; i >= 0; i--) items[--start[cellOf[i]]] = i;
  }
  neighbours() {
    const { px, py, start, items, cellOf, gw, H, n, nbr, nn } = this, H2 = H * H;
    for (let i = 0; i < n; i++) {
      let k = i * 40; const e = k + 40, x = px[i], y = py[i], c = cellOf[i];
      for (let gy = -gw; gy <= gw; gy += gw) {
        const a = Math.max(0, c + gy - 1), b = Math.min(start.length - 1, c + gy + 2);
        for (let q = start[a]; q < start[b] && k < e; q++) { const j = items[q]; if (j === i) continue; const dx = x - px[j], dy = y - py[j]; if (dx * dx + dy * dy < H2) nbr[k++] = j; }
      }
      nn[i] = k - i * 40;
    }
  }

  step(dt) {
    const t0 = performance.now(), h = dt / this.substeps, w = this.world, { box, H, n } = this;
    const { x, y, vx, vy, px, py, lambda, rho, ddx, ddy, nbr, nn } = this;
    const g = w.gravity, H2 = H * H, r0 = this.rho0, pad = this.spacing * 0.5, eps = 60 / H2 * 0.02;
    const nb = w.nb; this.v0 ??= [0, 1, 2].map(() => new Float64Array(w.maxBodies));
    for (let s = 0; s < this.substeps; s++) {
      this.v0[0].set(w.vx.subarray(0, nb)); this.v0[1].set(w.vy.subarray(0, nb)); this.v0[2].set(w.w.subarray(0, nb));
      for (let i = 0; i < n; i++) {
        vy[i] += g * h;
        const v = Math.hypot(vx[i], vy[i]), lim = 0.45 * H / h; if (v > lim) { vx[i] *= lim / v; vy[i] *= lim / v; }
        px[i] = x[i] + vx[i] * h; py[i] = y[i] + vy[i] * h;
        if (px[i] < box.x0 + pad) px[i] = box.x0 + pad; else if (px[i] > box.x1 - pad) px[i] = box.x1 - pad;
        if (py[i] < box.y0 + pad) py[i] = box.y0 + pad; else if (py[i] > box.y1 - pad) py[i] = box.y1 - pad;
      }
      this.grid(); this.neighbours();
      for (let it = 0; it < this.iterations; it++) {
        // λ：密度拘束のラグランジュ乗数
        for (let i = 0; i < n; i++) {
          let r = 1, gx = 0, gy = 0, g2 = 0; const xi = px[i], yi = py[i];
          for (let k = i * 40, e = k + nn[i]; k < e; k++) {
            const j = nbr[k], dx = xi - px[j], dy = yi - py[j], q = 1 - (dx * dx + dy * dy) / H2;
            if (q <= 0) continue;
            r += q * q * q;
            const c = -6 * q * q / H2 / r0, ax = c * dx, ay = c * dy;
            gx += ax; gy += ay; g2 += ax * ax + ay * ay;
          }
          rho[i] = r / r0;
          const C = rho[i] - 1;
          lambda[i] = C > 0 ? -C * this.sor / (g2 + gx * gx + gy * gy + eps) : 0;
        }
        for (let i = 0; i < n; i++) {
          let ax = 0, ay = 0; const xi = px[i], yi = py[i], li = lambda[i];
          for (let k = i * 40, e = k + nn[i]; k < e; k++) {
            const j = nbr[k], dx = xi - px[j], dy = yi - py[j], q = 1 - (dx * dx + dy * dy) / H2;
            if (q <= 0) continue;
            const q3 = q * q * q, c = (li + lambda[j] - 0.00004 * q3 * q3) * -6 * q * q / H2 / r0; // 末尾は粒子の団子化を防ぐ人工圧力
            ax += c * dx; ay += c * dy;
          }
          ddx[i] = ax; ddy[i] = ay;
        }
        for (let i = 0; i < n; i++) {
          px[i] += ddx[i]; py[i] += ddy[i];
          if (px[i] < box.x0 + pad) px[i] = box.x0 + pad; else if (px[i] > box.x1 - pad) px[i] = box.x1 - pad;
          if (py[i] < box.y0 + pad) py[i] = box.y0 + pad; else if (py[i] > box.y1 - pad) py[i] = box.y1 - pad;
        }
        this.couple(h);
      }
      const inv = 1 / h;
      for (let i = 0; i < n; i++) { vx[i] = (px[i] - x[i]) * inv; vy[i] = (py[i] - y[i]) * inv; x[i] = px[i]; y[i] = py[i]; }
      // XSPH 粘性：近傍の平均速度へ寄せて流れをそろえる
      const c = this.viscosity;
      for (let i = 0; i < n; i++) {
        let ax = 0, ay = 0;
        for (let k = i * 40, e = k + nn[i]; k < e; k++) { const j = nbr[k], dx = x[i] - x[j], dy = y[i] - y[j], q = 1 - (dx * dx + dy * dy) / H2; if (q > 0) { ax += (vx[j] - vx[i]) * q; ay += (vy[j] - vy[i]) * q; } }
        ddx[i] = ax * c; ddy[i] = ay * c;
        // 泡：密度が低く、周囲との速度差が大きい場所に発生
        const tr = Math.hypot(ax, ay) / (nn[i] + 1);
        this.foam[i] = Math.max(this.foam[i] - h * 0.7, Math.min(1, (tr - 0.25) * (nn[i] < 12 ? 0.55 : 0.12)));
      }
      for (let i = 0; i < n; i++) { vx[i] += ddx[i]; vy[i] += ddy[i]; }
    }
    this.ms = performance.now() - t0;
  }

  /** 剛体との連成。粒子を形状の外へ押し出し、その反作用を剛体へ返す */
  couple(h) {
    const { world: w, px, py, x, y, start, items, gw, gh, box, H } = this, inv = 1 / H, R = this.spacing * 0.5, [vx0, vy0, w0] = this.v0;
    for (let s = 0; s < w.ns; s++) {
      const b = w.sBody[s];
      if (!w.alive[b]) continue;
      const gx0 = Math.max(0, ((w.minx[s] - R - box.x0) * inv | 0)), gx1 = Math.min(gw - 1, ((w.maxx[s] + R - box.x0) * inv + 2) | 0);
      const gy0 = Math.max(0, ((w.miny[s] - R - box.y0) * inv | 0)), gy1 = Math.min(gh - 1, ((w.maxy[s] + R - box.y0) * inv + 2) | 0);
      if (gx1 < 0 || gy1 < 0 || gx0 >= gw || gy0 >= gh || gx0 > gx1) continue;
      const cnt = w.sCount[s], k0 = s * STRIDE, dyn = w.type[b] === DYNAMIC, im = w.im[b], ii = w.ii[b];
      for (let gy = gy0; gy <= gy1; gy++) for (let q = start[gy * gw + gx0], e = start[gy * gw + gx1 + 1]; q < e; q++) {
        const i = items[q]; let d, nx, ny;
        if (cnt) {
          d = -Infinity;
          for (let k = k0, ke = k0 + cnt * 2; k < ke; k += 2) { const t = w.wn[k] * (px[i] - w.wv[k]) + w.wn[k + 1] * (py[i] - w.wv[k + 1]); if (t > d) { d = t; nx = w.wn[k]; ny = w.wn[k + 1]; if (d > R) break; } }
          d -= R;
        } else { nx = px[i] - w.wx[s]; ny = py[i] - w.wy[s]; const l = Math.hypot(nx, ny) || 1e-9; nx /= l; ny /= l; d = l - w.sr[s] - R; }
        if (d >= 0) continue;
        // 先に処理した粒子の反作用で剛体が退いたぶんを差し引く。これがないと
        // 軽い剛体が全粒子から重複して押され、水面から飛び出してしまう
        if (dyn) { const dw = w.w[b] - w0[b]; d -= ((w.vx[b] - vx0[b] - dw * (py[i] - w.y[b])) * nx + (w.vy[b] - vy0[b] + dw * (px[i] - w.x[b])) * ny) * h; if (d >= 0) continue; }
        // 粒子と剛体の逆質量比で押し出し量を分配する
        const rx = px[i] - w.x[b], ry = py[i] - w.y[b], rn = rx * ny - ry * nx;
        const ipm = 1 / this.mass, k = ipm / (ipm + im + ii * rn * rn);
        const push = -d * k;
        px[i] += nx * push; py[i] += ny * push;
        if (dyn) {
          const jn = this.mass * push / h;
          if (jn > this.mass * 0.05) w.wake(b);
          // 表面での引きずり（接線方向の摩擦）
          const tx = -ny, ty = nx, vt = ((px[i] - x[i]) * tx + (py[i] - y[i]) * ty) / h - ((w.vx[b] - w.w[b] * ry) * tx + (w.vy[b] + w.w[b] * rx) * ty);
          const jt = Math.max(-jn * 0.15, Math.min(jn * 0.15, vt * this.mass * 0.05));
          const jx = -nx * jn + tx * jt, jy = -ny * jn + ty * jt;
          w.vx[b] += jx * im; w.vy[b] += jy * im; w.w[b] += (rx * jy - ry * jx) * ii;
        }
      }
    }
  }
  blast(cx, cy, r, v) { for (let i = 0; i < this.n; i++) { const dx = this.x[i] - cx, dy = this.y[i] - cy, d = Math.hypot(dx, dy); if (d < r) { const k = v * (1 - d / r) / (d + 0.05); this.vx[i] += dx * k; this.vy[i] += dy * k; this.foam[i] = 1; } } }
}

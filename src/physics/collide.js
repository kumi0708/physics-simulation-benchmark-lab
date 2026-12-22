// 衝突判定（ナローフェーズ）
// 凸多角形同士は SAT（分離軸定理）+ クリッピング、円は最近点で判定する。
// ガベージを出さないように結果は使い回しの manifold オブジェクトへ書き込む。

export const MAX_VERTS = 8;
export const STRIDE = MAX_VERTS * 2;

/** 判定結果。法線は常に A → B を向く */
export const manifold = {
  n: 0, nx: 0, ny: 0,
  x: new Float64Array(2), y: new Float64Array(2),
  s: new Float64Array(2), id: new Int32Array(2),
};

let bestEdge = 0;

/** 多角形 A の各辺について B の最深点を調べ、分離が最大になる辺を返す */
function maxSeparation(va, na, a, ca, vb, b, cb, margin) {
  let best = -Infinity;
  for (let i = 0; i < ca; i++) {
    const nx = na[a + i * 2], ny = na[a + i * 2 + 1];
    const off = nx * va[a + i * 2] + ny * va[a + i * 2 + 1];
    let min = Infinity;
    for (let j = 0; j < cb; j++) {
      const d = nx * vb[b + j * 2] + ny * vb[b + j * 2 + 1];
      if (d < min) min = d;
    }
    const s = min - off;
    if (s > best) { best = s; bestEdge = i; if (s > margin) return s; }
  }
  return best;
}

/**
 * 凸多角形 vs 凸多角形
 * v: ワールド頂点配列, n: ワールド法線配列, a/b: 先頭オフセット, ca/cb: 頂点数
 */
export function collidePolys(v, n, a, ca, b, cb, margin) {
  const m = manifold;
  m.n = 0;
  const sa = maxSeparation(v, n, a, ca, v, b, cb, margin);
  if (sa > margin) return 0;
  const ea = bestEdge;
  const sb = maxSeparation(v, n, b, cb, v, a, ca, margin);
  if (sb > margin) return 0;
  const eb = bestEdge;

  // 基準多角形 r と入射多角形 q を決める（僅差なら A を優先しチラつきを防ぐ）
  let r = a, cr = ca, er = ea, q = b, cq = cb, flip = 0;
  if (sb > sa + 0.0008) { r = b; cr = cb; er = eb; q = a; cq = ca; flip = 1; }

  const nx = n[r + er * 2], ny = n[r + er * 2 + 1];
  let iq = 0, min = Infinity;
  for (let j = 0; j < cq; j++) {
    const d = nx * n[q + j * 2] + ny * n[q + j * 2 + 1];
    if (d < min) { min = d; iq = j; }
  }
  const er2 = er + 1 < cr ? er + 1 : 0, iq2 = iq + 1 < cq ? iq + 1 : 0;
  const v1x = v[r + er * 2], v1y = v[r + er * 2 + 1];
  const v2x = v[r + er2 * 2], v2y = v[r + er2 * 2 + 1];
  const tx = -ny, ty = nx; // 反時計回りの辺方向
  const lo = tx * v1x + ty * v1y, hi = tx * v2x + ty * v2y;

  // 入射辺は逆向きなので p2 → p1 の順で接線方向に増加する
  let p1x = v[q + iq2 * 2], p1y = v[q + iq2 * 2 + 1];
  let p2x = v[q + iq * 2], p2y = v[q + iq * 2 + 1];
  const t1 = tx * p1x + ty * p1y, t2 = tx * p2x + ty * p2y;
  const dt = t2 - t1;
  if (t1 > hi || t2 < lo) return 0;
  const ox = p1x, oy = p1y, dx = p2x - p1x, dy = p2y - p1y;
  if (t1 < lo && dt > 1e-9) { const f = (lo - t1) / dt; p1x = ox + dx * f; p1y = oy + dy * f; }
  if (t2 > hi && dt > 1e-9) { const f = (hi - t1) / dt; p2x = ox + dx * f; p2y = oy + dy * f; }

  const s1 = nx * (p1x - v1x) + ny * (p1y - v1y);
  const s2 = nx * (p2x - v1x) + ny * (p2y - v1y);
  let k = 0;
  if (s1 <= margin) {
    m.x[k] = p1x - nx * s1 * 0.5; m.y[k] = p1y - ny * s1 * 0.5; m.s[k] = s1;
    m.id[k] = (er << 8) | (iq << 2) | (flip << 1); k++;
  }
  if (s2 <= margin) {
    m.x[k] = p2x - nx * s2 * 0.5; m.y[k] = p2y - ny * s2 * 0.5; m.s[k] = s2;
    m.id[k] = (er << 8) | (iq << 2) | (flip << 1) | 1; k++;
  }
  m.n = k;
  if (flip) { m.nx = -nx; m.ny = -ny; } else { m.nx = nx; m.ny = ny; }
  return k;
}

/** 凸多角形 A vs 円 B */
export function collidePolyCircle(v, n, a, ca, cx, cy, radius, margin) {
  const m = manifold;
  m.n = 0;
  let best = -Infinity, e = 0;
  for (let i = 0; i < ca; i++) {
    const s = n[a + i * 2] * (cx - v[a + i * 2]) + n[a + i * 2 + 1] * (cy - v[a + i * 2 + 1]);
    if (s > best) { best = s; e = i; }
  }
  if (best - radius > margin) return 0;
  const e2 = e + 1 < ca ? e + 1 : 0;
  const ax = v[a + e * 2], ay = v[a + e * 2 + 1], bx = v[a + e2 * 2], by = v[a + e2 * 2 + 1];
  let nx = n[a + e * 2], ny = n[a + e * 2 + 1], s = best;
  if (best > 1e-9) {
    // 中心が外側：辺の端点に近い場合は頂点との距離で判定する
    let vx = 0, vy = 0, corner = false;
    if ((cx - ax) * (bx - ax) + (cy - ay) * (by - ay) < 0) { vx = ax; vy = ay; corner = true; }
    else if ((cx - bx) * (ax - bx) + (cy - by) * (ay - by) < 0) { vx = bx; vy = by; corner = true; }
    if (corner) {
      const dx = cx - vx, dy = cy - vy, d = Math.hypot(dx, dy);
      if (d - radius > margin) return 0;
      if (d > 1e-9) { nx = dx / d; ny = dy / d; s = d; }
    }
  }
  s -= radius;
  m.n = 1; m.nx = nx; m.ny = ny; m.s[0] = s; m.id[0] = 0;
  m.x[0] = cx - nx * (radius + s * 0.5); m.y[0] = cy - ny * (radius + s * 0.5);
  return 1;
}

/** 円 vs 円 */
export function collideCircles(ax, ay, ra, bx, by, rb, margin) {
  const m = manifold;
  m.n = 0;
  const dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy, lim = ra + rb + margin;
  if (d2 > lim * lim) return 0;
  const d = Math.sqrt(d2);
  const nx = d > 1e-9 ? dx / d : 0, ny = d > 1e-9 ? dy / d : 1, s = d - ra - rb;
  m.n = 1; m.nx = nx; m.ny = ny; m.s[0] = s; m.id[0] = 0;
  m.x[0] = ax + nx * (ra + s * 0.5); m.y[0] = ay + ny * (ra + s * 0.5);
  return 1;
}

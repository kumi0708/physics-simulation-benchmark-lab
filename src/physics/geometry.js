// 形状生成と乱数、ボロノイ破砕

/** 再現性のある乱数（mulberry32） */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const boxVerts = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];

/** 面積・重心・（重心まわりの）単位密度の慣性モーメント */
export function polyMass(p) {
  let area = 0, cx = 0, cy = 0, I = 0;
  const ox = p[0][0], oy = p[0][1];
  for (let i = 1; i < p.length - 1; i++) {
    const ax = p[i][0] - ox, ay = p[i][1] - oy, bx = p[i + 1][0] - ox, by = p[i + 1][1] - oy;
    const d = ax * by - ay * bx, tri = d / 2;
    area += tri;
    cx += tri * (ax + bx) / 3; cy += tri * (ay + by) / 3;
    I += (d / 12) * (ax * ax + ax * bx + bx * bx + ay * ay + ay * by + by * by);
  }
  cx /= area; cy /= area;
  I -= area * (cx * cx + cy * cy);
  return { area, cx: cx + ox, cy: cy + oy, I };
}

/** 凸包（アンドリューのモノトーンチェイン、反時計回り） */
export function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 1e-9) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return half(p).concat(half(p.reverse()));
}

/** 岩のような不規則な凸多角形 */
export function rockVerts(r, rand, n = 7) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + rand() * 0.7) / n) * Math.PI * 2, d = r * (0.78 + rand() * 0.3);
    pts.push([Math.cos(a) * d, Math.sin(a) * d * 0.88]);
  }
  return hull(pts);
}

/** 半平面 dot(n, p) <= c で凸多角形を切り取る */
function clip(poly, nx, ny, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/**
 * ボロノイ破砕：母点ごとに「他の母点との垂直二等分線」で多角形を切っていく。
 * 得られるセルは必ず凸なので、そのまま衝突形状に使える。
 */
export function voronoi(poly, sites, gap = 0.004) {
  const cells = [];
  for (let i = 0; i < sites.length; i++) {
    let cell = poly;
    for (let j = 0; j < sites.length && cell.length; j++) {
      if (i === j) continue;
      const dx = sites[j][0] - sites[i][0], dy = sites[j][1] - sites[i][1], d = Math.hypot(dx, dy);
      if (d < 1e-6) continue;
      const nx = dx / d, ny = dy / d;
      const c = nx * (sites[i][0] + sites[j][0]) / 2 + ny * (sites[i][1] + sites[j][1]) / 2 - gap / 2;
      cell = clip(cell, nx, ny, c);
    }
    // 短すぎる辺を畳み、頂点数を 8 以下に抑える
    const p = [];
    for (const q of cell) if (!p.length || Math.hypot(q[0] - p[p.length - 1][0], q[1] - p[p.length - 1][1]) > 0.02) p.push(q);
    while (p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) <= 0.02) p.pop();
    while (p.length > 8) p.splice(1 + ((p.length / 2) | 0), 1);
    if (p.length >= 3 && polyMass(p).area > 1e-3) cells.push(p);
  }
  return cells;
}

/** 矩形をボロノイ片に割る。戻り値は矩形中心を原点とする頂点列 */
export function shatterBox(w, h, count, rand) {
  const sites = [];
  for (let i = 0; i < count; i++) sites.push([(rand() - 0.5) * w, (rand() - 0.5) * h]);
  return voronoi(boxVerts(w, h), sites);
}

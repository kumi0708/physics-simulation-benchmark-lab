// 描画なしで各シーンを回し、物理だけの計算時間を測る。使い方: node tools/bench.mjs [scene] [seconds]
import os from 'node:os';
import fs from 'node:fs';
import { scenes } from '../src/scenes/index.js';
import { Sim } from '../src/sim.js';
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : null, sec = +(process.argv[3] ?? 12), out = [];
for (const s of scenes) {
  if (only && s.id !== only) continue;
  const sim = new Sim(s), ms = []; let peakC = 0, bodies = 0, pen = 0;
  for (let i = 0; i < sec * 60; i++) { const t = performance.now(); sim.step(); ms.push(performance.now() - t); const q = sim.stats(); peakC = Math.max(peakC, q.contacts); bodies = Math.max(bodies, q.bodies); const w = sim.worlds.at(-1); if (i % 10 === 0) pen = Math.max(pen, w.maxPenetration()); }
  const q = sim.stats(), srt = ms.slice().sort((a, b) => a - b);
  const r = { id: s.id, bodies, contacts: peakC, bonds: q.bonds, broken: q.broken, particles: q.particles, cloth: q.clothNodes, mean: +(ms.reduce((a, b) => a + b) / ms.length).toFixed(2), p95: +srt[(srt.length * 0.95) | 0].toFixed(2), max: +srt.at(-1).toFixed(1), awake: q.awake, pen: +pen.toFixed(3) };
  if (sim.measure) r.roofDrop = sim.measure.before.map((x) => +x.toFixed(3)); if (sim.stage !== undefined) r.stage = sim.stage;
  out.push(r); console.log(JSON.stringify(r));
}
if (!only) fs.writeFileSync('docs/benchmark.json', JSON.stringify({ cpu: os.cpus()[0].model, node: process.version, seconds: sec, results: out }, null, 2));

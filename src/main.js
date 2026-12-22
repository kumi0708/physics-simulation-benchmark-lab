import { Sim } from './sim.js';
import { Renderer, PASSES } from './render/renderer.js';
import { scenes, byId } from './scenes/index.js';

const T = {
  ja: { grab: 'つかむ', ball: '球を落とす', blast: '爆風', cut: '切る', reset: 'やり直す', pause: '止める', play: '動かす', step: 'コマ送り', panel: '計測と設定', pass: '描画パス', speed: '再生速度', gravity: '重力', quality: '画質', source: 'GitHub', lang: 'English',
    bodies: '剛体（起きている数）', contacts: '接触', bonds: '結合（破断）', particles: '水の粒子', cloth: '布の質点', phys: '物理', fps: '描画', q: ['軽い', '標準', '高精細'],
    passes: ['完成画', 'アルベド', '法線', '距離場（SDF）', '影と遮蔽', '光だけ', '煙の濃度と温度', '煙の速度', '水の厚みと泡'], title: '2D物理シミュレーション・ラボ' },
  en: { grab: 'Grab', ball: 'Drop ball', blast: 'Blast', cut: 'Cut', reset: 'Restart', pause: 'Pause', play: 'Play', step: 'Step', panel: 'Stats and settings', pass: 'Render pass', speed: 'Speed', gravity: 'Gravity', quality: 'Quality', source: 'GitHub', lang: '日本語',
    bodies: 'Bodies (awake)', contacts: 'Contacts', bonds: 'Bonds (broken)', particles: 'Water particles', cloth: 'Cloth nodes', phys: 'Physics', fps: 'Display', q: ['Light', 'Standard', 'Sharp'],
    passes: ['Final image', 'Albedo', 'Normals', 'Distance field (SDF)', 'Shadow and occlusion', 'Light only', 'Smoke density and heat', 'Smoke velocity', 'Water thickness and foam'], title: '2D Physics Simulation Lab' },
};
const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), capture = q.has('capture');
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できない環境では何もしない */ } } };
let lang = q.get('lang') ?? store.get('lang') ?? ((navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en'); if (!T[lang]) lang = 'ja';
const t = (k) => T[lang][k];

let R; try { R = new Renderer($('gl')); } catch (e) { $('error').hidden = false; $('error').textContent = e.message; throw e; }
const hud = $('hud').getContext('2d'), graph = $('graph').getContext('2d'), history = new Float32Array(110);
let sim, scene, tool = 'grab', paused = false, speed = 1, acc = 0, last = 0, fps = 60, dirty = true;
let autoCut = false; // 布シーンで自動的に「切る」へ替えたか。離れるときに「つかむ」へ戻す
let slow = 0, autoQuality = store.get('quality') === null;
let quality = +(store.get('quality') ?? (matchMedia('(pointer:coarse)').matches ? 0 : 1)); const QS = [0.55, 1, 1.6];

function layout() {
  const w = innerWidth, h = innerHeight, small = w < 760; R.quality = capture ? +(q.get('q') ?? 1) : QS[quality];
  R.resize(w, h, capture ? +(q.get('dpr') ?? 1) : devicePixelRatio || 1, scene.view, capture ? undefined : { l: 0, r: 0, t: small ? 110 : 12, b: small ? 118 : 104 });
  R.setBackdrop((c, v, m, mv) => scene.paint(c, v, m, mv)); const s = Math.min(2, devicePixelRatio || 1); $('hud').width = w * s; $('hud').height = h * s; dirty = true;
}
const view = (w, h) => { const v = R.view, s = w / (v.hw * 2); return { w, h, s, X: (x) => (x - v.cx + v.hw) * s, Y: (y) => (v.cy + v.hh - y) * s }; };
const toWorld = (e) => { const v = R.view; return [(e.clientX / innerWidth * 2 - 1) * v.hw + v.cx, (1 - e.clientY / innerHeight * 2) * v.hh + v.cy]; };

function load(id, push = true) {
  scene = byId(id) ?? scenes[0]; restart(); layout(); caption();
  document.querySelectorAll('#scenes button').forEach((b) => { const on = b.dataset.id === scene.id; b.setAttribute('aria-current', on); if (on && !capture) b.parentElement.scrollTo({ left: b.offsetLeft - innerWidth / 2 + b.offsetWidth / 2 }); });
  if (push && !capture) history_('#' + scene.id);
}
const history_ = (h) => window.history.replaceState(null, '', h);
function restart() { sim = new Sim(scene); $('gravity').value = 9.8; $('gravityOut').textContent = '9.8'; if (R.t.vel) R.clearSmoke(); $('labels').replaceChildren(...sim.labels.map((l) => { const d = document.createElement('div'); d.className = `label ${l.tone}`; l.el = d; return d; })); acc = 0; dirty = true; if (scene.id === 'cloth') { if (tool === 'grab') { setTool('cut'); autoCut = true; } } else if (autoCut) { setTool('grab'); autoCut = false; } }
function caption() { $('title').textContent = scene[lang]; $('desc').textContent = lang === 'ja' ? scene.dja : scene.den; document.title = `${scene[lang]} | ${t('title')}`; }

// ---------------------------------------------------------------- UI
const TOOLS = ['grab', 'ball', 'blast', 'cut'];
function setTool(k) { tool = k; autoCut = false; $('gl').classList.toggle('aim', k !== 'grab'); document.querySelectorAll('#tools [role=radio]').forEach((b) => b.setAttribute('aria-checked', b.dataset.k === k)); }
function buildUi() {
  document.documentElement.lang = lang; document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); }); $('lang').textContent = t('lang'); $('panelToggle').textContent = t('panel');
  const btn = (k, f, role) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t(k); b.dataset.k = k; if (role) b.setAttribute('role', role); b.onclick = f; return b; };
  $('tools').replaceChildren(...TOOLS.map((k) => btn(k, () => setTool(k), 'radio')), document.createElement('i'), btn('reset', restart), btn('pause', () => { paused = !paused; pauseLabel(); }), btn('step', () => { paused = true; pauseLabel(); sim.step(); dirty = true; })); setTool(tool); pauseLabel();
  $('scenes').replaceChildren(...scenes.map((s) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = s.id; b.style.backgroundImage = `url(docs/images/thumb-${s.id}.webp)`; b.setAttribute('aria-current', s === scene); const n = document.createElement('span'); n.textContent = s[lang]; b.append(n); b.onclick = () => load(s.id); return b; }));
  const opts = (el, list, v) => { el.replaceChildren(...list.map((n, i) => new Option(n, i))); el.value = v; }; opts($('pass'), t('passes'), R.pass); opts($('quality'), t('q'), quality);
}
const pauseLabel = () => { const b = document.querySelector('#tools [data-k=pause]'); if (b) b.textContent = paused ? t('play') : t('pause'); };
$('lang').onclick = () => { lang = lang === 'ja' ? 'en' : 'ja'; store.set('lang', lang); buildUi(); caption(); };
$('panelToggle').onclick = () => { const c = $('panel').classList.toggle('closed'); $('panelToggle').setAttribute('aria-expanded', !c); };
$('pass').onchange = (e) => { R.pass = +e.target.value; dirty = true; }; $('quality').onchange = (e) => { quality = +e.target.value; autoQuality = false; store.set('quality', quality); layout(); };
$('speed').oninput = (e) => { speed = +e.target.value; $('speedOut').textContent = speed.toFixed(1) + '×'; };
$('gravity').oninput = (e) => { const g = +e.target.value; $('gravityOut').textContent = g.toFixed(1); for (const w of sim.worlds) { w.gravity = -g; for (let i = 0; i < w.nb; i++) w.wake(i); } };
addEventListener('keydown', (e) => { if (/INPUT|SELECT/.test(e.target.tagName)) return; const i = scenes.indexOf(scene); if (e.key === ' ' && e.target.tagName !== 'BUTTON') { paused = !paused; pauseLabel(); e.preventDefault(); } else if (e.key === 'r') restart(); else if (e.key === 'ArrowRight') load(scenes[(i + 1) % scenes.length].id); else if (e.key === 'ArrowLeft') load(scenes[(i + scenes.length - 1) % scenes.length].id); else if (/^[1-4]$/.test(e.key)) setTool(TOOLS[e.key - 1]); });
const cv = $('gl'); let down = false;
cv.onpointerdown = (e) => { down = true; cv.setPointerCapture(e.pointerId); cv.classList.add('busy'); sim.pointer('down', tool, ...toWorld(e)); dirty = true; };
cv.onpointermove = (e) => { if (down) sim.pointer('move', tool, ...toWorld(e)); };
cv.onpointerup = cv.onpointercancel = (e) => { down = false; cv.classList.remove('busy'); sim.pointer('up', tool, ...toWorld(e)); };
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layout, 120); }); addEventListener('hashchange', () => load(location.hash.slice(1), false));

// ---------------------------------------------------------------- 計測表示
function drawHud(ctx, w, h) { ctx.clearRect(0, 0, w, h); if (sim.overlay && R.pass === 0) sim.overlay(ctx, view(w, h)); }
let tick = 0;
function stats() {
  const s = sim.stats(); history.copyWithin(0, 1); history[history.length - 1] = s.ms; if (tick++ % 12) return;
  const n = (x) => x.toLocaleString('en-US'), rows = [[t('fps'), `${fps.toFixed(0)} fps`], [t('phys'), `${s.ms.toFixed(1)} ms`], [t('bodies'), `${n(s.bodies)} (${n(s.awake)})`], [t('contacts'), n(s.contacts)]];
  if (s.bonds + s.broken) rows.push([t('bonds'), `${n(s.bonds)} (${n(s.broken)})`]); if (s.particles) rows.push([t('particles'), n(s.particles)]); if (s.clothNodes) rows.push([t('cloth'), n(s.clothNodes)]);
  $('stats').replaceChildren(...rows.flatMap(([a, b]) => { const x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; y.textContent = b; return [x, y]; }));
  const W = 440, H = 88, k = H / 20; graph.clearRect(0, 0, W, H); graph.strokeStyle = 'rgba(255,255,255,.3)'; graph.setLineDash([4, 5]); graph.beginPath(); graph.moveTo(0, H - 16.7 * k); graph.lineTo(W, H - 16.7 * k); graph.stroke(); graph.setLineDash([]); graph.fillStyle = '#ffb45c'; history.forEach((v, i) => { const y = Math.min(H, v * k); graph.fillRect(i * 4, H - y, 3, y); });
  graph.fillStyle = 'rgba(255,255,255,.7)'; graph.font = '16px system-ui'; graph.fillText('16.7 ms', 2, 30);
}
function labels() { const v = view(innerWidth, innerHeight); for (const l of sim.labels) { l.el.style.left = v.X(l.x) + 'px'; l.el.style.top = Math.max(innerWidth < 760 ? 150 : 140, v.Y(l.y)) + 'px'; const s = `${l[lang]}|${l.v}`; if (l.s !== s) { l.s = s; l.el.textContent = l[lang]; const b = document.createElement('b'); b.textContent = (lang === 'ja' ? '衝突前の沈み ' : 'Sag before impact ') + (l.v ?? ''); l.el.append(b); } } }

function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (dt > 0) fps += (1 / dt - fps) * 0.05;
  // 描画が追いつかない環境では、画質を選んでいない限り自動で一段下げる
  if (autoQuality && quality > 0 && !document.hidden && dt < 0.1) { slow = fps < 40 ? slow + dt : 0; if (slow > 4) { slow = 0; quality--; $('quality').value = quality; layout(); } }
  let n = 0; if (!paused) { acc += dt * speed; while (acc >= 1 / 60 && n < 2) { sim.step(); acc -= 1 / 60; n++; } if (acc > 0.05) acc = 0; }
  if (n || dirty || down) { R.render(sim, n > 0); drawHud(hud, $('hud').width, $('hud').height); labels(); stats(); dirty = false; }
}

// ---------------------------------------------------------------- 起動
scene = byId(q.get('scene') ?? location.hash.slice(1)) ?? scenes[0]; if (innerWidth < 760) $('panelToggle').click(); buildUi(); load(scene.id, false);
if (capture) document.body.classList.add('capture');
else requestAnimationFrame((n) => { last = n; frame(n); });

/** README 用の画像生成と検証に使う API。1 ステップずつ決定的に進められる */
window.lab = {
  get sim() { return sim; }, R, scenes, load,
  run(n) { for (let i = 0; i < n; i++) { sim.step(); R.render(sim, true); } },
  shot(pass = 0, type = 'image/webp', quality_ = 0.9, W = 0) { R.pass = pass; R.render(sim, false); const g = $('gl'), c = document.createElement('canvas'), k = W ? W / g.width : 1; c.width = Math.round(g.width * k); c.height = Math.round(g.height * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(g, 0, 0, c.width, c.height); if (!pass && sim.overlay) sim.overlay(x, view(c.width, c.height)); R.pass = 0; return new Promise((r) => c.toBlob(r, type, quality_)); },
  async save(name, blob) { await fetch('/__save/' + name, { method: 'POST', body: blob }); return `${name} ${(blob.size / 1024) | 0}KB`; },
};

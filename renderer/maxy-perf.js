// Profiler de MaxyEngine (F3) et mesure reproductible des performances.
// Chargé par l'éditeur et par tools/banc, jamais dans un jeu exporté : sans ce module, window.__maxyPerf n'existe pas et le moteur ne mesure rien.
//
// Le moteur entoure ses parties de begin(catégorie) / end(). Les temps sont exclusifs : une partie appelée par une autre n'est comptée qu'une fois.

// Script classique et non module : un module chargé avant la table d'imports de three.js empêcherait la 3D de démarrer.
(function () {
'use strict';
const CATS = { rendu: 'Rendu', physique: 'Physique', mc: 'MaxyCode', js: 'JavaScript', py: 'Python', rt: 'Rattle', cpp: 'C++', cs: 'C#', souris: 'Visée souris', effets: 'Eau, météo, effets', autres: 'Autres' };
const SCRIPTS = ['mc', 'js', 'py', 'rt', 'cpp', 'cs'];
const now = () => performance.now();
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Moyenne des 1 % d'images les plus lentes (au moins une). */
const slowest = a => avg(a.slice().sort((x, y) => y - x).slice(0, Math.max(1, Math.round(a.length / 100))));

// ---------- Mémoire de la carte graphique ----------
// Le navigateur ne donne pas la mémoire utilisée : on additionne ce que le moteur demande (textures, tampons, surfaces) et on retire ce qu'il libère.
const BPP = { 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x8229: 1, 0x822B: 2, 0x822D: 2, 0x822F: 4, 0x822E: 4, 0x8230: 8, 0x8051: 4, 0x8C41: 4, 0x8C3A: 4, 0x8C3D: 4, 0x8059: 4,
  0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x1902: 4, 0x84F9: 4, 0x1908: 4, 0x1907: 4, 0x190A: 2, 0x1909: 1, 0x1906: 1, 0x1903: 1,
  0x83F0: 0.5, 0x83F1: 0.5, 0x83F2: 1, 0x83F3: 1, 0x8C4C: 0.5, 0x8C4D: 0.5, 0x8C4E: 1, 0x8C4F: 1, 0x8E8C: 1, 0x8E8D: 1, 0x8E8E: 1, 0x8E8F: 1, 0x9274: 0.5, 0x9275: 0.5, 0x9278: 1, 0x9279: 1, 0x93B0: 1, 0x93D0: 1 };
const gpuMem = new WeakMap();   // contexte : { total, sizes: WeakMap(ressource : { total, parts }) }
const memOf = gl => { let m = gpuMem.get(gl); if (!m) gpuMem.set(gl, m = { total: 0, sizes: new WeakMap() }); return m; };
function setPart(gl, res, part, bytes) {
  if (!res) return;
  const m = memOf(gl); let s = m.sizes.get(res); if (!s) m.sizes.set(res, s = { total: 0, parts: {} });
  const d = bytes - (s.parts[part] || 0); s.parts[part] = bytes; s.total += d; m.total += d;
}
function freeRes(gl, res) { const m = memOf(gl), s = res && m.sizes.get(res); if (s) { m.total -= s.total; m.sizes.delete(res); } }
const isFace = t => t >= 0x8515 && t <= 0x851A;
const texBinding = t => (isFace(t) || t === 0x8513 ? 0x8514 : t === 0x806F ? 0x806A : t === 0x8C1A ? 0x8C1D : 0x8069);
const bufBinding = t => ({ 0x8892: 0x8894, 0x8893: 0x8895, 0x8A11: 0x8A28, 0x88EB: 0x88ED, 0x88EC: 0x88EF, 0x8F36: 0x8F36, 0x8F37: 0x8F37, 0x8C8E: 0x8C8F }[t]);
function watchGpuMemory(proto) {
  const after = (name, f) => { const o = proto[name]; if (typeof o !== 'function') return; proto[name] = function (...a) { const r = o.apply(this, a); try { f(this, a); } catch { /* la mesure ne doit jamais gêner le jeu */ } return r; }; };
  const before = (name, f) => { const o = proto[name]; if (typeof o !== 'function') return; proto[name] = function (...a) { try { f(this, a); } catch { /* idem */ } return o.apply(this, a); }; };
  const tex = (gl, t) => gl.getParameter(texBinding(t));
  after('texStorage2D', (gl, [t, levels, f, w, h]) => { let n = 0; for (let i = 0; i < levels; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i); setPart(gl, tex(gl, t), 'stock', n * (BPP[f] || 4) * (t === 0x8513 ? 6 : 1)); });
  after('texStorage3D', (gl, [t, levels, f, w, h, d]) => { let n = 0; for (let i = 0; i < levels; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * (t === 0x806F ? Math.max(1, d >> i) : d); setPart(gl, tex(gl, t), 'stock', n * (BPP[f] || 4)); });
  after('texImage2D', (gl, a) => { const [t, level, f] = a, src = a.length < 9 ? a[a.length - 1] : null, w = src ? src.videoWidth || src.width || 0 : a[3], h = src ? src.videoHeight || src.height || 0 : a[4]; setPart(gl, tex(gl, t), t + ':' + level, w * h * (BPP[f] || 4)); });
  after('texImage3D', (gl, [t, level, f, w, h, d]) => setPart(gl, tex(gl, t), t + ':' + level, w * h * d * (BPP[f] || 4)));
  after('compressedTexImage2D', (gl, [t, level, f, w, h]) => setPart(gl, tex(gl, t), t + ':' + level, w * h * (BPP[f] || 1)));
  after('generateMipmap', (gl, [t]) => { const x = tex(gl, t), s = memOf(gl).sizes.get(x); if (s && !s.parts.stock) { let b = 0; for (const [k, v] of Object.entries(s.parts)) if (k.endsWith(':0')) b += v; setPart(gl, x, 'mips', b / 3); } });
  after('renderbufferStorage', (gl, [, f, w, h]) => setPart(gl, gl.getParameter(0x8CA7), 'stock', w * h * (BPP[f] || 4)));
  after('renderbufferStorageMultisample', (gl, [, n, f, w, h]) => setPart(gl, gl.getParameter(0x8CA7), 'stock', w * h * Math.max(1, n) * (BPP[f] || 4)));
  after('bufferData', (gl, [t, d, , , len]) => { const b = bufBinding(t); if (b) setPart(gl, gl.getParameter(b), 'stock', typeof d === 'number' ? d : d ? (len ? len * (d.BYTES_PER_ELEMENT || 1) : d.byteLength) : 0); });
  for (const n of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) before(n, (gl, [r]) => freeRes(gl, r));
}
for (const n of ['WebGL2RenderingContext', 'WebGLRenderingContext']) if (window[n]) watchGpuMemory(window[n].prototype);
function gpuBytes(gl) {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, n = gl.getParameter(0x80A9) || 1;   // surface de l'écran : couleur et profondeur, plus l'image affichée
  return memOf(gl).total + w * h * (n > 1 ? n * 8 + 8 : 12);
}

// ---------- Chronomètres ----------
const P = { on: false, banc: null, memory: null, CATS };
let acc = {}, stack = [], t = 0;
P.begin = cat => { const n = now(); if (stack.length) acc[stack[stack.length - 1]] += n - t; stack.push(cat); if (acc[cat] === undefined) acc[cat] = 0; t = n; };
P.end = () => { const n = now(), c = stack.pop(); if (c) acc[c] += n - t; t = n; };

// Temps de la carte graphique : mesuré par la carte elle-même, connu quelques images plus tard
let gpu = { gl: null, ext: null, open: null, wait: [], last: null }, draw = null;
P.frameStart = r => {
  r.info.autoReset = false; r.info.reset();
  const gl = r.getContext();
  if (gpu.gl !== gl) gpu = { gl, ext: gl.getExtension('EXT_disjoint_timer_query_webgl2'), open: null, wait: [], last: null };
  if (gpu.ext && gpu.wait.length < 6 && !(r.xr && r.xr.isPresenting)) { gpu.open = gl.createQuery(); gl.beginQuery(gpu.ext.TIME_ELAPSED_EXT, gpu.open); }
};
P.frameEnd = r => {
  const { gl, ext } = gpu;
  if (gpu.open) { gl.endQuery(ext.TIME_ELAPSED_EXT); gpu.wait.push(gpu.open); gpu.open = null; }
  while (gpu.wait.length && gl.getQueryParameter(gpu.wait[0], gl.QUERY_RESULT_AVAILABLE)) {
    const q = gpu.wait.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.last = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q);
  }
  draw = { calls: r.info.render.calls, triangles: r.info.render.triangles };
};

// ---------- Moteur Scratch : MaxyCode et dessin 2D ----------
let hooked = null, count2d = null, last2d = { calls: 0, triangles: 0 };   // le 2D ne se dessine pas à chaque image de l'écran : on garde le dernier dessin
function hookRuntime() {
  const rt = window.scratchcode && window.scratchcode.vm && window.scratchcode.vm.runtime;
  if (!rt || hooked === rt) return;
  hooked = rt;
  const wrap = (o, name, cat) => { const f = o[name]; o[name] = function (...a) { if (!P.on) return f.apply(this, a); P.begin(cat); try { return f.apply(this, a); } finally { P.end(); } }; };
  wrap(rt, '_step', 'autres');
  let open = false;
  rt.on('BEFORE_EXECUTE', () => { if (P.on) { open = true; P.begin('mc'); } });
  rt.on('AFTER_EXECUTE', () => { if (open) { open = false; P.end(); } });
  if (rt.renderer) {
    wrap(rt.renderer, 'draw', 'rendu');
    const gl = rt.renderer.gl; if (gl) for (const [n, i] of [['drawArrays', 2], ['drawElements', 1]]) { const f = gl[n]; gl[n] = function (...a) { count2d = count2d || { calls: 0, triangles: 0 }; count2d.calls++; if (a[0] === 4) count2d.triangles += a[i] / 3; return f.apply(this, a); }; }
  }
}

// ---------- Une ligne par image ----------
const KEEP = 1200;
let rows = [], lastT = 0, raf = 0, observer = null;
function loop(ts) {
  if (!P.on) { raf = 0; return; }
  raf = requestAnimationFrame(loop);
  hookRuntime();
  const cpu = {}; let sum = 0;
  for (const k in acc) { cpu[k] = acc[k]; sum += acc[k]; acc[k] = 0; }
  stack = [];
  if (count2d) { last2d = count2d; count2d = null; }
  if (lastT && ts > lastT && !window.__scPaused) {
    const row = { t: ts, ms: ts - lastT, cpu, sum, gpu: gpu.last, calls: (draw || last2d).calls, triangles: (draw || last2d).triangles };
    rows.push(row); if (rows.length > KEEP) rows.shift();
    if (observer) observer(row);
  }
  lastT = ts; gpu.last = null; draw = null;
  if (panel) refreshPanel(ts);
}
function setOn(v) {
  if (P.on === v) return;
  P.on = v; rows = []; lastT = 0; acc = {}; stack = [];
  if (v) { hookRuntime(); if (!raf) raf = requestAnimationFrame(loop); }
  else if (window.__sc3d && window.__sc3d.renderer) window.__sc3d.renderer.info.autoReset = true;
}

/** Résumé d'une série d'images. */
function summary(list) {
  const ms = list.map(r => r.ms), g = list.map(r => r.gpu).filter(v => v != null), cpu = {};
  for (const k in CATS) { const v = avg(list.map(r => r.cpu[k] || 0)); if (v) cpu[k] = v; }
  return { images: list.length, ms: avg(ms), fps: ms.length ? 1000 / avg(ms) : 0, low1: ms.length ? 1000 / slowest(ms) : 0, cpu, cpuTotal: avg(list.map(r => r.sum)), cpuMedian: median(list.map(r => r.sum)), gpu: g.length ? median(g) : null, calls: median(list.map(r => r.calls)), triangles: median(list.map(r => r.triangles)) };
}
/** Contenu de la scène : matières, textures, mémoire. */
P.inventory = () => {
  const W = window.__sc3d, r = W && W.world && W.renderer, g2 = hooked && hooked.renderer && hooked.renderer.gl, js = performance.memory ? performance.memory.usedJSHeapSize : null;
  if (!r) return { meshes: 0, materials: 0, programs: null, textures: null, geometries: null, vram: g2 ? gpuBytes(g2) : null, js };
  const mats = new Set(); let meshes = 0;
  W.world.scene.traverseVisible(o => { if (o.material) { meshes++; for (const m of [].concat(o.material)) mats.add(m); } });
  return { meshes, materials: mats.size, programs: r.info.programs.length, textures: r.info.memory.textures, geometries: r.info.memory.geometries, vram: gpuBytes(r.getContext()), js };
};

// ---------- Panneau ----------
let panel = null, nextPaint = 0, inv = null, nextInv = 0, ram = null;
const CSS = `.mxp{position:fixed;right:8px;top:8px;z-index:50;width:252px;padding:8px 10px;background:rgba(25,26,28,.93);border:1px solid #111214;color:#b1b3b8;font:11px/16px "JetBrains Mono",Consolas,monospace;font-variant-numeric:tabular-nums;pointer-events:none;user-select:none}
.mxp canvas{display:block;width:100%;height:44px;margin:4px 0 6px;background:#191a1c}.mxp div{display:flex;justify-content:space-between;white-space:pre}.mxp b{font-weight:400;color:#e6e7ea}
.mxp .s{margin-top:5px;padding-top:5px;border-top:1px solid #3a3b40}.mxp .sub{color:#808389}`;
// L'éditeur donne sa langue (P.tr, P.langue) ; sans lui, tout reste en français
const T = s => (P.tr ? s.replace(/\S.*/, x => P.tr(x)) : s), none = () => T('indisponible');
const nb = (v, d = 1) => (v == null || !Number.isFinite(v) ? none() : v.toLocaleString(P.langue && P.langue !== 'fr' ? [P.langue + '-u-nu-latn', 'en'] : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const big = v => (v == null ? none() : v >= 1e6 ? nb(v / 1e6, 2) + ' M' : v >= 1e4 ? nb(v / 1e3, 0) + ' k' : nb(v, 0));
const mo = v => (v == null ? none() : nb(v / 1048576, 0) + ' ' + T('Mo'));
function refreshPanel(ts) {
  if (ts < nextPaint) return; nextPaint = ts + 250;
  if (ts >= nextInv) { nextInv = ts + 1000; inv = P.inventory(); if (P.memory) Promise.resolve(P.memory()).then(m => { ram = m; }, () => {}); }
  const list = rows.slice(-Math.max(30, rows.findLastIndex(r => r.t < ts - 10000) < 0 ? KEEP : rows.length - rows.findLastIndex(r => r.t < ts - 10000) - 1)), near = list.filter(r => r.t > ts - 1000);
  if (!near.length) return;
  const s = summary(near), low = summary(list).low1, line = (a, b, c = '') => `<div class="${c}"><span>${T(a)}</span><b>${b}</b></div>`;
  const scripts = SCRIPTS.reduce((n, k) => n + (s.cpu[k] || 0), 0), others = ['rendu', 'physique', 'souris', 'effets', 'autres'];
  panel.text.innerHTML = line('FPS', nb(s.fps, 0)) + line('Temps par image', nb(s.ms) + ' ms') + line('1 % low (10 s)', `${nb(low, 0)} FPS`);
  panel.more.innerHTML = line('Processeur', nb(s.cpuTotal, 2) + ' ms', 's') + line('  Rendu', nb(s.cpu.rendu || 0, 2) + ' ms') + line('  Physique', nb(s.cpu.physique || 0, 2) + ' ms') + line('  Scripts', nb(scripts, 2) + ' ms')
    + SCRIPTS.filter(k => s.cpu[k]).map(k => line('    ' + CATS[k], nb(s.cpu[k], 2) + ' ms', 'sub')).join('') + others.slice(2).filter(k => s.cpu[k] || k === 'autres').map(k => line('  ' + CATS[k], nb(s.cpu[k] || 0, 2) + ' ms')).join('')
    + line('Carte graphique', s.gpu == null ? none() : nb(s.gpu, 2) + ' ms', 's') + line('  Draw calls', big(s.calls)) + line('  Triangles', big(s.triangles))
    + (inv && inv.programs != null ? line('  Shaders / matières', `${inv.programs} / ${inv.materials}`) + line('  Textures', big(inv.textures)) : '') + line('  VRAM estimée', mo(inv && inv.vram))
    + line(ram ? 'RAM (éditeur et jeu)' : 'RAM JavaScript', ram ? mo(ram.process * 1024) : mo(inv && inv.js), 's') + (ram ? line('  dont JavaScript', mo(inv && inv.js), 'sub') : '');
  const c = panel.canvas, x = c.getContext('2d'), w = c.width, h = c.height, last = rows.slice(-w / 2), top = Math.max(33.4, Math.min(100, ...[Math.max(...last.map(r => r.ms)) * 1.1]));
  x.clearRect(0, 0, w, h); x.fillStyle = '#3a3b40'; x.fillRect(0, h - 16.7 / top * h, w, 1);
  last.forEach((r, i) => { const v = Math.min(h, r.ms / top * h); x.fillStyle = r.ms > 33.4 ? '#e0605c' : r.ms > 17.5 ? '#e2b44e' : '#5fb865'; x.fillRect(w - (last.length - i) * 2, h - v, 2, v); });
}
P.visible = () => !!panel;
P.toggle = (show = !panel) => {
  if (show && !panel) {
    if (!document.getElementById('mxp-css')) { const st = document.createElement('style'); st.id = 'mxp-css'; st.textContent = CSS; document.head.appendChild(st); }
    const el = document.createElement('div'), text = document.createElement('section'), canvas = document.createElement('canvas'), more = document.createElement('section');
    el.className = 'mxp'; canvas.width = 230; canvas.height = 44; el.append(text, canvas, more); document.body.appendChild(el);
    panel = { el, text, canvas, more }; nextPaint = nextInv = 0;
  } else if (!show && panel) { panel.el.remove(); panel = null; }
  setOn(!!panel || !!P.banc);
  return !!panel;
};

// ---------- Mesure reproductible ----------
// Même nombre d'images, même temps simulé, même trajet de caméra, mêmes tirages au hasard, clavier et souris ignorés.
const EVENTS = ['keydown', 'keyup', 'mousedown', 'mouseup', 'mousemove', 'pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart', 'touchmove', 'touchend'];
const block = e => { if (e.isTrusted) { e.stopImmediatePropagation(); e.preventDefault(); } };
function seeded(n) { return () => { n = (n + 0x6D2B79F5) | 0; let x = Math.imul(n ^ (n >>> 15), 1 | n); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
// Étalon : un calcul toujours identique. La vitesse d'un processeur de portable change sans arrêt (du simple au triple) ; le temps du jeu divisé par
// celui de l'étalon au même moment donne un coût qui, lui, se compare d'une mesure à l'autre.
const spin = n => { let x = 1; for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; } return x; };

/**
 * options : images (600), warmup (90), path ('trajet' ou 'fixe'). Renvoie le résumé, le coût processeur corrigé (100 = autant que l'étalon) et l'inventaire.
 * Le jeu doit être lancé.
 */
P.measure = async ({ images = 600, warmup = 90, path = 'trajet' } = {}) => {
  if (P.banc) throw new Error('Une mesure est déjà en cours.');
  const W = window.__sc3d, is3d = !!(W && W.running && W.world), rt = window.scratchcode.vm.runtime, random = Math.random;
  const total = images + warmup;
  let base = null, cam = null;
  if (is3d) {
    W.camera.updateWorldMatrix(true, false);
    cam = new W.defaultCam.constructor(W.camera.fov || 60, W.camera.aspect || 1, W.camera.near, W.camera.far);
    base = { p: W.camera.getWorldPosition(cam.position.clone()), q: W.camera.getWorldQuaternion(cam.quaternion.clone()) };
  }
  const bench = { dt: 1 / 60, frame: 0, view() {
    const u = path === 'fixe' ? 0 : Math.max(0, bench.frame - warmup) / images, s = Math.sin(u * Math.PI * 2);
    cam.quaternion.setFromAxisAngle(cam.up, s * 0.7).multiply(base.q);
    const f = cam.position.clone().set(0, 0, -1).applyQuaternion(base.q); f.y = 0; if (f.lengthSq() > 1e-6) f.normalize();
    cam.position.copy(base.p).addScaledVector(f, s * 1.2); cam.updateMatrixWorld(); return cam;
  } };
  for (const e of EVENTS) addEventListener(e, block, true);
  const view = W && W.camera; rt.quit();   // MaxyCode avance avec les images, pas avec l'horloge
  Math.random = seeded(12345); P.banc = bench; setOn(true); rows = []; lastT = 0;
  try {
    const list = await new Promise(resolve => {
      const out = []; let ref = null;
      let skip = false;
      observer = row => {
        bench.frame++;
        // Étalon toutes les 8 images ; l'image qui le contient n'est pas comptée
        if (bench.frame > warmup && !skip) { row.ref = ref; row.n = bench.frame; out.push(row); }
        skip = bench.frame % 8 === 0;
        if (skip) { const a = now(); if (spin(1e6) !== 0) ref = now() - a; }
        if (bench.frame % 2 === 0) rt._step();
        if (bench.frame >= total) resolve(out);
      };
    });
    return { ...summary(list), path, cost: cost(list), inventory: P.inventory(), size: is3d ? [W.canvas.width, W.canvas.height] : [rt.renderer.canvas.width, rt.renderer.canvas.height], renderer: graphicsCard() };
  } finally {
    observer = null; P.banc = null; Math.random = random; if (is3d) W.camera = view;
    for (const e of EVENTS) removeEventListener(e, block, true);
    if (!window.__scPaused) rt.start(); setOn(!!panel);
  }
};
/** Par paires d'images, car MaxyCode avance une image sur deux. */
function cost(list) {
  const v = [];
  for (let i = 1; i < list.length; i++) if (list[i].n % 2 && list[i - 1].n === list[i].n - 1 && list[i].ref) v.push((list[i].sum + list[i - 1].sum) / 2 / list[i].ref * 100);
  return median(v);
}
function graphicsCard() {
  const W = window.__sc3d, gl = W && W.renderer ? W.renderer.getContext() : hooked && hooked.renderer && hooked.renderer.gl, d = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'inconnue';
}
/** Résumé lisible d'une mesure, pour la console de l'éditeur. */
P.report = r => {
  const c = Object.entries(r.cpu).map(([k, v]) => `${T(CATS[k])} ${nb(v, 2)}`).join(', ');
  return [`Mesure sur ${r.images} images, ${r.size.join(' x ')}, ${r.renderer}`, `FPS ${nb(r.fps, 0)} · 1 % low ${nb(r.low1, 0)} · ${nb(r.ms, 2)} ms par image`, `Processeur ${nb(r.cpuTotal, 2)} ms (${c}) · carte graphique ${r.gpu == null ? none() : nb(r.gpu, 2) + ' ms'}`,
    `Draw calls ${big(r.calls)} · triangles ${big(r.triangles)} · VRAM estimée ${mo(r.inventory.vram)}`,
    `Coût processeur corrigé : ${nb(r.cost, 1)}. Pour comparer deux mesures, utilise ce nombre plutôt que les FPS : il dépend très peu de la vitesse du processeur au moment du test.`];
};
window.__maxyPerf = P;
})();

// Cinématiques de MaxyEngine : un fichier assets/cinematiques/<nom>.cine décrit plusieurs pistes sur une même ligne de temps
// (caméra, objets, sons, textes, fondu, clips d'animation, messages aux scripts).
// La première partie est du calcul pur (tests sans fenêtre, éditeur). La seconde dépose window.__maxyCine dans le jeu.

export const CINE_FORMAT = 'maxy-cine', CINE_VERSION = 1;
export const EASES = ['fluide', 'lineaire', 'douce', 'depart', 'arrivee', 'coupe'];
export const TRACK_TYPES = ['camera', 'objet', 'son', 'texte', 'fondu', 'anim', 'message'];
export const OBJ_3D = ['position', 'rotation', 'scale'], OBJ_2D = ['x', 'y', 'size', 'direction'];
const KEYED = new Set(['camera', 'objet', 'fondu']);
export const hasKeys = tr => KEYED.has(tr.type);
export const listOf = tr => (hasKeys(tr) ? tr.keys : tr.items);

const num = (v, d = 0) => { const n = +v; return Number.isFinite(n) ? n : d; };
const vec = (v, n, d) => (Array.isArray(v) && v.length >= n && v.slice(0, n).every(x => Number.isFinite(+x)) ? v.slice(0, n).map(Number) : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function newCine(type = '3d') {
  return { format: CINE_FORMAT, version: CINE_VERSION, duration: 8, bars: true, skip: true, lock: true, blendIn: 0, blendOut: 0, tracks: [{ type: 'camera', keys: [] }, { type: 'fondu', color: '#000000', keys: type === 'vide' ? [] : [{ t: 0, v: 1, ease: 'douce' }, { t: 1, v: 0, ease: 'douce' }] }] };
}

/** Lit un fichier .cine. Une piste ou une clé abîmée est laissée de côté ; un fichier illisible lève une erreur claire. */
export function parseCine(src) {
  let d = src;
  if (typeof src === 'string') { try { d = JSON.parse(src); } catch { throw new Error('Cinématique illisible : le fichier est abîmé.'); } }
  if (!d || typeof d !== 'object' || !Array.isArray(d.tracks)) throw new Error('Cinématique illisible : ce fichier n\'en est pas une.');
  if (+d.version > CINE_VERSION) throw new Error('Cette cinématique vient d\'une version plus récente de MaxyEngine.');
  const out = { format: CINE_FORMAT, version: CINE_VERSION, duration: clamp(num(d.duration, 8), 0.1, 3600), bars: d.bars !== false, skip: d.skip !== false, lock: d.lock !== false, blendIn: clamp(num(d.blendIn), 0, 10), blendOut: clamp(num(d.blendOut), 0, 10), tracks: [] };
  for (const s of d.tracks) {
    if (!s || !TRACK_TYPES.includes(s.type)) continue;
    const tr = { type: s.type };
    if (s.off) tr.off = true;
    if (s.type === 'objet' || s.type === 'anim') tr.name = String(s.name ?? '');
    if (s.type === 'camera') { if (s.look) tr.look = String(s.look); if (num(s.lookUp)) tr.lookUp = num(s.lookUp); if (num(s.shake)) tr.shake = clamp(num(s.shake), 0, 5); }
    if (s.type === 'fondu') tr.color = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#000000';
    const at = k => k && typeof k === 'object' && Number.isFinite(+k.t) && +k.t >= 0;
    if (KEYED.has(s.type)) {
      tr.keys = (Array.isArray(s.keys) ? s.keys : []).filter(at).map(k => {
        const o = { t: +k.t, ease: EASES.includes(k.ease) ? k.ease : 'fluide' };
        if (s.type === 'fondu') { o.v = clamp(num(k.v), 0, 1); return o; }
        if (s.type === 'camera') {
          const p = vec(k.p, 3), q = vec(k.q, 4);
          if (p) { o.p = p; o.q = q && Math.hypot(...q) > 1e-6 ? q : [0, 0, 0, 1]; o.fov = clamp(num(k.fov, 60), 5, 150); return o; }
          if (k.zoom != null) { o.x = num(k.x); o.y = num(k.y); o.zoom = clamp(num(k.zoom, 1), 1, 20); return o; }
          return null;
        }
        for (const p of OBJ_3D) { const v = vec(k[p], 3); if (v) o[p] = v; }
        for (const p of OBJ_2D) if (Number.isFinite(k[p])) o[p] = +k[p];
        if (typeof k.visible === 'boolean') o.visible = k.visible;
        return Object.keys(o).length > 2 ? o : null;
      }).filter(Boolean).sort((a, b) => a.t - b.t);
    } else {
      tr.items = (Array.isArray(s.items) ? s.items : []).filter(at).map(k => {
        const o = { t: +k.t };
        if (s.type === 'son') { o.file = String(k.file || ''); o.volume = clamp(num(k.volume, 1), 0, 2); if (num(k.d) > 0) o.d = num(k.d); return o.file ? o : null; }
        if (s.type === 'texte') { o.d = clamp(num(k.d, 3), 0.1, 3600); o.text = String(k.text ?? ''); o.style = ['titre', 'sous-titre', 'bas'].includes(k.style) ? k.style : 'bas'; return o; }
        if (s.type === 'anim') { o.clip = String(k.clip || ''); o.once = !!k.once; return o.clip ? o : null; }
        o.name = String(k.name || ''); return o.name ? o : null;
      }).filter(Boolean).sort((a, b) => a.t - b.t);
    }
    out.tracks.push(tr);
  }
  return out;
}

const curve = { lineaire: f => f, douce: f => f * f * (3 - 2 * f), depart: f => f * f, arrivee: f => f * (2 - f), coupe: () => 0 };

/** Valeur au temps t entre des clés triées. get(clé) → nombre ou tableau de nombres. « fluide » : la vitesse reste continue d'une clé à l'autre. */
export function sampleKeys(keys, t, get) {
  if (!keys.length) return undefined;
  if (t <= keys[0].t) return get(keys[0]);
  const last = keys.length - 1;
  if (t >= keys[last].t) return get(keys[last]);
  let i = 0, j = last;
  while (j - i > 1) { const m = (i + j) >> 1; if (keys[m].t <= t) i = m; else j = m; }
  const a = keys[i], b = keys[i + 1], d = b.t - a.t;
  if (d <= 1e-9) return get(b);
  const f = (t - a.t) / d, A = get(a), B = get(b);
  if (a.ease !== 'fluide') { const g = (curve[a.ease] || curve.lineaire)(f); return Array.isArray(A) ? A.map((v, n) => v + (B[n] - v) * g) : A + (B - A) * g; }
  // Courbe d'Hermite : la pente à une clé vient de ses deux voisines, elle est nulle au bout, ou à côté d'une coupe
  const slope = n => {
    const p = keys[n - 1], q = keys[n + 1];
    if (!p || !q || p.ease === 'coupe' || keys[n].ease === 'coupe' || q.t - p.t < 1e-9) return null;
    const P = get(p), Q = get(q);
    return Array.isArray(P) ? P.map((v, c) => (Q[c] - v) / (q.t - p.t)) : (Q - P) / (q.t - p.t);
  };
  const m0 = slope(i), m1 = slope(i + 1), f2 = f * f, f3 = f2 * f;
  const h = (v0, v1, s0, s1) => (2 * f3 - 3 * f2 + 1) * v0 + (f3 - 2 * f2 + f) * d * s0 + (3 * f2 - 2 * f3) * v1 + (f3 - f2) * d * s1;
  return Array.isArray(A) ? A.map((v, n) => h(v, B[n], m0 ? m0[n] : 0, m1 ? m1[n] : 0)) : h(A, B, m0 || 0, m1 || 0);
}

/** Les quaternions voisins sont mis du même côté : la caméra tourne toujours par le chemin le plus court. */
function alignedQuats(tr) {
  const sig = tr.keys.map(k => k.t + ':' + (k.q || []).join()).join('|');
  if (tr._sig === sig) return tr._q;
  const out = new Map(); let prev = null;
  for (const k of tr.keys) { if (!k.q) continue; let q = k.q; if (prev && q[0] * prev[0] + q[1] * prev[1] + q[2] * prev[2] + q[3] * prev[3] < 0) q = q.map(v => -v); out.set(k, q); prev = q; }
  Object.defineProperties(tr, { _sig: { value: sig, writable: true, configurable: true, enumerable: false }, _q: { value: out, writable: true, configurable: true, enumerable: false } });
  return out;
}

/** Tout ce qui se voit au temps t : { camera, objects: { nom: valeurs }, fade: { v, color }, texts }. */
export function sampleCine(cine, t) {
  const out = { camera: null, objects: {}, fade: { v: 0, color: '#000000' }, texts: [] };
  for (const tr of cine.tracks) {
    if (tr.off) continue;
    if (tr.type === 'camera' && tr.keys.length) {
      if (tr.keys[0].p) {
        const keys = tr.keys.filter(k => k.p); const Q = alignedQuats(tr);
        const q = sampleKeys(keys, t, k => Q.get(k)), l = Math.hypot(...q) || 1;
        out.camera = { p: sampleKeys(keys, t, k => k.p), q: q.map(v => v / l), fov: clamp(sampleKeys(keys, t, k => k.fov), 5, 150), look: tr.look || '', lookUp: tr.lookUp || 0, shake: tr.shake || 0 };
        if (tr.shake) {
          // Caméra portée : petites ondes lentes, toujours les mêmes à un même instant
          const s = tr.shake * 0.05, w = (a, b) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 2.3 + b * 3.1) * 0.3 + Math.sin(t * a * 5.1 + b * 7.7) * 0.1;
          out.camera.p = out.camera.p.map((v, i) => v + w(1.7 + i * 0.4, i * 2.1) * s);
          const r = s * 0.35, e = [w(2.1, 5) * r, w(1.6, 9) * r, w(1.2, 2) * r * 0.6], [x, y, z, k] = out.camera.q;
          const n = [x + (k * e[0] + y * e[2] - z * e[1]) / 2, y + (k * e[1] + z * e[0] - x * e[2]) / 2, z + (k * e[2] + x * e[1] - y * e[0]) / 2, k - (x * e[0] + y * e[1] + z * e[2]) / 2], m = Math.hypot(...n);
          out.camera.q = n.map(v => v / m);
        }
      } else {
        const keys = tr.keys.filter(k => k.zoom != null);
        out.camera = { x: sampleKeys(keys, t, k => k.x), y: sampleKeys(keys, t, k => k.y), zoom: Math.max(1, sampleKeys(keys, t, k => k.zoom)) };
      }
    } else if (tr.type === 'objet' && tr.name) {
      const o = out.objects[tr.name] || (out.objects[tr.name] = {});
      for (const p of [...OBJ_3D, ...OBJ_2D]) { const keys = tr.keys.filter(k => k[p] != null); if (keys.length) o[p] = sampleKeys(keys, t, k => k[p]); }
      for (const k of tr.keys) if (k.visible != null && (k.t <= t || o.visible == null)) o.visible = k.visible;
    } else if (tr.type === 'fondu' && tr.keys.length) out.fade = { v: clamp(sampleKeys(tr.keys, t, k => k.v), 0, 1), color: tr.color };
    else if (tr.type === 'texte') {
      for (const i of tr.items) if (t >= i.t && t < i.t + i.d) { const f = Math.min(0.45, i.d / 3); out.texts.push({ text: i.text, style: i.style, alpha: clamp(Math.min((t - i.t) / f, (i.t + i.d - t) / f), 0, 1) }); }
    }
  }
  return out;
}

/** Ce qui commence entre deux instants (t0 exclu, t1 compris), dans l'ordre. Passer -1 au départ pour prendre aussi ce qui est à 0. */
export function eventsBetween(cine, t0, t1) {
  const out = [];
  for (const tr of cine.tracks) if (!tr.off && ['son', 'anim', 'message'].includes(tr.type)) for (const i of tr.items) if (i.t > t0 && i.t <= t1) out.push({ type: tr.type, target: tr.name, ...i });
  return out.sort((a, b) => a.t - b.t);
}

export const cinePath = name => { const n = String(name ?? '').trim().replace(/\\/g, '/').replace(/^\/+/, ''); return /\.cine$/i.test(n) ? (n.includes('/') ? n : 'assets/cinematiques/' + n) : 'assets/cinematiques/' + n + '.cine'; };

// ---------- Image par-dessus le jeu : bandes noires, fondu, textes ----------
const CSS = `
.maxy-cine{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:40;container-type:size;font-family:"Inter","Segoe UI",system-ui,sans-serif}
.maxy-cine .b{position:absolute;left:0;right:0;height:0;background:#000;transition:height .55s cubic-bezier(.3,0,.2,1)}
.maxy-cine .b.h{top:0}.maxy-cine .b.l{bottom:0}
.maxy-cine.bars .b{height:11cqh}
.maxy-cine .f{position:absolute;inset:0;opacity:0}
.maxy-cine .t{position:absolute;left:6%;right:6%;text-align:center;color:#fff;white-space:pre-line;text-wrap:balance;text-shadow:0 .12em .5em rgba(0,0,0,.65)}
.maxy-cine .t.titre{top:50%;translate:0 -58%;font-size:min(11cqw,15cqh);font-weight:800;line-height:1.02;letter-spacing:-.02em}
.maxy-cine .t.sous-titre{top:61%;font-size:min(4.4cqw,5.6cqh);font-weight:500;line-height:1.2}
.maxy-cine .t.bas{bottom:13.5%;font-size:max(13px,min(3.6cqw,4.4cqh));font-weight:500;line-height:1.3}
.maxy-cine .p{position:absolute;right:2.5%;bottom:3.4%;color:#fff;font-size:max(11px,2.1cqh);opacity:0;transition:opacity .3s;pointer-events:auto;cursor:pointer;background:none;border:0;font-family:inherit;padding:.4em .6em}
.maxy-cine .p.on{opacity:.85}`;
export class CineOverlay {
  constructor(box) {
    this.root = document.createElement('div'); this.root.className = 'maxy-cine';
    this.root.innerHTML = '<div class="f"></div><div class="b h"></div><div class="b l"></div><div class="tx"></div>';
    if (!document.getElementById('maxy-cine-css')) { const s = document.createElement('style'); s.id = 'maxy-cine-css'; s.textContent = CSS; document.head.appendChild(s); }
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    box.appendChild(this.root); this.f = this.root.querySelector('.f'); this.tx = this.root.querySelector('.tx'); this.last = '';
  }
  bars(on) { this.root.classList.toggle('bars', !!on); }
  draw(s) {
    this.f.style.background = s.fade.color; this.f.style.opacity = s.fade.v.toFixed(3);
    const key = s.texts.map(x => x.style + x.text).join('\n\u0001');
    if (key !== this.last) { this.last = key; this.tx.textContent = ''; for (const x of s.texts) { const e = document.createElement('div'); e.className = 't ' + x.style; e.textContent = x.text; this.tx.appendChild(e); } }
    s.texts.forEach((x, i) => { this.tx.children[i].style.opacity = x.alpha.toFixed(3); });
  }
  remove() { this.root.remove(); }
}

// ---------- Sons : préparés avant le départ, puis lancés à l'instant juste ----------
export class CineSounds {
  constructor(url) { this.url = url; this.buffers = new Map(); this.on = new Set(); }
  async load(files) {
    if (!files.length) return;
    this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    await Promise.all(files.map(async f => { if (this.buffers.has(f)) return; try { const r = await fetch(this.url(f)); if (!r.ok) throw 0; this.buffers.set(f, await this.ctx.decodeAudioData(await r.arrayBuffer())); } catch { this.buffers.set(f, null); (this.missing ||= []).push(f); } }));
  }
  /** Lance ce qui doit s'entendre à partir du temps t (reprise au milieu d'un son comprise). */
  start(e, late = 0) {
    const b = this.buffers.get(e.file); if (!b || late >= b.duration) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; g.gain.value = e.volume; s.connect(g).connect(this.ctx.destination);
    s.start(0, Math.max(0, late), e.d ? Math.max(0.01, e.d - late) : undefined); this.on.add(s); s.onended = () => this.on.delete(s);
  }
  pause(p) { if (this.ctx && this.ctx.state !== 'closed') p ? this.ctx.suspend() : this.ctx.resume(); }
  stop() { for (const s of this.on) try { s.stop(); } catch { /* déjà fini */ } this.on.clear(); }
}
export const soundFiles = cine => [...new Set(cine.tracks.filter(t => t.type === 'son' && !t.off).flatMap(t => t.items.map(i => i.file)))];

// ---------- En jeu ----------
function createGamePlayer() {
  const url = rel => { const s = String(rel); return /^(https?|app|data|blob):/i.test(s) ? s : ((window.__scProject || {}).base || '') + s.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/'); };
  const rt = () => window.scratchcode?.vm?.runtime || null;
  const flat = () => (window.__scProject || {}).type !== '3d';
  const say = (text, level = 'warn') => { const r = rt(); if (r) r.emit('SC_PRINT', { text, level }); else console.warn(text); };
  const box = () => { const c = flat() ? rt()?.renderer?.canvas : window.__sc3d?.canvas; return (c && c.isConnected && c.parentElement) || document.body; };
  const sounds = new CineSounds(url);
  let cur = null, ask = 0, bound = null;

  const bind = () => { const r = rt(); if (!r || r === bound) return; bound = r; r.on('PROJECT_STOP_ALL', () => stop(false)); r.on('PROJECT_START', () => stop(false)); };
  const find3d = name => { const W = window.__sc3d; if (W) for (const o of W.objects.values()) if (o.name === name && o.parent) return o; return null; };

  function objects(state) {
    if (flat()) {
      const r = rt(); if (!r) return;
      for (const [name, v] of Object.entries(state.objects)) {
        const t = r.getSpriteTargetByName(name); if (!t) continue;
        if (v.x != null || v.y != null) t.setXY(v.x ?? t.x, v.y ?? t.y, true);
        if (v.size != null) t.setSize(v.size); if (v.direction != null) t.setDirection(v.direction); if (v.visible != null && t.visible !== v.visible) t.setVisible(v.visible);
      }
      r.requestRedraw(); return;
    }
    for (const [name, v] of Object.entries(state.objects)) {
      const o = find3d(name); if (!o) continue;
      if (v.position) o.position.fromArray(v.position);
      if (v.rotation) o.rotation.set(...v.rotation.map(a => a * Math.PI / 180));
      if (v.scale) o.scale.fromArray(v.scale);
      if (v.visible != null) o.visible = v.visible;
      const b = window.__sc3d.bodies.get(o); if (b && v.position) b.v.set(0, 0, 0);
    }
  }
  function camera2d(c) {
    const el = rt()?.renderer?.canvas; if (!el) return;
    if (!c) { if (cur) { el.style.transform = cur.css[0]; el.style.clipPath = cur.css[1]; } return; }
    const z = c.zoom, W = 480, H = 360, x = clamp(c.x, -W / 2 * (1 - 1 / z), W / 2 * (1 - 1 / z)), y = clamp(c.y, -H / 2 * (1 - 1 / z), H / 2 * (1 - 1 / z));
    el.style.transform = `scale(${z}) translate(${-x / W * 100}%,${y / H * 100}%)`;
    el.style.clipPath = `inset(${50 - y / H * 100 - 50 / z}% ${50 - x / W * 100 - 50 / z}% ${50 + y / H * 100 - 50 / z}% ${50 + x / W * 100 - 50 / z}%)`;
  }
  function fire(e, late, quiet) {
    if (e.type === 'message') { if (window.Maxy?.send) window.Maxy.send(e.name); else rt()?.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: e.name }); }
    else if (quiet) return;
    else if (e.type === 'son') sounds.start(e, late);
    else if (e.type === 'anim') {
      if (/\.anim$/i.test(e.clip)) window.__maxyAnim?.play(e.target, e.clip, e.once);
      else { const o = find3d(e.target), A = window.__sc3d?.api; if (o && A && (e.once || !A.blendAnim?.(o, e.clip, '', 0, 0.25))) A.playAnim(o, e.clip, e.once); }
    }
  }
  function advance(to) {
    const c = cur, from = c.t; c.t = Math.min(to, c.def.duration);
    for (const e of eventsBetween(c.def, from, c.t)) { fire(e, to - e.t); if (cur !== c) return; }      // un message peut arrêter la cinématique ou en lancer une autre
    c.state = sampleCine(c.def, Math.max(0, c.t)); objects(c.state); c.over.draw(c.state);
    if (flat()) camera2d(c.state.camera);
    if (c.t >= c.def.duration) finish();
  }
  function finish() {
    const c = cur; if (!c) return;
    if (flat()) camera2d(null);
    unlock(); c.over.bars(false); c.over.draw({ fade: { v: 0, color: '#000000' }, texts: [] }); c.skip?.remove();
    if (!flat() && c.camera && c.def.blendOut > 0) { c.out = 0; } else { release(c); }
    setTimeout(() => c.over.remove(), 700);
    cur = null; if (c.out === 0) leaving = c;
    c.done(true);
  }
  let leaving = null;
  function release(c) { const W = window.__sc3d; if (W && c.camera && W.camera === c.camera) W.camera = c.game && (c.game === W.defaultCam || c.game.parent) ? c.game : W.defaultCam; }
  function stop(done = false) {
    ask++;
    if (leaving) { release(leaving); leaving = null; }
    const c = cur; if (!c) return;
    if (flat()) camera2d(null);
    cur = null; unlock(); sounds.stop(); c.over.remove(); release(c); c.done(done);
  }
  /** Passer : tout se place comme à la fin, et les messages qui restaient sont envoyés (une porte doit s'ouvrir même si la scène est passée). */
  function skip() {
    const c = cur; if (!c || !c.def.skip) return;
    sounds.stop(); const rest = eventsBetween(c.def, c.t, c.def.duration); c.t = c.def.duration;
    objects(sampleCine(c.def, c.t)); c.def.blendOut = 0; finish();
    for (const e of rest) fire(e, 0, true);
  }

  // Touches et souris retenues pendant la scène ; les relâchements passent, pour qu'aucune touche ne reste enfoncée
  const HOLD = ['keydown', 'mousedown', 'pointerdown', 'touchstart'];
  let hint = 0;
  const onInput = e => {
    if (!cur || window.__scPaused) return;
    if (e.type === 'keydown' && e.code === 'Escape') { if (cur.def.skip) { e.preventDefault(); e.stopImmediatePropagation(); skip(); } return; }
    if (e.target?.closest?.('.maxy-cine .p')) return;
    if (cur.skip) { cur.skip.classList.add('on'); clearTimeout(hint); hint = setTimeout(() => cur?.skip?.classList.remove('on'), 2200); }
    if (cur.def.lock) e.stopImmediatePropagation();
  };
  const lock = () => { for (const k of HOLD) window.addEventListener(k, onInput, true); };
  const unlock = () => { for (const k of HOLD) window.removeEventListener(k, onInput, true); };

  let last = 0, dead = false;
  const tick = now => {
    if (dead) return; requestAnimationFrame(tick);
    const c = cur, dt = last ? (now - last) / 1000 : 0; last = now;
    if (!c || api.manual) return;
    const p = !!window.__scPaused; if (p !== c.paused) { c.paused = p; sounds.pause(p); }
    if (p) return;
    c.clock += dt;                                   // l'horloge est celle du son : une image lente ne décale rien
    if (flat()) advance(c.clock);
  };

  async function play(name) {
    bind(); stop(false); const id = ask;
    const rel = cinePath(name); let def;
    try { const r = await fetch(url(rel)); if (!r.ok) throw new Error(`Cinématique introuvable : « ${name} ».`); def = parseCine(await r.text()); }
    catch (e) { say(e.message || String(e), 'error'); return false; }
    if (id !== ask) return false;
    await Promise.race([sounds.load(soundFiles(def)), new Promise(r => setTimeout(r, 4000))]);
    if (id !== ask) return false;
    if (sounds.missing?.length) { for (const f of sounds.missing) say(`Cinématique « ${name} » : son introuvable (${f}).`); sounds.missing = []; }
    const c = { name: String(name), def, t: -1, clock: 0, paused: false, over: new CineOverlay(box()) };
    const canvas = rt()?.renderer?.canvas; c.css = [canvas?.style.transform || '', canvas?.style.clipPath || ''];
    if (def.skip) { const b = document.createElement('button'); b.className = 'p'; b.textContent = /^fr/i.test(navigator.language) ? 'Passer (Échap)' : 'Skip (Esc)'; b.onclick = skip; c.over.root.appendChild(b); c.skip = b; }
    sounds.pause(false); cur = c; lock(); void c.over.root.offsetHeight; c.over.bars(def.bars);
    return new Promise(done => { c.done = done; advance(0); });
  }

  const api = {
    play, stop: () => stop(false), skip, manual: false,
    get playing() { return !!cur; }, get name() { return cur ? cur.name : ''; }, get time() { return cur ? Math.max(0, cur.t) : 0; },
    /** Appelé par le monde 3D avant et après sa propre caméra : le jeu garde la sienne à jour, la scène se pose par-dessus. */
    before(W) { const c = cur || leaving; if (c && c.camera && W.camera === c.camera && c.game) W.camera = c.game; },
    after(W, core, dt) {
      const c = cur || leaving; if (!c) return;
      if (cur) { advance(api.manual ? Math.max(0, c.t) + dt : c.clock); if (cur !== c && leaving !== c) return; }
      const s = c.state?.camera; if (!s || !s.p || !W.camera) return;
      if (!c.camera) { c.camera = W.defaultCam.clone(false); }
      if (W.camera !== c.camera) c.game = W.camera;
      const g = c.game, cam = c.camera;
      cam.position.fromArray(s.p); cam.quaternion.fromArray(s.q); cam.scale.set(1, 1, 1); let fov = s.fov;
      const o = s.look && find3d(s.look); if (o) { const p = o.getWorldPosition(cam.position.clone()); cam.lookAt(p.x, p.y + s.lookUp, p.z); }
      let k = 1;
      if (cur && c.def.blendIn > 0) k = clamp(c.t / c.def.blendIn, 0, 1); else if (!cur) { c.out += Math.max(dt, 1e-3); k = 1 - clamp(c.out / c.def.blendOut, 0, 1); }
      if (k < 1) {
        k = curve.douce(k); const p = g.getWorldPosition(cam.position.clone()), q = g.getWorldQuaternion(cam.quaternion.clone());
        cam.position.lerpVectors(p, cam.position, k); cam.quaternion.slerpQuaternions(q, cam.quaternion.clone(), k); if (g.fov) fov = g.fov + (fov - g.fov) * k;
      }
      if (!cur && c.out >= c.def.blendOut) { W.camera = g; leaving = null; return; }
      if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
      W.camera = cam;
    },
    dispose() { stop(false); dead = true; }
  };
  requestAnimationFrame(tick); bind();
  return api;
}

const studioHost = () => !!document.body && document.body.classList.contains('un');
if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof requestAnimationFrame === 'function' && !window.__maxyCine && !studioHost()) window.__maxyCine = createGamePlayer();

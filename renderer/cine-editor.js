// Éditeur de cinématiques : une ligne de temps avec pistes, dans le panneau du bas, et l'aperçu dans la vue Scène.
// Les calculs et l'affichage sont ceux du jeu (maxy-cine.js) : ce qu'on voit ici est ce que le joueur verra.
import { parseCine, sampleCine, eventsBetween, listOf, hasKeys, CineOverlay, CineSounds, soundFiles } from './maxy-cine.js';

const LBL = 168, SNAP = 0.1;
const TYPES = {
  camera: ['Caméra', 'camera', '#5b9dff'], objet: ['Objet', 'box', '#7fd069'], son: ['Son', 'volume', '#e2a84e'], texte: ['Texte', 'edit', '#d987e0'],
  fondu: ['Fondu', 'sun', '#9aa0ab'], anim: ['Animation', 'clock', '#59c9c0'], message: ['Message', 'flag', '#ef7d6b']
};
const EASE = [['fluide', 'Fluide'], ['lineaire', 'Linéaire'], ['douce', 'Douce'], ['depart', 'Départ lent'], ['arrivee', 'Arrivée lente'], ['coupe', 'Coupe']];
const STYLES = [['titre', 'Grand titre'], ['sous-titre', 'Sous le titre'], ['bas', 'Sous-titre en bas']];
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

export class CineEditor {
  /** ctx : { type, files, read, write, create, choose, camera, setCamera, restoreCamera, object, objects, preview, restoreObjects, sounds, clips, url, box, menu, icon, esc, toast } */
  constructor(tools, view, ctx) {
    this.tools = tools; this.view = view; this.ctx = ctx;
    this.rel = null; this.cine = null; this.t = 0; this.pps = 90; this.playing = false; this.see = true; this.snap = true; this.sel = null; this.track = -1;
    this.undo = []; this.redo = []; this.active = false; this.focused = false;
    this.sfx = new CineSounds(rel => ctx.url(rel));
    addEventListener('mousedown', e => { this.focused = this.active && (view.contains(e.target) || tools.contains(e.target)); }, true);
    addEventListener('keydown', e => this.key(e), true);
  }
  async open(rel) {
    this.stop(); this.release();
    this.rel = rel || null; this.cine = null; this.sel = null; this.track = -1; this.t = 0; this.undo = []; this.redo = []; this.error = '';
    if (rel) try { this.cine = parseCine(await this.ctx.read(rel)); } catch (e) { this.error = e.message; }
    if (this.cine) { const w = (this.view.clientWidth || 900) - LBL - 270; this.pps = Math.max(20, Math.min(220, w / this.cine.duration)); this.loadSounds(); }
    this.render(); this.apply();
  }
  loadSounds() { const f = soundFiles(this.cine).filter(x => !this.sfx.buffers.has(x)); if (f.length) this.sfx.load(f).then(() => this.render()); }
  show(on) { this.active = on; if (on) { this.render(); this.apply(); } else { this.stop(); this.release(); } }

  // ---------- Modifications ----------
  mark() { this.undo.push(JSON.stringify(this.cine)); if (this.undo.length > 80) this.undo.shift(); this.redo = []; }
  save() { if (this.rel && this.cine) this.ctx.write(this.rel, this.cine); }
  edit(fn, { keep } = {}) { if (!keep) this.mark(); fn(); for (const tr of this.cine.tracks) listOf(tr).sort((a, b) => a.t - b.t); this.save(); this.render(); this.apply(); }
  back(from, to) { if (!from.length) return; to.push(JSON.stringify(this.cine)); this.cine = JSON.parse(from.pop()); this.sel = null; if (this.track >= this.cine.tracks.length) this.track = -1; this.save(); this.render(); this.apply(); }
  addTrack(type, name) {
    const tr = { type }; if (type === 'objet' || type === 'anim') tr.name = name || ''; if (type === 'fondu') tr.color = '#000000';
    tr[hasKeys(tr) ? 'keys' : 'items'] = [];
    this.edit(() => { this.cine.tracks.push(tr); this.track = this.cine.tracks.length - 1; this.sel = null; });
  }
  trackMenu(x, y) {
    const has = t => this.cine.tracks.some(k => k.type === t), names = this.ctx.objects(), sel = this.ctx.object();
    const add = t => ({ label: TYPES[t][0], ic: TYPES[t][1], fn: () => this.addTrack(t, sel ? sel.name : names[0]) });
    this.ctx.menu(x, y, ['Nouvelle piste', { ...add('camera'), disabled: has('camera') }, { ...add('objet'), disabled: !names.length }, add('son'), add('texte'), { ...add('fondu'), disabled: has('fondu') }, { ...add('anim'), disabled: !names.length }, add('message')]);
  }
  /** Ajoute une clé (ou un élément) au temps t sur la piste i. */
  addAt(i, t = this.t) {
    const tr = this.cine && this.cine.tracks[i]; if (!tr) return;
    t = r3(Math.max(0, Math.min(this.cine.duration, t)));
    let v = null;
    if (tr.type === 'camera') v = { ...this.ctx.camera(), ease: 'fluide' };
    else if (tr.type === 'objet') {
      const d = this.ctx.object(tr.name); if (!d) return this.ctx.toast(`« ${tr.name} » n'est pas dans cette scène.`, true);
      v = this.ctx.type === '3d' ? { position: d.position.map(r3), rotation: d.rotation.map(r3), scale: d.scale.map(r3), ease: 'fluide' } : { x: r3(d.x), y: r3(d.y), size: r3(d.size ?? 100), direction: r3(d.direction ?? 90), ease: 'fluide' };
    } else if (tr.type === 'fondu') v = { v: sampleCine(this.cine, t).fade.v < 0.5 ? 1 : 0, ease: 'douce' };
    else if (tr.type === 'texte') v = { d: 3, text: 'Ton texte', style: 'bas' };
    else if (tr.type === 'message') v = { name: 'message1' };
    else {
      const list = tr.type === 'son' ? this.ctx.sounds() : this.ctx.clips(tr.name);
      if (!list.length) return this.ctx.toast(tr.type === 'son' ? 'Aucun son dans le projet. Importe un fichier ou ouvre le Studio son.' : 'Aucune animation dans le projet.', true);
      v = tr.type === 'son' ? { file: list[0], volume: 1 } : { clip: list[0], once: false };
    }
    this.edit(() => {
      const l = listOf(tr), same = hasKeys(tr) && l.find(k => Math.abs(k.t - t) < 0.02);
      if (same) { const e = same.ease; Object.assign(same, v, { t: same.t, ease: e }); this.sel = same; }
      else { const k = { t, ...v }; l.push(k); this.sel = k; }
      this.track = i;
    });
    if (tr.type === 'son') this.loadSounds();
  }
  setCameraHere() {
    if (!this.cine) return;
    let i = this.cine.tracks.findIndex(t => t.type === 'camera');
    if (i < 0) { this.mark(); this.cine.tracks.unshift({ type: 'camera', keys: [] }); i = 0; }
    this.addAt(i);
  }
  remove() {
    if (!this.cine) return;
    if (this.sel) this.edit(() => { for (const tr of this.cine.tracks) { const l = listOf(tr), n = l.indexOf(this.sel); if (n >= 0) l.splice(n, 1); } this.sel = null; });
    else if (this.track >= 0) this.edit(() => { this.cine.tracks.splice(this.track, 1); this.track = -1; });
  }
  key(e) {
    if (!this.active || !this.focused || !this.cine || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, done = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === ' ') { done(); this.play(); }
    else if (k === 'delete' || k === 'backspace') { done(); this.remove(); }
    else if (c && k === 'z' && !e.shiftKey) { done(); this.back(this.undo, this.redo); }
    else if (c && (k === 'y' || (k === 'z' && e.shiftKey))) { done(); this.back(this.redo, this.undo); }
    else if (c || e.altKey) return;
    else if (k === 'c') { done(); this.setCameraHere(); }
    else if (k === 'k') { done(); this.addAt(this.track); }
    else if (k === 'arrowleft' || k === 'arrowright') { done(); this.seek(this.t + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)); }
    else if (k === 'home' || k === 'end') { done(); this.seek(k === 'home' ? 0 : this.cine.duration); }
  }

  // ---------- Aperçu ----------
  apply() {
    if (!this.cine || !this.active) return;
    const s = sampleCine(this.cine, this.t);
    if (!this.over) { this.over = new CineOverlay(this.ctx.box()); this.over.root.style.zIndex = 3; }
    this.over.bars(this.see && this.cine.bars); this.over.draw(this.see ? s : { fade: { v: 0, color: '#000' }, texts: s.texts });
    if (this.see && s.camera) this.ctx.setCamera(s.camera); else this.ctx.restoreCamera();
    this.ctx.preview(s.objects);
  }
  release() { if (this.over) { this.over.remove(); this.over = null; } this.ctx.restoreCamera(); this.ctx.restoreObjects(); }
  seek(t) { if (!this.cine) return; this.stop(true); this.t = Math.max(0, Math.min(this.cine.duration, t)); this.cursor(); this.apply(); }
  play() {
    if (!this.cine) return;
    if (this.playing) return this.stop();
    if (this.t >= this.cine.duration - 0.01) this.t = 0;
    this.playing = true; this.sfx.pause(false);
    // Un son déjà commencé reprend à l'endroit où il en serait
    for (const e of eventsBetween(this.cine, -1, this.t)) if (e.type === 'son' && (!e.d || e.t + e.d > this.t) && e.t < this.t) this.sfx.start(e, this.t - e.t);
    let last = performance.now(), prev = this.t - 1e-6;
    const tick = now => {
      if (!this.playing) return;
      this.t = Math.min(this.cine.duration, this.t + Math.max(0, now - last) / 1000); last = now;
      for (const e of eventsBetween(this.cine, prev, this.t)) if (e.type === 'son') this.sfx.start(e, this.t - e.t);
      prev = this.t; this.apply(); this.cursor();
      if (this.t >= this.cine.duration) this.stop(); else this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick); this.bar();
  }
  stop(quiet) { const was = this.playing; this.playing = false; cancelAnimationFrame(this.raf); this.sfx.stop(); if (was) this.bar(); }

  // ---------- Affichage ----------
  bar() {
    const { icon, esc } = this.ctx, on = !!this.cine;
    this.tools.innerHTML = `<select class="f" id="cineFile" title="Cinématique ouverte"><option value="">(aucune cinématique)</option>${this.ctx.files().map(c => `<option value="${esc(c)}"${c === this.rel ? ' selected' : ''}>${esc(c.split('/').pop().replace(/\.cine$/, ''))}</option>`).join('')}</select>
      <button class="un-btn sm" id="cineNew">${icon('plus', 12)}Nouvelle</button>
      ${on ? `<button class="un-btn sm${this.playing ? ' on' : ''}" id="cinePlay" title="Lire ou arrêter (Espace)">${icon(this.playing ? 'pause' : 'play', 12)}${this.playing ? 'Pause' : 'Lecture'}</button>
      <button class="un-btn sm primary" id="cineCam" title="Enregistre la position de la vue Scène au temps du curseur (C)">${icon('camera', 12)}Poser la caméra ici</button>
      <button class="un-btn sm" id="cineTrack">${icon('plus', 12)}Piste</button>
      <button class="un-chip${this.see ? ' on' : ''}" id="cineSee" title="Regarder à travers la caméra de la cinématique">${icon(this.see ? 'eye' : 'eyeOff', 13)}</button>
      <button class="un-chip${this.snap ? ' on' : ''}" id="cineSnap" title="Aimanter les clés entre elles et sur la grille">${icon('grid', 13)}</button>
      <input type="range" id="cineZoom" min="10" max="400" value="${Math.round(this.pps)}" title="Zoom de la ligne de temps" style="width:64px">` : ''}`;
    const q = s => this.tools.querySelector(s);
    q('#cineFile').onchange = e => this.ctx.choose(e.target.value); q('#cineNew').onclick = () => this.ctx.create();
    if (!on) return;
    q('#cinePlay').onclick = () => this.play(); q('#cineCam').onclick = () => this.setCameraHere();
    q('#cineTrack').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); this.trackMenu(r.left, r.bottom + 4); };
    q('#cineSee').onclick = () => { this.see = !this.see; this.bar(); this.apply(); };
    q('#cineSnap').onclick = () => { this.snap = !this.snap; this.bar(); };
    q('#cineZoom').oninput = e => { this.pps = +e.target.value; this.render(false); };
  }
  span(tr, k) { if (tr.type === 'texte') return k.d; if (tr.type === 'son') { const b = this.sfx.buffers.get(k.file); return k.d || (b ? b.duration : 1); } return 0; }
  label(tr) { return tr.type === 'objet' || tr.type === 'anim' ? tr.name || TYPES[tr.type][0] : TYPES[tr.type][0]; }
  render(bar = true) {
    if (bar) this.bar();
    const { icon, esc } = this.ctx, c = this.cine;
    if (!c) {
      this.view.innerHTML = `<div class="an-empty">${this.error ? `<b>${esc(this.error)}</b> Le fichier n'a pas été modifié.` : '<b>Aucune cinématique ouverte.</b> Clique sur « Nouvelle ». Place ensuite la vue Scène où tu veux et clique sur « Poser la caméra ici » : chaque clic ajoute un plan au temps du curseur.'}</div>`;
      return;
    }
    const old = this.view.querySelector('.ci-scroll'), sx = old ? old.scrollLeft : 0, sy = old ? old.scrollTop : 0;
    const W = c.duration * this.pps, step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120, 300].find(s => s * this.pps >= 46) || 600;
    let ticks = ''; for (let t = 0, n = 0; t <= c.duration + 1e-6 && n < 2000; t = ++n * step) ticks += `<span style="left:${t * this.pps}px">${step < 1 ? +t.toFixed(2) : t} s</span>`;
    const rows = c.tracks.map((tr, i) => {
      const col = TYPES[tr.type][2];
      const items = listOf(tr).map((k, n) => {
        const x = k.t * this.pps, on = k === this.sel ? ' sel' : '';
        if (hasKeys(tr)) return `<i class="ci-key${on}${k.ease === 'coupe' ? ' cut' : ''}" data-k="${n}" style="left:${x}px" title="${r2(k.t)} s"></i>`;
        const w = this.span(tr, k) * this.pps, name = tr.type === 'texte' ? k.text : tr.type === 'son' ? k.file.split('/').pop() : tr.type === 'anim' ? k.clip.split('/').pop().replace(/\.anim$/, '') : k.name;
        return `<div class="ci-item${on}${w ? '' : ' dot'}" data-k="${n}" style="left:${x}px;${w ? `width:${Math.max(8, w)}px` : ''}" title="${esc(name)}">${tr.type === 'son' ? '<canvas></canvas>' : ''}<span>${esc(name)}</span>${tr.type === 'texte' || tr.type === 'son' ? '<b data-end></b>' : ''}</div>`;
      }).join('');
      const l = listOf(tr), line = hasKeys(tr) && l.length > 1 ? `<u style="left:${l[0].t * this.pps}px;width:${(l[l.length - 1].t - l[0].t) * this.pps}px"></u>` : '';
      return `<div class="ci-row${i === this.track ? ' on' : ''}${tr.off ? ' off' : ''}" data-i="${i}" style="--c:${col}"><div class="ci-lbl" title="${esc(this.label(tr))}">${icon(TYPES[tr.type][1], 13)}<span>${esc(this.label(tr))}</span><button data-off title="Couper ou remettre la piste">${icon(tr.off ? 'eyeOff' : 'eye', 12)}</button><button data-add title="Ajouter au temps du curseur (K)">${icon('plus', 12)}</button></div><div class="ci-lane" style="width:${W}px">${line}${items}</div></div>`;
    }).join('');
    this.view.innerHTML = `<div class="ci-body"><div class="ci-scroll"><div class="ci-in" style="width:${LBL + W + 40}px"><div class="ci-row ci-top"><div class="ci-lbl"><span class="ci-time">${clock(this.t)}</span></div><div class="ci-ruler" style="width:${W}px">${ticks}</div></div>${rows}<div class="ci-cursor"><s></s></div></div></div><div class="ci-side">${this.side()}</div></div>`;
    const sc = this.view.querySelector('.ci-scroll'); sc.scrollLeft = sx; sc.scrollTop = sy;
    this.waves(); this.bind(); this.cursor();
  }
  waves() {
    this.view.querySelectorAll('.ci-item canvas').forEach(cv => {
      const el = cv.parentElement, tr = this.cine.tracks[+el.closest('.ci-row').dataset.i], k = listOf(tr)[+el.dataset.k], b = this.sfx.buffers.get(k.file); if (!b) return;
      const w = cv.width = Math.min(2000, el.clientWidth), h = cv.height = 20, d = b.getChannelData(0), g = cv.getContext('2d'), n = Math.min(d.length, this.span(tr, k) * b.sampleRate) / w; g.fillStyle = 'rgba(255,255,255,.45)';
      for (let x = 0; x < w; x++) { let m = 0; for (let j = Math.floor(x * n), e = j + n, s = Math.max(1, Math.floor(n / 40)); j < e; j += s) m = Math.max(m, Math.abs(d[j] || 0)); g.fillRect(x, h / 2 - m * h / 2, 1, Math.max(1, m * h)); }
    });
  }
  /** Colonne de droite : la clé choisie, sinon la piste, sinon la cinématique. */
  side() {
    const { esc } = this.ctx, c = this.cine, tr = c.tracks[this.track], k = this.sel;
    const F = (label, html) => `<label>${label}</label>${html}`;
    const N = (p, v, st = 0.1) => `<input class="f" type="number" step="${st}" data-f="${p}" data-n value="${r3(v)}">`;
    const O = (p, v, list) => `<select class="f" data-f="${p}">${list.map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
    const B = (p, v, label) => `<label class="in-check full"><input type="checkbox" data-f="${p}"${v ? ' checked' : ''}>${label}</label>`;
    const X = (p, v) => `<input class="f" data-f="${p}" value="${esc(v)}" spellcheck="false">`;
    const V = (p, v) => `<div class="ci-v3">${v.map((n, i) => N(p + '.' + i, n)).join('')}</div>`;
    let h = '', title = '';
    if (k && tr) {
      title = hasKeys(tr) ? 'Clé' : this.label(tr);
      h = F('Temps (s)', N('t', k.t));
      if (tr.type === 'camera') h += k.p ? F('Position', V('p', k.p)) + F('Champ de vision', N('fov', k.fov, 1)) : F('X', N('x', k.x, 1)) + F('Y', N('y', k.y, 1)) + F('Zoom', N('zoom', k.zoom));
      if (tr.type === 'objet') for (const [p, n] of [['position', 'Position'], ['rotation', 'Rotation'], ['scale', 'Échelle']]) if (k[p]) h += F(n, V(p, k[p]));
      if (tr.type === 'objet') { for (const [p, n] of [['x', 'X'], ['y', 'Y'], ['size', 'Taille'], ['direction', 'Direction']]) if (k[p] != null) h += F(n, N(p, k[p], 1)); h += F('Visible', O('visible', k.visible == null ? '' : String(k.visible), [['', 'Inchangé'], ['true', 'Oui'], ['false', 'Non']])); }
      if (tr.type === 'fondu') h += F('Opacité', N('v', k.v, 0.05));
      if (tr.type === 'texte') h += F('Durée (s)', N('d', k.d)) + F('Style', O('style', k.style, STYLES)) + `<textarea class="f full" data-f="text" rows="3">${esc(k.text)}</textarea>`;
      if (tr.type === 'son') h += F('Fichier', O('file', k.file, this.ctx.sounds().map(f => [f, f.split('/').pop()]))) + F('Volume', N('volume', k.volume, 0.05)) + F('Durée (s)', N('d', k.d || 0));
      if (tr.type === 'anim') h += F('Clip', O('clip', k.clip, this.ctx.clips(tr.name).map(f => [f, f.split('/').pop().replace(/\.anim$/, '')]))) + B('once', k.once, 'Une seule fois');
      if (tr.type === 'message') h += F('Message', X('name', k.name)) + '<p class="full">Envoyé à tous les scripts, même si le joueur passe la scène.</p>';
      if (hasKeys(tr)) h += F('Jusqu\'à la suivante', O('ease', k.ease, EASE));
      h += '<button class="un-btn sm full" data-del>Supprimer (Suppr)</button>';
    } else if (tr) {
      title = 'Piste ' + TYPES[tr.type][0].toLowerCase();
      const names = this.ctx.objects().map(n => [n, n]);
      if (tr.type === 'camera' && this.ctx.type === '3d') h += F('Regarde', O('look', tr.look || '', [['', 'Comme posée'], ...names])) + F('Hauteur visée', N('lookUp', tr.lookUp || 0)) + F('Caméra portée', N('shake', tr.shake || 0));
      if (tr.type === 'objet' || tr.type === 'anim') h += F('Objet', O('name', tr.name, names));
      if (tr.type === 'fondu') h += F('Couleur', `<input type="color" data-f="color" value="${tr.color}">`);
      h += '<button class="un-btn sm full" data-del>Supprimer la piste</button>';
    } else {
      title = 'Cinématique';
      h = F('Durée (s)', N('duration', c.duration, 0.5)) + B('bars', c.bars, 'Bandes noires') + B('skip', c.skip, 'Le joueur peut passer (Échap)') + B('lock', c.lock, 'Bloquer les commandes du jeu');
      if (this.ctx.type === '3d') h += F('Raccord au début (s)', N('blendIn', c.blendIn)) + F('Raccord à la fin (s)', N('blendOut', c.blendOut));
      h += `<p class="full">Dans un script : <code>play cinematic [${esc(this.rel.split('/').pop().replace(/\.cine$/, ''))}]</code></p>`;
    }
    return `<h4>${esc(title)}</h4><div class="ci-form">${h}</div>`;
  }
  field(el) {
    const p = el.dataset.f, target = this.sel && this.track >= 0 ? this.sel : this.cine.tracks[this.track] || this.cine;
    let v = el.type === 'checkbox' ? el.checked : 'n' in el.dataset ? parseFloat(el.value) : el.value;
    if ('n' in el.dataset && !Number.isFinite(v)) return this.render();
    this.mark();
    const [a, i] = p.split('.');
    if (i != null) target[a][+i] = v; else if (p === 'visible') { if (v === '') delete target.visible; else target.visible = v === 'true'; } else target[p] = v;
    if (p === 'd' && !(v > 0)) delete target.d;
    const chosen = this.sel ? [this.track, listOf(this.cine.tracks[this.track]).indexOf(this.sel)] : null;
    if (p === 't') target.t = Math.max(0, Math.min(this.cine.duration, v));
    this.cine = parseCine(this.cine);              // mêmes limites que dans le jeu
    if (chosen) this.sel = listOf(this.cine.tracks[chosen[0]])[p === 't' ? listOf(this.cine.tracks[chosen[0]]).findIndex(k => k.t === target.t) : chosen[1]] || null;
    if (p === 'file') this.loadSounds();
    this.save(); this.render(); this.apply();
  }
  bind() {
    const v = this.view, sc = v.querySelector('.ci-scroll');
    const at = e => { const r = v.querySelector('.ci-ruler').getBoundingClientRect(); return Math.max(0, Math.min(this.cine.duration, (e.clientX - r.left) / this.pps)); };
    const drag = (move, end) => { const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); if (end) end(); }; addEventListener('mousemove', move); addEventListener('mouseup', up); };
    const snapTo = (t, self) => {
      if (!this.snap) return r3(t);
      let best = r3(Math.round(t / SNAP) * SNAP), d = Math.min(SNAP, 5 / this.pps);
      for (const x of [this.t, ...this.cine.tracks.flatMap(tr => listOf(tr).filter(k => k !== self).flatMap(k => [k.t, k.t + this.span(tr, k)]))]) if (Math.abs(x - t) < Math.max(d, 6 / this.pps)) { best = r3(x); break; }
      return best;
    };
    const scrub = e => { if (e.button) return; e.preventDefault(); this.seek(at(e)); drag(m => this.seek(at(m))); };
    v.querySelector('.ci-ruler').onmousedown = scrub;
    v.querySelectorAll('.ci-row[data-i]').forEach(row => {
      const i = +row.dataset.i, tr = this.cine.tracks[i], lane = row.querySelector('.ci-lane');
      row.querySelector('.ci-lbl').onmousedown = e => { if (e.target.closest('button')) return; this.track = i; this.sel = null; this.render(); };
      row.querySelector('[data-off]').onclick = () => this.edit(() => { if (tr.off) delete tr.off; else tr.off = true; });
      row.querySelector('[data-add]').onclick = () => this.addAt(i);
      lane.ondblclick = e => { if (e.target === lane) this.addAt(i, this.snap ? Math.round(at(e) / SNAP) * SNAP : at(e)); };
      lane.onmousedown = e => {
        const el = e.target.closest('[data-k]');
        if (!el) { if (this.track !== i || this.sel) { this.track = i; this.sel = null; this.render(); } return scrub(e); }
        if (e.button) return; e.preventDefault(); this.stop();
        const k = listOf(tr)[+el.dataset.k], x0 = e.clientX, t0 = k.t, d0 = this.span(tr, k), end = e.target.closest('[data-end]'); let moved = false;
        this.track = i; this.sel = k; this.render();
        drag(m => {
          if (!moved && Math.abs(m.clientX - x0) < 3) return;
          if (!moved) { moved = true; this.mark(); }
          const dt = (m.clientX - x0) / this.pps;
          if (end) k.d = Math.max(0.1, r3(snapTo(k.t + d0 + dt, k) - k.t)); else k.t = Math.max(0, Math.min(this.cine.duration, snapTo(t0 + dt, k)));
          listOf(tr).sort((a, b) => a.t - b.t); this.render(false); this.apply();
        }, () => { if (moved) this.save(); else if (hasKeys(tr)) this.seek(k.t); });
      };
    });
    sc.onwheel = e => {
      if (!e.ctrlKey) return; e.preventDefault();
      const t = at(e), x = e.clientX - sc.getBoundingClientRect().left - LBL; this.pps = Math.max(10, Math.min(400, this.pps * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      this.render(); this.view.querySelector('.ci-scroll').scrollLeft = t * this.pps - x;
    };
    v.querySelectorAll('.ci-side [data-f]').forEach(el => { el.onchange = () => this.field(el); });
    const del = v.querySelector('.ci-side [data-del]'); if (del) del.onclick = () => this.remove();
  }
  cursor() {
    const c = this.view.querySelector('.ci-cursor'), t = this.view.querySelector('.ci-time'); if (!c) return;
    c.style.left = LBL + this.t * this.pps + 'px'; t.textContent = clock(this.t);
    if (this.playing) { const sc = this.view.querySelector('.ci-scroll'), x = this.t * this.pps; if (x > sc.scrollLeft + sc.clientWidth - LBL - 30) sc.scrollLeft = x - 40; }
  }
}

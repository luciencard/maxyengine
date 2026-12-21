// Vue Scène 2D de l'éditeur : la scène Scratch (480 × 360) avec ses lutins, déplaçables à la souris,
// ses cartes de tuiles (peintes à la souris) et l'aperçu des lumières 2D.
import * as d2 from './sc2d.js';
export class SceneView2D {
  constructor(container, opts) {
    this.el = container;
    this.opts = opts;
    this.canvas = document.createElement('canvas');
    this.canvas.tabIndex = 0;
    container.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d');
    this.scene = null;
    this.selected = null;
    this.images = new Map();
    this.showGrid = true;
    this.brush = null;      // { tile, tool: 'paint' | 'erase' | 'fill' } : donné par l'Inspecteur d'une carte de tuiles
    this.bind();
    new ResizeObserver(() => this.draw()).observe(container);
  }

  image(rel) {
    if (!rel) return null;
    if (!this.images.has(rel)) {
      const img = new Image();
      img.onload = () => this.draw();
      img.src = this.opts.resolveUrl(rel);
      this.images.set(rel, img);
    }
    const img = this.images.get(rel);
    return img.complete && img.naturalWidth ? img : null;
  }
  reloadImages() { this.images.clear(); this.draw(); }

  load(scene) { this.scene = scene; this.draw(); }
  // Aperçu d'animation : valeurs affichées à la place de celles de la scène, sans la modifier
  setOverride(id, vals) { if (!this.over) this.over = new Map(); this.over.set(id, vals); this.draw(); }
  clearOverrides() { if (this.over && this.over.size) { this.over.clear(); this.draw(); } }
  ov(o) { const v = this.over && this.over.get(o.id); return v ? { ...o, ...v } : o; }
  updateObject() { this.draw(); }
  setTransform() { this.draw(); }
  addObject() { this.draw(); }
  removeObject(id) { if (this.selected === id) this.selected = null; this.draw(); }
  select(id) { this.selected = id; this.draw(); }
  setGrid(on) { this.showGrid = on; this.draw(); }
  setTool() {} setSpace() {} setSnapMode() {} setEnvironment() {}
  focus() {}

  // Échelle et origine : la scène garde ses proportions 4:3, centrée.
  layout() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    const k = Math.min((w - 40) / 480, (h - 40) / 360);
    return { w, h, k: Math.max(0.2, k), ox: w / 2, oy: h / 2 };
  }
  toStage(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const { k, ox, oy } = this.layout();
    return { x: (clientX - r.left - ox) / k, y: -(clientY - r.top - oy) / k };
  }
  spriteRect(o) {
    if (o.kind === 'tilemap') { const s = +o.size || 24; return { img: null, w: o.cols * s, h: o.rows * s, cx: o.x + o.cols * s / 2, cy: o.y - o.rows * s / 2 }; }
    if (o.kind === 'light2d') return { img: null, w: 22, h: 22 };
    const img = this.image((o.costumes || [])[0]);
    const s = (+o.size || 100) / 100;
    const w = (img ? img.naturalWidth : 60) * s, h = (img ? img.naturalHeight : 60) * s;
    return { img, w, h };
  }
  hit(x, y) {
    const objs = (this.scene && this.scene.objects) || [];
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = this.ov(objs[i]);
      const { w, h, cx = o.x, cy = o.y } = this.spriteRect(o);
      if (o.kind === 'tilemap' && o.id !== this.selected) continue;      // une carte se choisit dans la Hiérarchie : elle couvre souvent toute la scène
      if (Math.abs(x - cx) <= w / 2 && Math.abs(y - cy) <= h / 2) return o;
    }
    return null;
  }

  draw() {
    const c = this.canvas, g = this.g;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const { w, h, k, ox, oy } = this.layout();
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#2b2c30'; g.fillRect(0, 0, w, h);
    g.save();
    g.translate(ox, oy); g.scale(k, k);
    g.fillStyle = '#ffffff'; g.fillRect(-240, -180, 480, 360);
    const stage = (this.scene && this.scene.stage) || {};
    const bg = this.image((stage.backdrops || [])[0]);
    if (bg) g.drawImage(bg, -240, -180, 480, 360);
    if (this.showGrid) {
      g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 1 / k;
      for (let x = -240; x <= 240; x += 40) { g.beginPath(); g.moveTo(x, -180); g.lineTo(x, 180); g.stroke(); }
      for (let y = -180; y <= 180; y += 40) { g.beginPath(); g.moveTo(-240, y); g.lineTo(240, y); g.stroke(); }
      g.strokeStyle = 'rgba(0,0,0,.18)';
      g.beginPath(); g.moveTo(0, -180); g.lineTo(0, 180); g.moveTo(-240, 0); g.lineTo(240, 0); g.stroke();
    }
    g.beginPath(); g.rect(-240, -180, 480, 360); g.clip();
    for (const o0 of (this.scene && this.scene.objects) || []) {
      const o = this.ov(o0);
      if (o.kind === 'tilemap') { g.globalAlpha = o.visible === false ? 0.35 : 1; d2.drawTiles(g, o, this.image(o.tileset)); g.globalAlpha = 1; continue; }
      if (o.kind === 'light2d') continue;
      const { img, w: sw, h: sh } = this.spriteRect(o);
      g.save();
      g.translate(o.x, -o.y);
      if (o.rotationStyle !== "don't rotate") {
        const a = ((+o.direction || 90) - 90) * Math.PI / 180;
        if (o.rotationStyle === 'left-right') { if ((+o.direction || 90) < 0) g.scale(-1, 1); }
        else g.rotate(a);
      }
      g.globalAlpha = o.visible === false ? 0.35 : 1;
      if (img) g.drawImage(img, -sw / 2, -sh / 2, sw, sh);
      else { g.fillStyle = '#855cd6'; g.beginPath(); g.arc(0, 0, 30 * (+o.size || 100) / 100, 0, Math.PI * 2); g.fill(); }
      g.restore();
    }
    this.drawLights(g, k);
    g.restore();
    // Sélection
    const sel0 = this.selected && ((this.scene && this.scene.objects) || []).find(o => o.id === this.selected);
    const sel = sel0 && this.ov(sel0);
    if (sel) {
      const { w: sw, h: sh, cx = sel.x, cy = sel.y } = this.spriteRect(sel);
      g.strokeStyle = '#ffa733'; g.lineWidth = 2;
      g.strokeRect(ox + (cx - sw / 2) * k, oy - (cy + sh / 2) * k, sw * k, sh * k);
      if (sel.kind === 'tilemap') {      // grille des tuiles et case sous la souris
        const s = (+sel.size || 24) * k, x0 = ox + sel.x * k, y0 = oy - sel.y * k;
        if (s >= 6) { g.strokeStyle = 'rgba(255,167,51,.22)'; g.lineWidth = 1; g.beginPath(); for (let c = 1; c < sel.cols; c++) { g.moveTo(x0 + c * s, y0); g.lineTo(x0 + c * s, y0 + sel.rows * s); } for (let r = 1; r < sel.rows; r++) { g.moveTo(x0, y0 + r * s); g.lineTo(x0 + sel.cols * s, y0 + r * s); } g.stroke(); }
        if (this.hover && this.brush) { g.strokeStyle = this.brush.tool === 'erase' ? '#ff6b6b' : '#ffffff'; g.lineWidth = 2; g.strokeRect(x0 + this.hover.c * s, y0 + this.hover.r * s, s, s); }
      }
      if (sel.kind === 'light2d') { g.strokeStyle = 'rgba(255,217,160,.7)'; g.setLineDash([5, 4]); g.beginPath(); g.arc(ox + sel.x * k, oy - sel.y * k, (+sel.radius || 160) * k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
      g.fillStyle = '#ffa733';
      g.font = '600 11px Segoe UI, sans-serif';
      g.fillText(`${sel.name}  x ${Math.round(sel.x)}  y ${Math.round(sel.y)}`, ox + (cx - sw / 2) * k, oy - (cy + sh / 2) * k - 6);
    }
    // les lumières se voient et se choisissent toujours, même éteintes
    for (const o of (this.scene && this.scene.objects) || []) {
      if (o.kind !== 'light2d') continue;
      const f = o.follow && this.scene.objects.find(s => s.kind === 'sprite' && s.name === o.follow), lx = f ? f.x : o.x, ly = f ? f.y : o.y;
      const x = ox + lx * k, y = oy - ly * k;
      g.fillStyle = o.color || '#ffd9a0'; g.strokeStyle = '#1e1f22'; g.lineWidth = 2; g.globalAlpha = o.visible === false ? 0.4 : 1;
      g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.stroke(); g.globalAlpha = 1;
    }
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '11px Segoe UI, sans-serif';
    g.textAlign = 'right'; g.fillText('480 × 360', ox + 240 * k, oy - 180 * k - 6); g.textAlign = 'left';
  }

  /** Aperçu des lumières 2D, comme dans le jeu (mêmes calculs que sc2d-ext.js). */
  drawLights(g, k) {
    const L = this.scene && this.scene.stage && this.scene.stage.lighting; if (!L || !L.enabled) return;
    const objs = this.scene.objects.map(o => this.ov(o)), q = Math.min(2, Math.max(1, k)) * 0.75;
    const cv = this.lightCv || (this.lightCv = [document.createElement('canvas'), document.createElement('canvas')]);
    for (const c of cv) { c.width = Math.round(480 * q); c.height = Math.round(360 * q); }
    const rects = objs.filter(o => o.kind === 'sprite' && o.shadow && o.visible !== false).map(o => { const { w, h } = this.spriteRect(o); return [o.x - w / 2, -o.y - h / 2, o.x + w / 2, -o.y + h / 2]; });
    const lights = objs.filter(o => o.kind === 'light2d' && o.visible !== false).map(o => {
      const f = o.follow && objs.find(s => s.kind === 'sprite' && s.name === o.follow); return { ...o, x: f ? f.x : o.x, y: -(f ? f.y : o.y) };
    });
    d2.drawLighting(cv[0].getContext('2d'), cv[1].getContext('2d'), L, lights, d2.occluders(objs.filter(o => o.kind === 'tilemap'), rects), q, 0);
    g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(cv[0], -240, -180, 480, 360); g.globalCompositeOperation = 'screen'; g.drawImage(cv[1], -240, -180, 480, 360); g.restore();
  }
  /** Peint, gomme ou remplit la carte sélectionnée sous le point p. Renvoie vrai si la carte a changé. */
  paint(m, p, erase) {
    const { c, r } = d2.cellAt(m, p.x, p.y); if (c < 0 || r < 0 || c >= m.cols || r >= m.rows) return false;
    const b = this.brush, v = erase || b.tool === 'erase' ? -1 : b.tile;
    if (b.tool !== 'fill' || erase) return d2.setCell(m, c, r, v);
    const from = d2.cellOf(m, c, r); if (from === v) return false;
    const todo = [[c, r]];      // remplissage : toutes les cases voisines qui ont la même tuile
    while (todo.length) { const [x, y] = todo.pop(); if (d2.cellOf(m, x, y) !== from || x < 0 || y < 0 || x >= m.cols || y >= m.rows) continue; d2.setCell(m, x, y, v); todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
    return true;
  }
  bind() {
    const c = this.canvas;
    let drag = null, stroke = null;
    const tilemap = () => { const o = this.selected && this.scene && this.scene.objects.find(x => x.id === this.selected); return o && o.kind === 'tilemap' && this.brush ? o : null; };
    c.addEventListener('contextmenu', e => { if (tilemap()) e.preventDefault(); });
    c.addEventListener('pointerdown', e => {
      const m = tilemap();
      if (m && (e.button === 0 || e.button === 2)) {
        const p = this.toStage(e.clientX, e.clientY), { c: cc, r } = d2.cellAt(m, p.x, p.y);
        if (cc >= 0 && r >= 0 && cc < m.cols && r < m.rows) {
          c.focus(); stroke = { m, erase: e.button === 2, changed: false }; this.opts.onBeforeChange(); c.setPointerCapture(e.pointerId);
          if (this.paint(m, p, stroke.erase)) { stroke.changed = true; this.draw(); }
          return;
        }
      }
      if (e.button !== 0) return;
      c.focus();
      const p = this.toStage(e.clientX, e.clientY);
      const o = this.hit(p.x, p.y);
      this.opts.onSelect(o ? o.id : null);
      if (o) {
        drag = { o, dx: p.x - o.x, dy: p.y - o.y, moved: false };
        c.setPointerCapture(e.pointerId);
      }
    });
    c.addEventListener('pointermove', e => {
      const m = tilemap();
      if (m) { const p = this.toStage(e.clientX, e.clientY), h = d2.cellAt(m, p.x, p.y), inside = h.c >= 0 && h.r >= 0 && h.c < m.cols && h.r < m.rows; const was = this.hover; this.hover = inside ? h : null; if (!was !== !this.hover || (was && this.hover && (was.c !== h.c || was.r !== h.r))) this.draw(); if (stroke) { if (stroke.m.id === m.id && this.brush.tool !== 'fill' && this.paint(m, p, stroke.erase)) { stroke.changed = true; this.draw(); } return; } c.style.cursor = inside ? 'crosshair' : 'default'; if (inside) return; }
      else if (this.hover) { this.hover = null; this.draw(); }
      if (!drag) { const p = this.toStage(e.clientX, e.clientY); c.style.cursor = this.hit(p.x, p.y) ? 'move' : 'default'; return; }
      const p = this.toStage(e.clientX, e.clientY);
      if (!drag.moved) { this.opts.onBeforeChange(); drag.moved = true; }
      let x = p.x - drag.dx, y = p.y - drag.dy;
      if (e.ctrlKey) { x = Math.round(x / 10) * 10; y = Math.round(y / 10) * 10; }
      drag.o.x = Math.round(x); drag.o.y = Math.round(y);
      this.draw();
      this.opts.onLiveTransform && this.opts.onLiveTransform(drag.o);
    });
    c.addEventListener('pointerup', () => { if (stroke) { if (stroke.changed) this.opts.onChange(stroke.m); stroke = null; } if (drag && drag.moved) this.opts.onChange(drag.o); drag = null; });
    c.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.draw(); } });
    c.addEventListener('keydown', e => {
      const o = this.selected && this.scene.objects.find(x => x.id === this.selected);
      if (!o) return;
      const step = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (!d) return;
      e.preventDefault();
      this.opts.onBeforeChange();
      o.x += d[0]; o.y += d[1];
      this.draw();
      this.opts.onChange(o);
    });
    c.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/sc-asset')) { e.preventDefault(); this.el.classList.add('drop'); } });
    c.addEventListener('dragleave', () => this.el.classList.remove('drop'));
    c.addEventListener('drop', e => {
      this.el.classList.remove('drop');
      const rel = e.dataTransfer.getData('text/sc-asset');
      if (!rel) return;
      e.preventDefault();
      const p = this.toStage(e.clientX, e.clientY);
      const o = this.hit(p.x, p.y);
      this.opts.onDropAsset(rel, [Math.round(p.x), Math.round(p.y), 0], o ? o.id : null);
    });
  }
}

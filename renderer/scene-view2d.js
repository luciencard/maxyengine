// Vue Scène 2D de l'éditeur : la scène Scratch (480 × 360) avec ses lutins, déplaçables à la souris,
// ses cartes de tuiles (peintes à la souris, même hors du premier écran), le zoom/déplacement et l'aperçu des lumières 2D.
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
    this.cam = { zoom: 1, x: 0, y: 0 };
    this.spaceDown = false;
    this.segCache = null;
    this.lightCache = null;
    this.initBar();
    this.bind();
    new ResizeObserver(() => this.draw()).observe(container);
  }

  initBar() {
    const bar = document.createElement('div');
    bar.className = 'v2-bar';
    bar.innerHTML = `<div class="v2-seg"><button type="button" data-v2="out" title="Dézoomer">−</button><button type="button" class="v2-pct" data-v2="reset" title="Revenir au cadre 480 × 360 (0 ou F)">100 %</button><button type="button" data-v2="in" title="Zoomer">+</button></div><button type="button" class="un-chip v2-reset" data-v2="reset" title="Revenir au cadre 480 × 360 (0 ou F)">Cadre 480 × 360</button>`;
    for (const ev of ['pointerdown', 'mousedown', 'wheel', 'dblclick', 'contextmenu']) bar.addEventListener(ev, e => e.stopPropagation());
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-v2]'); if (!b) return;
      const a = b.dataset.v2, w = this.el.clientWidth, h = this.el.clientHeight;
      if (a === 'reset') this.resetView();
      else { this.cam = d2.zoomView(this.cam, w, h, w / 2, h / 2, a === 'in' ? 1.25 : 1 / 1.25); this.draw(); }
    });
    const host = this.el.previousElementSibling;
    if (host && host.classList.contains('un-scenebar')) host.insertBefore(bar, host.firstChild);
    else { bar.classList.add('v2-float'); this.el.appendChild(bar); }
    this.bar = bar;
  }
  isDefaultView() { return Math.abs(this.cam.zoom - 1) < 1e-4 && Math.abs(this.cam.x) < 0.5 && Math.abs(this.cam.y) < 0.5; }
  updateBar() {
    if (!this.bar) return;
    const pct = this.bar.querySelector('.v2-pct'), rst = this.bar.querySelector('.v2-reset');
    if (pct) pct.textContent = `${Math.round(this.cam.zoom * 100)} %`;
    if (rst) rst.classList.toggle('on', !this.isDefaultView());
  }
  resetView() { this.cam = { zoom: 1, x: 0, y: 0 }; this.draw(); }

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

  load(scene) { this.scene = scene; this.segCache = null; this.lightCache = null; this.draw(); }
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
  focus(id) {
    if (!id) { this.resetView(); return; }
    const o = this.scene && this.scene.objects.find(x => x.id === id);
    if (!o) { this.resetView(); return; }
    if (o.kind === 'tilemap') this.cam = { zoom: 1, x: o.x + 240, y: o.y - 180 };
    else this.cam = { zoom: Math.max(1, this.cam.zoom), x: o.x, y: o.y };
    this.draw();
  }
  fit() { this.draw(); }

  // Échelle, origine et zone visible : à l'ouverture (zoom 1, centre 0, 0), la scène 480 × 360 est centrée comme avant.
  layout() { return d2.viewLayout(this.el.clientWidth, this.el.clientHeight, this.cam); }
  toStage(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return d2.screenToStage(this.layout(), clientX - r.left, clientY - r.top);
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
    const objs = (this.scene && this.scene.objects) || [], k = this.layout().k;
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = this.ov(objs[i]);
      const rect = this.spriteRect(o);
      const w = o.kind === 'light2d' ? Math.max(rect.w, 18 / k) : rect.w, h = o.kind === 'light2d' ? Math.max(rect.h, 18 / k) : rect.h;
      const cx = rect.cx ?? o.x, cy = rect.cy ?? o.y;
      if (o.kind === 'tilemap' && o.id !== this.selected) continue;      // une carte se choisit dans la Hiérarchie : elle couvre souvent toute la scène
      if (Math.abs(x - cx) <= w / 2 && Math.abs(y - cy) <= h / 2) return o;
    }
    return null;
  }

  draw() {
    const c = this.canvas, g = this.g;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const { w, h, k, ox, oy, clip } = this.layout();
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#2b2c30'; g.fillRect(0, 0, w, h);
    g.save();
    g.translate(ox, oy); g.scale(k, k);
    // Scène 480 × 360 : fond, arrière-plan et grille dans le cadre
    g.save();
    g.beginPath(); g.rect(-240, -180, 480, 360); g.clip();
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
    g.restore();
    // Cartes de tuiles (seules les tuiles visibles dans la fenêtre sont dessinées, même hors du cadre 480 × 360) et lutins
    for (const o0 of (this.scene && this.scene.objects) || []) {
      const o = this.ov(o0);
      if (o.kind === 'tilemap') { g.globalAlpha = o.visible === false ? 0.35 : 1; d2.drawTiles(g, o, this.image(o.tileset), clip); g.globalAlpha = 1; continue; }
      if (o.kind === 'light2d') continue;
      const { img, w: sw, h: sh } = this.spriteRect(o);
      g.save();
      g.translate(o.x, -o.y);
      const { angle, flipX } = d2.spritePose(o.direction, o.rotationStyle);
      if (flipX) g.scale(-1, 1);
      else if (angle) g.rotate(angle);
      g.globalAlpha = o.visible === false ? 0.35 : 1;
      if (img) g.drawImage(img, -sw / 2, -sh / 2, sw, sh);
      else { g.fillStyle = '#855cd6'; g.beginPath(); g.arc(0, 0, 30 * (+o.size || 100) / 100, 0, Math.PI * 2); g.fill(); }
      g.restore();
    }
    this.drawLights(g, k);
    g.restore();
    // Cadre 480 × 360 : reste toujours lisible par-dessus une grande carte de tuiles
    const fx = ox - 240 * k, fy = oy - 180 * k, fw = 480 * k, fh = 360 * k;
    g.save();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; g.strokeRect(fx - 0.5, fy - 0.5, fw + 1, fh + 1);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1; g.setLineDash([6, 4]); g.strokeRect(fx - 0.5, fy - 0.5, fw + 1, fh + 1);
    g.restore();
    // Sélection
    const sel0 = this.selected && ((this.scene && this.scene.objects) || []).find(o => o.id === this.selected);
    const sel = sel0 && this.ov(sel0);
    if (sel) {
      const { w: sw, h: sh, cx = sel.x, cy = sel.y } = this.spriteRect(sel);
      const rx0 = ox + (cx - sw / 2) * k, ry0 = oy - (cy + sh / 2) * k, rx1 = rx0 + sw * k, ry1 = ry0 + sh * k;
      const bx0 = Math.max(-4, rx0), by0 = Math.max(-4, ry0), bx1 = Math.min(w + 4, rx1), by1 = Math.min(h + 4, ry1);
      if (bx1 > bx0 && by1 > by0) { g.strokeStyle = '#ffa733'; g.lineWidth = 2; g.strokeRect(bx0, by0, bx1 - bx0, by1 - by0); }
      if (sel.kind === 'tilemap') {      // grille des tuiles (uniquement la portion visible) et case sous la souris
        const s = (+sel.size || 24) * k, x0 = ox + sel.x * k, y0 = oy - sel.y * k;
        if (s >= 6) {
          const vr = d2.visibleRange(sel, clip);
          const gc0 = Math.max(1, vr.c0), gc1 = Math.min(sel.cols - 1, vr.c1 + 1);
          const gr0 = Math.max(1, vr.r0), gr1 = Math.min(sel.rows - 1, vr.r1 + 1);
          const gx0 = Math.max(0, x0), gx1 = Math.min(w, x0 + sel.cols * s), gy0 = Math.max(0, y0), gy1 = Math.min(h, y0 + sel.rows * s);
          if (gx1 > gx0 && gy1 > gy0) {
            g.strokeStyle = 'rgba(255,167,51,.22)'; g.lineWidth = 1; g.beginPath();
            for (let c = gc0; c <= gc1; c++) { const x = x0 + c * s; g.moveTo(x, gy0); g.lineTo(x, gy1); }
            for (let r = gr0; r <= gr1; r++) { const y = y0 + r * s; g.moveTo(gx0, y); g.lineTo(gx1, y); }
            g.stroke();
          }
        }
        if (this.hover && this.brush) { g.strokeStyle = this.brush.tool === 'erase' ? '#ff6b6b' : '#ffffff'; g.lineWidth = 2; g.strokeRect(x0 + this.hover.c * s, y0 + this.hover.r * s, s, s); }
      }
      if (sel.kind === 'light2d') { g.strokeStyle = 'rgba(255,217,160,.7)'; g.setLineDash([5, 4]); g.beginPath(); g.arc(ox + sel.x * k, oy - sel.y * k, (+sel.radius || 160) * k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
      g.fillStyle = '#ffa733';
      g.font = '600 11px Segoe UI, sans-serif';
      const label = sel.kind === 'tilemap' && this.hover ? `${sel.name}  col ${this.hover.c}  rang ${this.hover.r}` : `${sel.name}  x ${Math.round(sel.x)}  y ${Math.round(sel.y)}`;
      const lx = sel.kind === 'tilemap' ? Math.max(8, Math.min(w - 180, rx0)) : rx0;
      const ly = sel.kind === 'tilemap' ? Math.max(18, Math.min(h - 28, ry0 - 6)) : ry0 - 6;
      g.fillText(label, lx, ly);
    }
    // les lumières se voient et se choisissent toujours, même éteintes
    for (const o of (this.scene && this.scene.objects) || []) {
      if (o.kind !== 'light2d') continue;
      const f = o.follow && this.scene.objects.find(s => s.kind === 'sprite' && s.name === o.follow), lx = f ? f.x : o.x, ly = f ? f.y : o.y;
      const x = ox + lx * k, y = oy - ly * k;
      g.fillStyle = o.color || '#ffd9a0'; g.strokeStyle = '#1e1f22'; g.lineWidth = 2; g.globalAlpha = o.visible === false ? 0.4 : 1;
      g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.stroke(); g.globalAlpha = 1;
    }
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '11px Segoe UI, sans-serif';
    g.textAlign = 'right'; g.fillText('480 × 360', fx + fw, fy - 6); g.textAlign = 'left';
    this.updateBar();
  }

  /** Aperçu des lumières 2D, comme dans le jeu (mêmes calculs que sc2d-ext.js), avec cache des obstacles et du rendu. */
  drawLights(g, k) {
    const L = this.scene && this.scene.stage && this.scene.stage.lighting; if (!L || !L.enabled) return;
    const objs = this.scene.objects.map(o => this.ov(o)), q = Math.min(2, Math.max(1, k)) * 0.75;
    const lw = Math.round(480 * q), lh = Math.round(360 * q);
    const cv = this.lightCv || (this.lightCv = [document.createElement('canvas'), document.createElement('canvas')]);
    for (const c of cv) if (c.width !== lw || c.height !== lh) { c.width = lw; c.height = lh; }
    const maps = [], rects = [], lights = [];
    for (const o of objs) {
      if (o.kind === 'tilemap') maps.push(o);
      else if (o.kind === 'sprite' && o.shadow && o.visible !== false) { const { w, h } = this.spriteRect(o); rects.push([o.x - w / 2, -o.y - h / 2, o.x + w / 2, -o.y + h / 2]); }
      else if (o.kind === 'light2d' && o.visible !== false) {
        const f = o.follow && objs.find(s => s.kind === 'sprite' && s.name === o.follow);
        lights.push({ color: o.color, radius: o.radius, intensity: o.intensity, glow: o.glow, flicker: o.flicker, shadows: o.shadows, x: f ? f.x : o.x, y: -(f ? f.y : o.y) });
      }
    }
    const occKey = maps.map(m => `${m.id}:${m.version || 0}:${m.x}:${m.y}:${m.size}:${m.cols}:${m.rows}:${m.visible !== false}:${m.shadows !== false}:${m.solid}`).join('|') + '|' + JSON.stringify(rects);
    if (!this.segCache || this.segCache.scene !== this.scene || this.segCache.key !== occKey) {
      this.segCache = { scene: this.scene, key: occKey, segs: d2.occluders(maps, rects) };
    }
    const lightKey = `${lw}x${lh}|${occKey}|${L.darkness}|${L.ambient}|${JSON.stringify(lights)}`;
    if (!this.lightCache || this.lightCache.scene !== this.scene || this.lightCache.key !== lightKey) {
      d2.drawLighting(cv[0].getContext('2d'), cv[1].getContext('2d'), L, lights, this.segCache.segs, lw / 480, 0);
      this.lightCache = { scene: this.scene, key: lightKey };
    }
    g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(cv[0], -240, -180, 480, 360); g.globalCompositeOperation = 'screen'; g.drawImage(cv[1], -240, -180, 480, 360); g.restore();
  }
  /** Peint, gomme ou remplit la case (c, r) de la carte. Appelle before() juste avant le premier changement réel. */
  paintCell(m, c, r, erase, before) {
    if (c < 0 || r < 0 || c >= m.cols || r >= m.rows) return false;
    const b = this.brush, raw = erase || b.tool === 'erase' ? -1 : b.tile, n = Math.round(+raw), w = Number.isFinite(n) && n >= 0 ? n : -1;
    if (d2.cellOf(m, c, r) === w) return false;
    if (before) before();
    if (b.tool !== 'fill' || erase) return d2.setCell(m, c, r, w);
    return d2.floodFill(m, c, r, w);
  }
  /** Trace une ligne continue entre deux cases (évite les trous quand la souris bouge vite). */
  paintLine(m, a, b, erase, before) {
    let x0 = a.c, y0 = a.r, x1 = b.c, y1 = b.r, changed = false;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      if (this.paintCell(m, x0, y0, erase, before)) changed = true;
      if (x0 === x1 && y0 === y1) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
    return changed;
  }
  bind() {
    const c = this.canvas;
    let drag = null, stroke = null, pan = null;
    const tilemap = () => { const o = this.selected && this.scene && this.scene.objects.find(x => x.id === this.selected); return o && o.kind === 'tilemap' && this.brush ? o : null; };
    const isTyping = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.closest && t.closest('#monaco')));
    const beforeStroke = () => { if (stroke && !stroke.changed) { this.opts.onBeforeChange(); stroke.changed = true; } };

    window.addEventListener('keydown', e => {
      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey && this.el.offsetParent && !isTyping(e.target) && !document.querySelector('#modalBack.show, .xp-back, .ss-wrap')) {
        if (!this.spaceDown) { this.spaceDown = true; if (!pan) c.style.cursor = 'grab'; }
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', e => {
      if (e.code === 'Space' && this.spaceDown) { this.spaceDown = false; if (!pan) c.style.cursor = 'default'; }
    });
    window.addEventListener('blur', () => { this.spaceDown = false; pan = null; });

    c.addEventListener('wheel', e => {
      e.preventDefault();
      const r = c.getBoundingClientRect(), factor = Math.max(0.5, Math.min(2, Math.pow(1.0015, -e.deltaY)));
      this.cam = d2.zoomView(this.cam, this.el.clientWidth, this.el.clientHeight, e.clientX - r.left, e.clientY - r.top, factor);
      this.draw();
    }, { passive: false });
    c.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
    c.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    c.addEventListener('contextmenu', e => { if (tilemap()) e.preventDefault(); });
    c.addEventListener('pointerdown', e => {
      if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
        e.preventDefault(); c.focus(); this.hover = null;
        pan = { x: e.clientX, y: e.clientY, cam: { ...this.cam } };
        c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing';
        this.draw();
        return;
      }
      const m = tilemap();
      if (m && (e.button === 0 || e.button === 2)) {
        const p = this.toStage(e.clientX, e.clientY), cell = d2.cellAt(m, p.x, p.y);
        if (cell.c >= 0 && cell.r >= 0 && cell.c < m.cols && cell.r < m.rows) {
          c.focus(); stroke = { m, erase: e.button === 2, changed: false, last: cell }; c.setPointerCapture(e.pointerId);
          if (this.paintCell(m, cell.c, cell.r, stroke.erase, beforeStroke)) this.draw();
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
      if (pan) {
        this.cam = d2.panView(pan.cam, this.el.clientWidth, this.el.clientHeight, e.clientX - pan.x, e.clientY - pan.y);
        this.draw(); return;
      }
      if (this.spaceDown) { c.style.cursor = 'grab'; return; }
      const m = tilemap();
      if (m) {
        const p = this.toStage(e.clientX, e.clientY), h = d2.cellAt(m, p.x, p.y), inside = h.c >= 0 && h.r >= 0 && h.c < m.cols && h.r < m.rows;
        const was = this.hover; this.hover = inside ? h : null;
        let needDraw = !was !== !this.hover || (was && this.hover && (was.c !== h.c || was.r !== h.r));
        if (stroke) {
          if (stroke.m.id === m.id && this.brush.tool !== 'fill') {
            if (this.paintLine(m, stroke.last, h, stroke.erase, beforeStroke)) needDraw = true;
            stroke.last = h;
          }
          if (needDraw) this.draw();
          return;
        }
        if (needDraw) this.draw();
        c.style.cursor = inside ? 'crosshair' : 'default'; if (inside) return;
      } else if (this.hover) { this.hover = null; this.draw(); }
      if (!drag) { const p = this.toStage(e.clientX, e.clientY); c.style.cursor = this.hit(p.x, p.y) ? 'move' : 'default'; return; }
      const p = this.toStage(e.clientX, e.clientY);
      if (!drag.moved) { this.opts.onBeforeChange(); drag.moved = true; }
      let x = p.x - drag.dx, y = p.y - drag.dy;
      if (e.ctrlKey) { x = Math.round(x / 10) * 10; y = Math.round(y / 10) * 10; }
      drag.o.x = Math.round(x); drag.o.y = Math.round(y);
      this.draw();
      this.opts.onLiveTransform && this.opts.onLiveTransform(drag.o);
    });
    const endPointer = () => {
      if (pan) { pan = null; c.style.cursor = this.spaceDown ? 'grab' : 'default'; }
      if (stroke) { if (stroke.changed) this.opts.onChange(stroke.m); stroke = null; }
      if (drag && drag.moved) this.opts.onChange(drag.o);
      drag = null;
    };
    c.addEventListener('pointerup', endPointer);
    c.addEventListener('pointercancel', endPointer);
    c.addEventListener('pointerleave', () => { if (this.hover && !stroke) { this.hover = null; this.draw(); } });
    c.addEventListener('keydown', e => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '0' || e.key === 'Home') { e.preventDefault(); this.resetView(); return; }
        if (e.key === '+' || e.key === '=') { e.preventDefault(); const w = this.el.clientWidth, h = this.el.clientHeight; this.cam = d2.zoomView(this.cam, w, h, w / 2, h / 2, 1.25); this.draw(); return; }
        if (e.key === '-') { e.preventDefault(); const w = this.el.clientWidth, h = this.el.clientHeight; this.cam = d2.zoomView(this.cam, w, h, w / 2, h / 2, 1 / 1.25); this.draw(); return; }
      }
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

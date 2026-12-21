// Extension « MaxyCode 2D » : cartes de tuiles et lumières 2D des projets 2D de MaxyEngine.
// Une carte de tuiles est un vrai lutin du jeu (même nom) : « touching [Tuiles]? », les calques et les scripts marchent comme pour un lutin.
// Les lumières sont une couche posée sur l'image du jeu : elles ne changent ni les collisions ni « touching color ».
(function (Scratch) {
  'use strict';
  const vm = Scratch.vm;
  const runtime = vm.runtime;
  const Cast = Scratch.Cast;
  const BASE = new URL('/studio/', location.href).href;
  const project = () => window.__scProject || { type: '2d', scene: { objects: [] }, base: '' };
  const resolveUrl = rel => /^(https?|app|data|blob):/.test(rel) ? rel : project().base + String(rel).split('/').map(encodeURIComponent).join('/');
  // Même règle que les autres extensions : à chaque lancement le moteur garde la première copie
  if (window.__sc2dInstance && window.__sc2dInstance.runtime === runtime) { Scratch.extensions.register(window.__sc2dInstance.ext); return; }

  let d2 = null;
  const ready = Scratch.external.importModule(BASE + 'sc2d.js').then(m => (d2 = m), e => { print('Tuiles et lumières 2D : chargement impossible (' + (e && e.message || e) + ').', 'error'); throw e; });
  const S = (v = '') => ({ type: Scratch.ArgumentType.STRING, defaultValue: v });
  const N = (v = 0) => ({ type: Scratch.ArgumentType.NUMBER, defaultValue: v });
  const C = (v = '#ffd9a0') => ({ type: Scratch.ArgumentType.COLOR, defaultValue: v });
  const cmd = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.COMMAND, text, arguments: args });
  const rep = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.REPORTER, text, arguments: args });
  const bool = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.BOOLEAN, text, arguments: args });
  const num = v => Cast.toNumber(v), str = v => Cast.toString(v);
  const print = (text, level = 'warn') => runtime.emit('SC_PRINT', { text: String(text), level });

  // ---------------------------------------------------------------- État du jeu en cours
  const G = { proj: null, maps: new Map(), images: new Map(), lights: new Map(), lighting: null, said: new Set(), loads: 0 };
  window.__sc2d = G;
  const once = (k, t) => { if (!G.said.has(k)) { G.said.add(k); print(t); } };
  function image(rel) {
    if (!G.images.has(rel)) { const im = new Image(); im.onload = () => { for (const m of G.maps.values()) if (m.tileset === rel) m.dirty = true; }; im.onerror = () => once('img' + rel, `Image de tuiles introuvable : ${rel}`); im.src = resolveUrl(rel); G.images.set(rel, im); }
    const im = G.images.get(rel); return im.complete && im.naturalWidth ? im : null;
  }
  /** Le jeu a (re)démarré avec une nouvelle scène : on repart de ce qu'elle contient. */
  function sync() {
    const p = project(); if (G.proj === p) return; G.proj = p;
    G.maps.clear(); G.lights.clear(); G.said.clear();
    const sc = p.scene || {};
    for (const o of sc.objects || []) {
      if (o.kind === 'tilemap') G.maps.set(o.name, { ...JSON.parse(JSON.stringify(o)), sx: 0, sy: 0, version: 1, uid: ++G.loads, dirty: true, canvas: null });
      else if (o.kind === 'light2d') G.lights.set(o.name, { ...JSON.parse(JSON.stringify(o)) });
    }
    G.lighting = Object.assign(d2 ? d2.defaultLighting() : { enabled: false, ambient: '#141a2e', darkness: 0.8 }, (sc.stage && sc.stage.lighting) || {});
  }
  const map = name => { sync(); const m = G.maps.get(str(name)); if (!m) once('map' + name, `Aucune carte de tuiles ne s'appelle « ${str(name)} ».`); return m; };
  const light = name => { sync(); const l = G.lights.get(str(name)); if (!l) once('light' + name, `Aucune lumière 2D ne s'appelle « ${str(name)} ».`); return l; };

  // ---------------------------------------------------------------- Tuiles : l'image visible du lutin de la carte
  const RES = 2;      // deux pixels par unité de la scène : net même en plein écran
  function paint(m) {
    const t = runtime.getSpriteTargetByName(m.name); if (!t || !d2) return;
    const img = image(m.tileset); if (!img) return;
    const cv = m.canvas || (m.canvas = document.createElement('canvas')); cv.width = 480 * RES; cv.height = 360 * RES;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.setTransform(RES, 0, 0, RES, 240 * RES, 180 * RES); g.clearRect(-240, -180, 480, 360);
    if (m.visible !== false) d2.drawTiles(g, m, img);
    const cos = t.getCostumes()[t.currentCostume]; if (!cos || !runtime.renderer) return;
    runtime.renderer.updateBitmapSkin(cos.skinId, cv, RES);
    if (t.x !== 0 || t.y !== 0) t.setXY(0, 0, true);      // la carte bouge par son défilement, pas par x et y
    if (t.size !== 100) t.setSize(100);
    if (t.direction !== 90) t.setDirection(90);
    runtime.requestRedraw(); m.dirty = false;
  }
  function refresh() { if (!d2) return; sync(); for (const m of G.maps.values()) if (m.dirty) paint(m); }
  runtime.on('BEFORE_EXECUTE', refresh);      // une seule mise à jour par image, même si un script change cent tuiles
  const now = m => { if (m.dirty) paint(m); };      // une collision demandée juste après un changement voit la nouvelle carte

  // ---------------------------------------------------------------- Lumières : deux calques au-dessus de l'image du jeu
  let cvL = null, cvG = null, raf = 0, segCache = { key: '', segs: [] };
  function layers() {
    const stage = runtime.renderer && runtime.renderer.canvas; if (!stage || !stage.parentElement) return false;
    if (!cvL || !cvL.isConnected) {
      const box = stage.parentElement; if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
      cvL = document.createElement('canvas'); cvG = document.createElement('canvas');
      for (const [c, mode] of [[cvL, 'multiply'], [cvG, 'screen']]) { c.className = 'sc2d-light'; Object.assign(c.style, { position: 'absolute', pointerEvents: 'none', mixBlendMode: mode, zIndex: 3 }); box.appendChild(c); }
    }
    const k = Math.max(1, Math.min(2, stage.clientWidth / 480)) * 0.75;      // un peu moins fin que l'écran : les bords d'ombre sont doux et c'est léger
    // Taille exacte, sans arrondi au pixel (sinon un trait clair reste au bord), et sans l'échelle d'une éventuelle transformation CSS
    const cs = getComputedStyle(stage), W = parseFloat(cs.width) || stage.clientWidth, H = parseFloat(cs.height) || stage.clientHeight;
    const r = stage.getBoundingClientRect(), b = cvL.offsetParent && cvL.offsetParent.getBoundingClientRect(), e = r.width / W || 1;
    const X = b ? (r.left - b.left) / e : stage.offsetLeft, Y = b ? (r.top - b.top) / e : stage.offsetTop;
    for (const c of [cvL, cvG]) {
      Object.assign(c.style, { left: X + 'px', top: Y + 'px', width: W + 'px', height: H + 'px' });
      const w = Math.round(480 * k), h = Math.round(360 * k); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }
    return k;
  }
  function hide() { for (const c of [cvL, cvG]) if (c) c.style.display = 'none'; }
  function frame(time) {
    raf = requestAnimationFrame(frame);
    if (!d2) return; sync();
    const L = G.lighting, on = L && L.enabled;
    if (!on) return hide();
    const k = layers(); if (!k) return;
    for (const c of [cvL, cvG]) c.style.display = '';
    const list = [];
    for (const l of G.lights.values()) {
      if (l.visible === false) continue;
      let x = +l.x || 0, y = +l.y || 0;
      if (l.follow) { const t = runtime.getSpriteTargetByName(l.follow); if (t) { x = t.x + (+l.dx || 0); y = t.y + (+l.dy || 0); } }
      list.push({ ...l, x, y: -y });
    }
    // ombres : bords des tuiles pleines et lutins « Fait de l'ombre »
    const rects = [];
    for (const o of (G.proj.scene && G.proj.scene.objects) || []) {
      if (!o.shadow || o.kind !== 'sprite') continue;
      const t = runtime.getSpriteTargetByName(o.name); if (!t || !t.visible) continue;
      const b = t.getBounds(); if (b) rects.push([b.left, -b.top, b.right, -b.bottom]);
    }
    const maps = [...G.maps.values()], key = maps.map(m => `${m.uid}:${m.version}:${m.sx}:${m.sy}:${m.visible}`).join('|') + JSON.stringify(rects);
    if (segCache.key !== key) segCache = { key, segs: d2.occluders(maps, rects) };
    d2.drawLighting(cvL.getContext('2d'), cvG.getContext('2d'), L, list, segCache.segs, cvL.width / 480, time / 1000);
  }
  raf = requestAnimationFrame(frame);

  // ---------------------------------------------------------------- Blocs
  const T = (m, c, r) => (m ? d2.cellOf(m, Math.floor(num(c)), Math.floor(num(r))) : -1);
  class MaxyCode2D {
    getInfo() {
      return {
        id: 'sc2d', name: '2D', color1: '#3fa36b', color2: '#35895a', color3: '#2b704a',
        blocks: [
          cmd('setTile', 'set tile at column [C] row [R] of [MAP] to [N]', { C: N(0), R: N(0), MAP: S('Tuiles'), N: N(0) }),
          rep('tileAt', 'tile at column [C] row [R] of [MAP]', { C: N(0), R: N(0), MAP: S('Tuiles') }),
          rep('tileAtXY', 'tile at x: [X] y: [Y] of [MAP]', { X: N(0), Y: N(0), MAP: S('Tuiles') }),
          bool('solidAtXY', 'solid tile at x: [X] y: [Y] of [MAP]?', { X: N(0), Y: N(0), MAP: S('Tuiles') }),
          bool('touchingSolid', 'touching solid tiles of [MAP]?', { MAP: S('Tuiles') }),
          rep('columnAt', 'column at x: [X] of [MAP]', { X: N(0), MAP: S('Tuiles') }),
          rep('rowAt', 'row at y: [Y] of [MAP]', { Y: N(0), MAP: S('Tuiles') }),
          cmd('fillTiles', 'fill tiles of [MAP] from column [C1] row [R1] to column [C2] row [R2] with [N]', { MAP: S('Tuiles'), C1: N(0), R1: N(0), C2: N(3), R2: N(0), N: N(2) }),
          cmd('scrollTo', 'scroll tile map [MAP] to x: [X] y: [Y]', { MAP: S('Tuiles'), X: N(0), Y: N(0) }),
          rep('scrollOf', 'scroll [AXIS] of tile map [MAP]', { AXIS: { type: Scratch.ArgumentType.STRING, menu: 'axis', defaultValue: 'x' }, MAP: S('Tuiles') }),
          '---',
          cmd('lightsOn', 'turn 2D lights [ONOFF]', { ONOFF: { type: Scratch.ArgumentType.STRING, menu: 'onoff', defaultValue: 'on' } }),
          cmd('setDarkness', 'set darkness to [D] %', { D: N(80) }),
          cmd('setAmbient', 'set ambient light color to [COL]', { COL: C('#141a2e') }),
          cmd('createLight', 'create light named [NAME] at x: [X] y: [Y] radius [R] color [COL]', { NAME: S('Torche'), X: N(0), Y: N(0), R: N(160), COL: C() }),
          cmd('deleteLight', 'delete light [NAME]', { NAME: S('Torche') }),
          cmd('moveLight', 'move light [NAME] to x: [X] y: [Y]', { NAME: S('Lumière'), X: N(0), Y: N(0) }),
          cmd('followLight', 'light [NAME] follows [SPRITE]', { NAME: S('Lumière'), SPRITE: S('Joueur') }),
          cmd('setLight', 'set light [NAME] [PROP] to [V]', { NAME: S('Lumière'), PROP: { type: Scratch.ArgumentType.STRING, menu: 'props', defaultValue: 'radius' }, V: N(160) }),
          cmd('colorLight', 'set light [NAME] color to [COL]', { NAME: S('Lumière'), COL: C() }),
          cmd('switchLight', 'turn light [NAME] [ONOFF]', { NAME: S('Lumière'), ONOFF: { type: Scratch.ArgumentType.STRING, menu: 'onoff', defaultValue: 'on' } })
        ],
        menus: {
          axis: { acceptReporters: false, items: ['x', 'y'] },
          onoff: { acceptReporters: true, items: ['on', 'off'] },
          props: { acceptReporters: false, items: ['radius', 'intensity', 'glow', 'flicker'] }
        }
      };
    }
    setTile({ C: c, R: r, MAP, N: v }) { const m = map(MAP); if (m && d2.setCell(m, Math.floor(num(c)), Math.floor(num(r)), num(v))) m.dirty = true; }
    tileAt({ C: c, R: r, MAP }) { return T(map(MAP), c, r); }
    tileAtXY({ X, Y, MAP }) { const m = map(MAP); if (!m) return -1; const p = d2.cellAt(m, num(X), num(Y)); return d2.cellOf(m, p.c, p.r); }
    solidAtXY({ X, Y, MAP }) { const m = map(MAP); if (!m) return false; const p = d2.cellAt(m, num(X), num(Y)); return d2.isSolid(m, d2.cellOf(m, p.c, p.r)); }
    touchingSolid({ MAP }, util) {
      const m = map(MAP), t = util && util.target; if (!m || !t || t.isStage) return false; now(m);
      const b = t.getBounds(); if (!b) return false;
      const a = d2.cellAt(m, b.left + 0.01, b.top - 0.01), z = d2.cellAt(m, b.right - 0.01, b.bottom + 0.01);
      for (let r = a.r; r <= z.r; r++) for (let c = a.c; c <= z.c; c++) if (d2.isSolid(m, d2.cellOf(m, c, r))) return true;
      return false;
    }
    columnAt({ X, MAP }) { const m = map(MAP); return m ? d2.cellAt(m, num(X), m.y).c : -1; }
    rowAt({ Y, MAP }) { const m = map(MAP); return m ? d2.cellAt(m, m.x, num(Y)).r : -1; }
    fillTiles({ MAP, C1, R1, C2, R2, N: v }) {
      const m = map(MAP); if (!m) return;
      const c0 = Math.floor(Math.min(num(C1), num(C2))), c1 = Math.floor(Math.max(num(C1), num(C2))), r0 = Math.floor(Math.min(num(R1), num(R2))), r1 = Math.floor(Math.max(num(R1), num(R2)));
      for (let r = Math.max(0, r0); r <= Math.min(m.rows - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(m.cols - 1, c1); c++) if (d2.setCell(m, c, r, num(v))) m.dirty = true;
    }
    scrollTo({ MAP, X, Y }) { const m = map(MAP); if (!m) return; const x = num(X), y = num(Y); if (x !== m.sx || y !== m.sy) { m.sx = x; m.sy = y; m.version++; m.dirty = true; } }
    scrollOf({ AXIS, MAP }) { const m = map(MAP); return m ? (str(AXIS) === 'y' ? m.sy : m.sx) : 0; }
    lightsOn({ ONOFF }) { sync(); G.lighting.enabled = str(ONOFF) !== 'off'; }
    setDarkness({ D }) { sync(); G.lighting.darkness = Math.max(0, Math.min(100, num(D))) / 100; }
    setAmbient({ COL }) { sync(); G.lighting.ambient = str(COL); }
    createLight({ NAME, X, Y, R, COL }) {
      sync(); const name = str(NAME), base = d2 ? d2.defaultLight2d('', name) : {};
      G.lights.set(name, { ...base, ...(G.lights.get(name) || {}), name, x: num(X), y: num(Y), radius: Math.max(1, num(R)), color: str(COL), visible: true });
      if (!G.lighting.enabled) once('off', 'Les lumières 2D sont éteintes : ajoute « turn 2D lights [on] » ou coche Lumières 2D dans l\'Inspecteur de la scène.');
    }
    deleteLight({ NAME }) { sync(); G.lights.delete(str(NAME)); }
    moveLight({ NAME, X, Y }) { const l = light(NAME); if (l) { l.x = num(X); l.y = num(Y); l.follow = ''; } }
    followLight({ NAME, SPRITE }) { const l = light(NAME); if (l) { l.follow = str(SPRITE); l.dx = 0; l.dy = 0; } }
    setLight({ NAME, PROP, V }) { const l = light(NAME); const p = str(PROP); if (l && ['radius', 'intensity', 'glow', 'flicker'].includes(p)) l[p] = Math.max(0, num(V)); }
    colorLight({ NAME, COL }) { const l = light(NAME); if (l) l.color = str(COL); }
    switchLight({ NAME, ONOFF }) { const l = light(NAME); if (l) l.visible = str(ONOFF) !== 'off'; }
  }
  // Un script peut démarrer avant la fin du chargement de sc2d.js (jeu exporté) : le bloc attend alors le module
  for (const k of Object.getOwnPropertyNames(MaxyCode2D.prototype)) {
    const f = MaxyCode2D.prototype[k]; if (k === 'constructor' || k === 'getInfo' || typeof f !== 'function') continue;
    MaxyCode2D.prototype[k] = function (a, u) { return d2 ? f.call(this, a, u) : ready.then(() => f.call(this, a, u)); };
  }
  // Les mêmes fonctions pour JavaScript, Python et Rattle (Maxy.tiles, Maxy.lights)
  G.api = {
    ready, sync: () => { sync(); },
    tile: (m, c, r) => new MaxyCode2D().tileAt({ C: c, R: r, MAP: m }),
    setTile: (m, c, r, v) => new MaxyCode2D().setTile({ C: c, R: r, MAP: m, N: v }),
    tileAt: (m, x, y) => new MaxyCode2D().tileAtXY({ X: x, Y: y, MAP: m }),
    solidAt: (m, x, y) => new MaxyCode2D().solidAtXY({ X: x, Y: y, MAP: m }),
    touchingSolid: (target, m) => new MaxyCode2D().touchingSolid({ MAP: m }, { target }),
    fill: (m, c1, r1, c2, r2, v) => new MaxyCode2D().fillTiles({ MAP: m, C1: c1, R1: r1, C2: c2, R2: r2, N: v }),
    scroll: (m, x, y) => new MaxyCode2D().scrollTo({ MAP: m, X: x, Y: y }),
    light: name => light(name), lights: () => { sync(); return G.lighting; },
    createLight: (name, x, y, r, col) => new MaxyCode2D().createLight({ NAME: name, X: x, Y: y, R: r, COL: col || '#ffd9a0' }),
    deleteLight: name => { sync(); G.lights.delete(str(name)); }
  };
  const ext = new MaxyCode2D();
  window.__sc2dInstance = { runtime, ext };
  Scratch.extensions.register(ext);
})(Scratch);

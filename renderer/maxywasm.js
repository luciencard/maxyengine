// Scripts compilés en WebAssembly : relie un fichier .wasm à un objet du jeu, selon compilers/include/maxy_abi.h (version 1).
// Aucun accès direct aux objets : le script ne voit que des numéros, des nombres et des textes UTF-8.
// Ce fichier ne dépend pas de la page : tools/test-wasm.mjs l'essaie dans Node.

const ABI = 1, D2R = Math.PI / 180;
const enc = new TextEncoder(), dec = new TextDecoder();
const AXES = ['x', 'y', 'z'];

/** Phrases simples pour les arrêts décidés par WebAssembly. */
const TRAPS = [
  [/memory access out of bounds|out of bounds memory/i, 'accès à la mémoire hors limites : un tableau est lu ou écrit trop loin, un pointeur est vide, ou une fonction s\'appelle elle-même sans fin'],
  [/divide by zero/i, 'division entière par zéro'],
  [/divide result unrepresentable|float unrepresentable|integer overflow/i, 'nombre trop grand pour un entier'],
  [/null function|signature mismatch|table index/i, 'appel d\'une fonction qui n\'existe pas (pointeur vide ou objet déjà supprimé)'],
  [/call stack size/i, 'trop d\'appels imbriqués : une fonction s\'appelle elle-même sans s\'arrêter'],
  [/unreachable/i, 'le script s\'est arrêté lui-même (abort, mémoire pleine ou valeur interdite)']
];

/** Adresse dans le .wasm → { file, line } ; la table vient de la compilation (wasm-guard.js, lineMap). */
export function lineAt(map, addr) {
  if (!map || !map.at.length) return null;
  let a = 0, b = map.at.length - 1, k = -1;
  while (a <= b) { const m = (a + b) >> 1; if (map.at[m] <= addr) { k = m; a = m + 1; } else b = m - 1; }
  while (k >= 0 && map.file[k] === -1) k--;      // code de maxy.hpp recopié dans la fonction : la ligne du script est juste avant
  return k >= 0 && map.file[k] >= 0 ? { file: map.files[map.file[k]], line: map.line[k] } : null;
}
/** Première ligne du script trouvée dans la pile d'appels (les fonctions du moteur et de la bibliothèque sont passées). */
export function whereWasm(stack, map) {
  for (const m of String(stack || '').matchAll(/wasm-function\[\d+\]:0x([0-9a-f]+)/g)) { const l = lineAt(map, parseInt(m[1], 16)); if (l) return l; }
  return null;
}

const stop = message => Object.assign(new Error(message), { wasm: true });
/** Accès au jeu commun aux langages compilés (C++, C#) : les objets sont des numéros, 0 = aucun. Les numéros des propriétés et des actions sont ceux de maxy_abi.h. */
export function gameBridge({ maxy, say }) {
  const objects = [null], ids = new Map();
  const keyOf = w => w && (w.o || w.t || w);
  const idOf = w => { if (!w) return 0; const k = keyOf(w); let i = ids.get(k); if (!i) { i = objects.push(w) - 1; ids.set(k, i); } return i; };
  const object = i => { const w = objects[i]; if (!w) throw stop('objet vide : vérifie le nom donné à find(), ou teste l\'objet avec if'); return w; };
  const alive = w => (w.o ? !!w.o.parent : w.t ? w.t.runtime == null || w.t.runtime.targets.includes(w.t) : true);
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  const get = (i, p) => {
    if (p === 16) return objects[i] && alive(objects[i]) ? 1 : 0;
    if (p === 17) { const w = object(i); if (!('walking' in w)) throw stop(`walking() n'existe pas pour « ${w.name} » (objets 3D seulement)`); return +!!w.walking; }
    const w = object(i);
    if (p < 3) return num(w[AXES[p]]);
    if (w.o) {
      if (p < 6) return w.o.rotation[AXES[p - 3]] / D2R;
      if (p < 9) return w.o.scale[AXES[p - 6]];
      if (p < 12) { const v = w.velocity; return v ? v[AXES[p - 9]] : 0; }
    }
    return p === 12 ? +!!w.visible : p === 13 ? +!!w.onGround : p === 14 ? num(w.direction) : p === 15 ? num(w.size) : 0;
  };
  const set = (i, p, v) => {
    const w = object(i); if (!Number.isFinite(v)) throw stop('un nombre impossible (NaN ou infini) est donné à « ' + w.name + ' »');
    if (p < 3) { if (p < 2 || w.o) w[AXES[p]] = v; return; }
    if (w.o) {
      if (p < 6) { w.o.rotation[AXES[p - 3]] = v * D2R; return; }
      if (p < 9) { w.o.scale[AXES[p - 6]] = v; return; }
      if (p < 12) { const s = w.velocity; if (s) s[AXES[p - 9]] = v; return; }
    }
    if (p === 12) w.visible = v !== 0; else if (p === 14 && w.t) w.direction = v; else if (p === 15 && w.t) w.size = v;
  };
  const method = (w, name, ...a) => { if (typeof w[name] !== 'function') throw stop(`${name}() n'existe pas pour « ${w.name} »`); return w[name](...a); };
  const call = (i, a, x, y, z) => {
    const w = object(i);
    if (a === 0) w.t ? w.goTo(w.x + x, w.y + y) : method(w, 'move', x, y, z);
    else if (a === 1) w.t ? w.move(x) : method(w, 'moveForward', x);
    else if (a === 2) w.t ? w.turn(z) : method(w, 'rotate', x, y, z);
    else if (a === 3) w.t ? w.pointTowards(x, y) : method(w, 'lookAt', x, y, z);
    else if (a === 4) method(w, 'physics', x !== 0);
    else if (a === 5) method(w, 'jump', x);
    else if (a === 6) method(w, 'destroy');
    else if (a === 7) w.o ? (w.x = x, w.y = y) : method(w, 'goTo', x, y);
    else if (a === 8) w.o ? w.rotate(0, x, 0) : method(w, 'turn', x);
    else if (a === 9) { const v = speed.get(w) ?? 3; speed.delete(w); method(w, 'walkTo', x, y, z, v); }
    else if (a === 10) method(w, 'stopWalking');
    else if (a === 11) method(w, 'detach');
    else if (a === 12) speed.set(w, x > 0 ? x : 3);
  };
  const speed = new WeakMap(), JOINTS = ['fixe', 'rotule', 'corde', 'ressort', 'charnière x', 'charnière y', 'charnière z'];
  const withText = (i, a, t, v) => {
    const w = object(i);
    if (a === 0) return +!!method(w, 'touching', t);
    if (a === 1) return method(w, 'distanceTo', t);
    if (a === 2) { if (typeof w.say === 'function') w.say(t, v || undefined); else say(t, 'log'); } else if (a === 3) method(w, 'setColor', t);
    else if (a === 4) method(w, 'playAnimation', t, v !== 0); else if (a === 5) method(w, 'playClip', t, v !== 0);
    else if (a === 6) { const o = maxy.find(t); if (o) w.t ? w.pointTowards(o.x, o.y) : method(w, 'lookAt', t); }
    else if (a === 7) method(w, 'walkTo', t, v > 0 ? v : 3);
    else if (a === 8) return +!!method(w, 'canSee', t, v > 0 ? v : undefined);
    else if (a === 9) return +!!method(w, 'attach', t, JOINTS[v | 0] || 'fixe');
    else if (a === 10) return num(method(w, 'pathLength', t));
    else if (a === 11) return +!!method(w, 'touchingSolidTiles', t);
    return 0;
  };
  const world = k => (k === 0 ? maxy.time : k === 1 ? maxy.axis('horizontal') : k === 2 ? maxy.axis('vertical') : k === 3 ? maxy.mouse.x : k === 4 ? maxy.mouse.y : k === 5 ? +!!maxy.mouse.down : k === 6 ? +!!maxy.is3D : 0);
  const height = (water, x, z) => { const h = water ? maxy.nature.waterHeight(x, z) : maxy.terrainHeight(x, z); return h == null || !Number.isFinite(h) ? null : h; };
  const finite = (...v) => { if (!v.every(Number.isFinite)) throw stop('un nombre impossible (NaN ou infini) est donné à une carte de tuiles ou à une lumière 2D'); };
  /** Cartes de tuiles 2D : le numéro de l'action est celui de maxy_abi.h. */
  const tile = (a, name, x, y, z, u, v) => {
    finite(x, y, z, u, v); const T = maxy.tiles;
    if (a === 0) return num(T.get(name, x, y)); if (a === 2) return num(T.at(name, x, y)); if (a === 3) return +!!T.solidAt(name, x, y);
    if (a === 1) T.set(name, x, y, z); else if (a === 4) T.fill(name, x, y, z, u, v); else if (a === 5) T.scroll(name, x, y);
    return 0;
  };
  const LIGHT = ['radius', 'intensity', 'glow', 'flicker'];
  /** Lumières 2D. Une lumière absente est signalée une fois dans la console et l'appel ne fait rien. */
  const light = (a, name, t, x, y, r) => {
    finite(x, y, r); const L = maxy.lights;
    if (a === 0) { L.create(name, x, y, r, t); return 0; } if (a === 1) { L.remove(name); return 0; }
    if (a === 7) { if (t === 'enabled') L.enabled = x !== 0; else if (t === 'darkness') L.darkness = x; return 0; }
    if (a === 8) return t === 'enabled' ? +!!L.enabled : t === 'darkness' ? num(L.darkness) : 0;
    if (a === 9) { L.ambient = t; return 0; }
    const l = L.get(name); if (!l) return 0;
    if (a === 2) { l.x = x; l.y = y; l.follow = ''; } else if (a === 3) { l.follow = t; l.dx = x; l.dy = y; } else if (a === 4) l.color = t;
    else if (a === 5) { if (t === 'visible') l.visible = x !== 0; else if (LIGHT.includes(t)) l[t] = Math.max(0, x); }
    else if (a === 6) {
      if (t === 'visible') return +(l.visible !== false);
      const o = (t === 'x' || t === 'y') && l.follow ? maxy.find(l.follow) : null; return o ? num(o[t]) + num(l['d' + t]) : num(l[t]);
    }
    return 0;
  };
  // Commandes communes aux deux langages compilés (numéros de maxy_abi.h).
  function command(op, o, a = '', b = '', x = 0, y = 0, z = 0, h = 0, c = '', d = '') {
    switch (op) {
      case 0: return +!!o?.drive?.(x, y, z, !!h);
      case 1: return num(o?.vehicleSpeed);
      case 2: return +!!o?.ragdoll?.(x, y, z);
      case 3: o?.standUp?.(x); break;
      case 4: return +!!o?.fadeAnimation?.(a, x);
      case 5: return +!!o?.blendAnimation?.(a, b, x, y);
      case 6: return +!!o?.animationState?.(x, !!y, a, b, c, d, z);
      case 7: return +maxy.saveSlot(a, b, x);
      case 8: return maxy.loadSlot(a, x);
      case 9: return maxy.slotVersion(a);
      case 10: return +maxy.deleteSlot(a);
      case 11: maxy.playCine(a); break;
      case 12: maxy.stopCine(); break;
      case 13: return +maxy.cinePlaying();
      case 14: maxy.startDialogue(a); break;
      case 15: maxy.nextDialogue(); break;
      case 16: maxy.chooseDialogue(x); break;
      case 17: maxy.stopDialogue(); break;
      case 18: return +maxy.dialogueActive();
      case 19: return String(maxy.quest(a));
      case 20: maxy.setQuest(a, b); break;
    }
    return 0;
  }
  return { idOf, object, get, set, call, withText, world, height, num, tile, light, command };
}

/**
 * module : WebAssembly.Module (sa section « maxy.lines » donne les lignes) ; me : objet du script (Sprite2D, Object3D ou StageHandle) ; maxy : API Maxy ;
 * say(texte, niveau) : console ; stuck() : vrai si le script bloque la page.
 * Renvoie un script avec les mêmes méthodes que JavaScript (start, update, onCollision…).
 */
export function wasmScript({ module, rel, me, maxy, say, stuck }) {
  let lines = null; const info = WebAssembly.Module.customSections(module, 'maxy.lines')[0]; if (info) try { lines = JSON.parse(dec.decode(info)); } catch { /* sans lignes */ }
  let ex = null, pending = ''; const { idOf, object, get, set, call, withText, world, height, num, tile, light, command } = gameBridge({ maxy, say });
  const mem = () => new Uint8Array(ex.memory.buffer), view = () => new DataView(ex.memory.buffer);
  const text = (p, n) => dec.decode(mem().subarray(p >>> 0, (p >>> 0) + n));
  /** Copie un texte dans la mémoire du script et renvoie sa longueur totale (le script redemande s'il manque de la place). */
  const give = (t, p, cap) => { const b = enc.encode(t); mem().set(b.subarray(0, cap), p >>> 0); return b.length; };
  const env = {
    log: (l, p, n) => say(text(p, n), l === 2 ? 'error' : l === 1 ? 'warn' : 'log'),
    panic: (p, n) => { throw stop(text(p, n)); },
    tick: () => { if (stuck()) throw stop('boucle sans fin : le script a bloqué le jeu pendant 5 secondes. Vérifie la condition de sortie'); },
    object_find: (p, n) => idOf(maxy.find(text(p, n))),
    command: (op, i, a, an, b, bn, x, y, z, h, c, cn, d, dn) => num(command(op, i ? object(i) : null, text(a, an), text(b, bn), x, y, z, h, text(c, cn), text(d, dn))),
    read_text: (op, a, n, x, out, cap) => give(String(command(op, null, text(a, n), '', x)), out, cap),
    object_name: (i, p, cap) => give(String(object(i).name), p, cap),
    object_get: get, object_set: set, object_call: call, object_text: (i, a, p, n, v) => withText(i, a, text(p, n), v), world,
    key: (p, n, once) => +!!(once ? maxy.keyPressed(text(p, n)) : maxy.key(text(p, n))),
    random: (a, b) => a + Math.random() * (b - a),
    height: (water, x, z, out) => { const h = height(water, x, z); if (h == null) return 0; view().setFloat64(out >>> 0, h, true); return 1; },
    var_get: (p, n) => num(maxy.vars[text(p, n)]),
    var_set: (p, n, v) => { maxy.vars[text(p, n)] = v; },
    var_text: (p, n, out, cap) => { const v = maxy.vars[text(p, n)]; return give(v == null ? '' : String(v), out, cap); },
    var_set_text: (p, n, v, vn) => { maxy.vars[text(p, n)] = text(v, vn); },
    send: (p, n) => maxy.send(text(p, n)),
    go_to_scene: (p, n) => maxy.goToScene(text(p, n)),
    ui_text: (p, n, v, vn) => { maxy.ui(text(p, n)).text = text(v, vn); },
    ui_value: (p, n, v) => { maxy.ui(text(p, n)).value = v; },
    ui_show: (p, n, on) => { const u = maxy.ui(text(p, n)); on ? u.show() : u.hide(); },
    tile: (a, p, n, x, y, z, u, v) => tile(a, text(p, n), x, y, z, u, v),
    light: (a, p, n, t, tn, x, y, r) => light(a, text(p, n), text(t, tn), x, y, r)
  };
  // Le peu de « système » que demande la bibliothèque C++ : écrire dans la console, l'heure, le hasard. Ni fichiers, ni réseau.
  const wasi = {
    fd_write: (fd, iov, count, out) => {
      const v = view(); let n = 0, t = '';
      for (let k = 0; k < count; k++) { const p = v.getUint32(iov + k * 8, true), l = v.getUint32(iov + k * 8 + 4, true); t += text(p, l); n += l; }
      v.setUint32(out, n, true); pending += t; const cut = pending.lastIndexOf('\n');
      if (cut >= 0) { say(pending.slice(0, cut), fd === 2 ? 'error' : 'log'); pending = pending.slice(cut + 1); }
      return 0;
    },
    clock_time_get: (_id, _precision, out) => { view().setBigUint64(out, BigInt(Math.round(performance.now() * 1e6)), true); return 0; },
    random_get: (p, n) => { for (let k = 0; k < n; k += 65536) crypto.getRandomValues(mem().subarray(p + k, p + Math.min(n, k + 65536))); return 0; },
    environ_sizes_get: (a, b) => { const v = view(); v.setUint32(a, 0, true); v.setUint32(b, 0, true); return 0; },
    environ_get: () => 0,
    proc_exit: () => { throw stop('le script a demandé à s\'arrêter (exit)'); }
  };

  const imports = {};
  for (const i of WebAssembly.Module.imports(module)) {
    const own = i.module === 'maxy' ? env[i.name] : i.module === 'wasi_snapshot_preview1' ? wasi[i.name] || (() => 52) : null;   // 52 : « n'existe pas ici »
    if (!own || i.kind !== 'function') throw stop(`le script demande « ${i.module}.${i.name} », que cette version de MaxyEngine ne connaît pas`);
    (imports[i.module] = imports[i.module] || {})[i.name] = own;
  }
  /** Erreur → phrase simple, avec le fichier et la ligne du script. */
  const friendly = e => {
    const raw = String(e && e.message || e), t = e && e.wasm ? null : TRAPS.find(([re]) => re.test(raw)), at = whereWasm(e && e.stack, lines), out = stop(t ? t[1] : raw);
    out.line = at && at.file === rel ? at.line : 0; if (at && at.file !== rel) out.message += ` (${at.file}, ligne ${at.line})`;
    return out;
  };
  const run = f => { try { return f(); } catch (e) { throw friendly(e); } };

  ex = new WebAssembly.Instance(module, imports).exports;
  if (!ex.memory || typeof ex.maxy_abi !== 'function' || typeof ex.maxy_create !== 'function') throw stop('ce fichier n\'est pas un script MaxyEngine');
  const v = run(() => { if (ex._initialize) ex._initialize(); return ex.maxy_abi(); });
  if (v !== ABI) throw stop(`ce script a été compilé pour une autre version du moteur (interface ${v}, il faut ${ABI}) : compile-le à nouveau`);
  run(() => ex.maxy_create(idOf(me)));

  const script = {}, hook = (name, exported, args = a => a) => {
    const f = ex[exported]; if (typeof f !== 'function') return;
    // une méthode que le script n'a pas écrite répond 1 : elle n'est plus appelée
    script[name] = (...a) => { if (run(() => f(...args(a))) === 1) delete script[name]; };
  };
  hook('start', 'maxy_start'); hook('update', 'maxy_update'); hook('fixedUpdate', 'maxy_fixed_update'); hook('onClick', 'maxy_click'); hook('onDestroy', 'maxy_destroy');
  hook('onCollision', 'maxy_collision', a => [idOf(a[0])]);
  hook('onMessage', 'maxy_message', a => { const b = enc.encode(String(a[0])); if (b.length) { const p = ex.maxy_text(b.length); mem().set(b, p >>> 0); } return [b.length]; });
  return script;
}

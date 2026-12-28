// Extension « MaxyCode+ » : des blocs natifs (rapides) pour les maths, le texte, le JSON, les sauvegardes,
// les chronomètres, le web et les messages avec données. Chargée dans tous les projets (2D, 3D, application).
(function (Scratch) {
  'use strict';
  const vm = Scratch.vm;
  const runtime = vm.runtime;
  const Cast = Scratch.Cast;
  // Même règle que les autres extensions : à chaque lancement le moteur garde la première copie
  if (window.__maxyPlus && window.__maxyPlus.runtime === runtime) { Scratch.extensions.register(window.__maxyPlus.ext); return; }

  const num = v => Cast.toNumber(v);
  const str = v => Cast.toString(v);
  const print = (text, level) => runtime.emit('SC_PRINT', { text: String(text), level });
  const S = (v = '') => ({ type: Scratch.ArgumentType.STRING, defaultValue: v });
  const N = (v = 0) => ({ type: Scratch.ArgumentType.NUMBER, defaultValue: v });
  const cmd = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.COMMAND, text, arguments: args });
  const rep = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.REPORTER, text, arguments: args });
  const bool = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.BOOLEAN, text, arguments: args });
  const tidy = x => (typeof x === 'number' ? (Number.isFinite(x) ? Math.round(x * 1e9) / 1e9 : 0) : x);

  // JSON : un texte JSON, lu et écrit par chemin « joueur.vies » ou « scores.0 »
  const parse = j => { if (typeof j === 'object' && j) return j; try { return JSON.parse(str(j) || '{}'); } catch (e) { return null; } };
  const out = v => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : v);
  const path = k => str(k).split('.').filter(p => p !== '');
  function jget(j, key) {
    let o = parse(j);
    for (const p of path(key)) { if (o === null || typeof o !== 'object') return undefined; o = o[p]; }
    return o;
  }
  function jset(j, key, value) {
    const root = parse(j) ?? {};
    const ps = path(key); if (!ps.length) return JSON.stringify(root);
    let o = root;
    for (let i = 0; i < ps.length - 1; i++) {
      if (o[ps[i]] === null || typeof o[ps[i]] !== 'object') o[ps[i]] = /^\d+$/.test(ps[i + 1]) ? [] : {};
      o = o[ps[i]];
    }
    // un texte JSON devient un objet, un nombre reste un nombre
    let v = value;
    if (typeof v === 'string') { const t = v.trim(); if (/^[[{]/.test(t)) { try { v = JSON.parse(t); } catch (e) { /* texte */ } } else if (t !== '' && !isNaN(+t)) v = +t; else if (t === 'true' || t === 'false') v = t === 'true'; }
    o[ps[ps.length - 1]] = v;
    return JSON.stringify(root);
  }

  // Sauvegardes : propres à chaque projet (titre de la page), gardées entre deux parties
  const saveKey = k => 'maxy-save:' + (document.title || 'jeu') + ':' + str(k);
  const watches = new Map();
  let services, loading;
  const use = fn => {
    if (services) return fn(services);
    loading ||= Scratch.external.importModule(new URL('/studio/maxy-save.js', location.href).href).then(m => services = m.services);
    return loading.then(fn);
  };
  let msgData = '';
  const listOf = (util, name) => util.target.lookupVariableByNameAndType(str(name), 'list') || runtime.getTargetForStage().lookupVariableByNameAndType(str(name), 'list');

  // ---------- Pas fixe, collisions, destruction : mêmes moments de vie que les autres langages ----------
  // En 3D, le monde (sc3d-ext.js) les annonce ; en 2D, ils sont calculés ici.
  const STEP = 1 / 60; let hitName = '', used = {}, rest = 0, last = 0; const touching = new Map();
  function runHat(name, t) { if (t) for (const th of runtime.startHats('maxyplus_when' + name, null, t) || []) if (th.status === 0) runtime.sequencer.stepThread(th); }
  const life = {
    /** Les blocs vraiment utilisés par ce jeu : rien n'est calculé pour les autres. */
    used() {
      used = {}; for (const t of runtime.targets) for (const b of Object.values(t.blocks._blocks || {})) { const m = /^maxyplus_when(Step|Collide|Deleted)$/.exec(b.opcode); if (m) used[m[1]] = true; }
      rest = 0; last = 0; touching.clear(); return used;
    },
    step() { for (const t of runtime.targets.slice()) runHat('Step', t); },
    collide(t, name) { hitName = name; runHat('Collide', t); },
    deleted(t) { runHat('Deleted', t); }
  };
  const flat = () => (window.__scProject || {}).type !== '3d';
  runtime.on('PROJECT_START', () => { if (flat()) life.used(); });
  runtime.on('PROJECT_STOP_ALL', () => { if (flat()) used = {}; });
  runtime.on('BEFORE_EXECUTE', () => {
    if (!flat() || !(used.Step || used.Collide) || window.__scPaused) { last = 0; return; }
    const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
    if (used.Step) for (rest = Math.min(rest + dt, 8 * STEP); rest >= STEP - 1e-9; rest -= STEP) life.step();
    if (used.Collide) for (const t of runtime.targets.slice()) {
      if (t.isStage || !Object.values(t.blocks._blocks).some(b => b.opcode === 'maxyplus_whenCollide')) continue;
      const was = touching.get(t.id) || new Set(), is = new Set();
      for (const o of runtime.targets) if (o !== t && o.isOriginal && !o.isStage && o.visible && t.visible && t.isTouchingSprite(o.getName())) is.add(o.getName());
      touching.set(t.id, is); for (const n of is) if (!was.has(n)) life.collide(t, n);
    }
  });

  class MaxyPlus {
    getInfo() {
      return {
        id: 'maxyplus', name: 'MaxyCode+', color1: '#2f9e8f', color2: '#26857a', color3: '#1d6a61',
        blocks: [
          { opcode: 'whenStep', blockType: Scratch.BlockType.HAT, isEdgeActivated: false, text: 'when physics step' },
          { opcode: 'whenCollide', blockType: Scratch.BlockType.HAT, isEdgeActivated: false, text: 'when this object collides with [OBJ]', arguments: { OBJ: S('anything') } },
          rep('otherObject', 'object hit'),
          { opcode: 'whenDeleted', blockType: Scratch.BlockType.HAT, isEdgeActivated: false, text: 'when this object is deleted' },
          '---',
          rep('clamp', 'clamp [V] between [A] and [B]', { V: N(15), A: N(0), B: N(10) }),
          rep('lerp', 'lerp from [A] to [B] by [T]', { A: N(0), B: N(100), T: N(0.5) }),
          rep('mapRange', 'map [V] from [A] [B] to [C] [D]', { V: N(5), A: N(0), B: N(10), C: N(0), D: N(100) }),
          rep('power', '[A] to the power of [B]', { A: N(2), B: N(8) }),
          rep('angleOf', 'angle of x: [X] y: [Y]', { X: N(1), Y: N(1) }),
          rep('dist2', 'distance from x: [X1] y: [Y1] to x: [X2] y: [Y2]', { X1: N(0), Y1: N(0), X2: N(3), Y2: N(4) }),
          rep('minOf', 'min of [A] and [B]', { A: N(3), B: N(7) }),
          rep('maxOf', 'max of [A] and [B]', { A: N(3), B: N(7) }),
          rep('roundTo', 'round [V] to [N] decimals', { V: N(3.14159), N: N(2) }),
          rep('randFloat', 'random decimal from [A] to [B]', { A: N(0), B: N(1) }),
          rep('sign', 'sign of [V]', { V: N(-4) }),
          bool('isNum', '[V] is a number?', { V: S('42') }),
          '---',
          rep('replaceText', 'replace [A] with [B] in [TEXT]', { A: S('chat'), B: S('chien'), TEXT: S('le chat dort') }),
          rep('splitPart', 'part [N] of [TEXT] split by [SEP]', { N: N(2), TEXT: S('a,b,c'), SEP: S(',') }),
          rep('splitCount', 'number of parts of [TEXT] split by [SEP]', { TEXT: S('a,b,c'), SEP: S(',') }),
          rep('substr', 'letters [A] to [B] of [TEXT]', { A: N(1), B: N(5), TEXT: S('MaxyEngine') }),
          rep('indexOfText', 'position of [SUB] in [TEXT]', { SUB: S('Studio'), TEXT: S('MaxyEngine') }),
          rep('convertCase', 'convert [TEXT] to [CASE]', { TEXT: S('Bonjour'), CASE: { type: Scratch.ArgumentType.STRING, menu: 'cases', defaultValue: 'UPPERCASE' } }),
          rep('trimText', 'trim spaces of [TEXT]', { TEXT: S('  bonjour  ') }),
          rep('repeatText', 'repeat text [TEXT] [N] times', { TEXT: S('ha'), N: N(3) }),
          bool('startsWith', '[TEXT] starts with [S]?', { TEXT: S('MaxyEngine'), S: S('Maxy') }),
          bool('endsWith', '[TEXT] ends with [S]?', { TEXT: S('MaxyEngine'), S: S('Studio') }),
          bool('matches', '[TEXT] matches pattern [RE]?', { TEXT: S('abc123'), RE: S('^[a-z]+[0-9]+$') }),
          rep('formatNum', 'format [V] with [N] decimals', { V: N(3.5), N: N(2) }),
          rep('padNum', 'pad [V] to [N] digits', { V: N(7), N: N(3) }),
          rep('typeOf', 'type of [V]', { V: S('42') }),
          '---',
          rep('jsonGet', 'value of [KEY] in JSON [J]', { KEY: S('joueur.vies'), J: S('{"joueur":{"vies":3}}') }),
          rep('jsonSet', 'JSON [J] with [KEY] set to [V]', { J: S('{}'), KEY: S('score'), V: S('10') }),
          rep('jsonKeys', 'keys of JSON [J]', { J: S('{"a":1,"b":2}') }),
          rep('jsonSize', 'size of JSON [J]', { J: S('[1,2,3]') }),
          bool('jsonHas', 'JSON [J] has key [KEY]?', { J: S('{"a":1}'), KEY: S('a') }),
          rep('listJson', 'list [LIST] as JSON', { LIST: S('ma liste') }),
          cmd('jsonToList', 'set list [LIST] to items of JSON [J]', { LIST: S('ma liste'), J: S('[1,2,3]') }),
          '---',
          cmd('saveValue', 'save [V] as [KEY]', { V: S('100'), KEY: S('record') }),
          rep('loadValue', 'saved value [KEY]', { KEY: S('record') }),
          bool('hasSave', 'saved value [KEY] exists?', { KEY: S('record') }),
          cmd('deleteSave', 'delete saved value [KEY]', { KEY: S('record') }),
          cmd('saveSlot', 'save [V] to slot [K] version [N]', { V: S('100'), K: S('A'), N: N(1) }),
          rep('loadSlot', 'load slot [K] version [N]', { K: S('A'), N: N(0) }),
          rep('slotVersion', 'version of slot [K]', { K: S('A') }),
          cmd('deleteSlot', 'delete slot [K]', { K: S('A') }),
          cmd('playCine', 'play cinematic [K]', { K: S('Intro') }),
          cmd('stopCine', 'stop cinematic'), bool('cinePlaying', 'cinematic playing?'),
          cmd('startDialogue', 'start dialogue [K]', { K: S('Accueil') }),
          cmd('nextDialogue', 'next dialogue line'), cmd('chooseDialogue', 'choose dialogue option [I]', { I: N(0) }),
          cmd('stopDialogue', 'stop dialogue'), bool('dialogueActive', 'dialogue active?'),
          rep('quest', 'quest state [K]', { K: S('Trésor') }),
          cmd('setQuest', 'set quest [K] to [V]', { K: S('Trésor'), V: S('active') }),
          '---',
          cmd('watchStart', 'start stopwatch [NAME]', { NAME: S('course') }),
          rep('watchGet', 'seconds on stopwatch [NAME]', { NAME: S('course') }),
          rep('nowMs', 'milliseconds since 1970'),
          rep('dateText', 'date and time as text'),
          '---',
          cmd('broadcastData', 'broadcast [MSG] with data [D]', { MSG: S('message1'), D: S('{"x":1}') }),
          rep('messageData', 'message data'),
          rep('fetchText', 'text from web address [URL]', { URL: S('https://example.com/donnees.json') }),
          cmd('copyText', 'copy [TEXT] to clipboard', { TEXT: S('Bonjour') }),
          cmd('openPage', 'open web page [URL]', { URL: S('https://maxyengine.web.app') }),
          cmd('printWarn', 'print warning [TEXT]', { TEXT: S('Attention') }),
          cmd('printErr', 'print error [TEXT]', { TEXT: S('Erreur') })
        ],
        menus: { cases: { acceptReporters: true, items: ['UPPERCASE', 'lowercase', 'Title Case'] } }
      };
    }
    clamp(a) { const lo = Math.min(num(a.A), num(a.B)), hi = Math.max(num(a.A), num(a.B)); return tidy(Math.max(lo, Math.min(hi, num(a.V)))); }
    lerp(a) { return tidy(num(a.A) + (num(a.B) - num(a.A)) * num(a.T)); }
    mapRange(a) { const d = num(a.B) - num(a.A); return d ? tidy(num(a.C) + (num(a.V) - num(a.A)) * (num(a.D) - num(a.C)) / d) : num(a.C); }
    power(a) { return tidy(Math.pow(num(a.A), num(a.B))); }
    // angle à la façon Scratch : 0 vers le haut, 90 vers la droite
    angleOf(a) { return tidy(Math.atan2(num(a.X), num(a.Y)) * 180 / Math.PI); }
    dist2(a) { return tidy(Math.hypot(num(a.X2) - num(a.X1), num(a.Y2) - num(a.Y1))); }
    minOf(a) { return Math.min(num(a.A), num(a.B)); }
    maxOf(a) { return Math.max(num(a.A), num(a.B)); }
    roundTo(a) { const k = Math.pow(10, Math.max(0, Math.min(12, Math.round(num(a.N))))); return Math.round(num(a.V) * k) / k; }
    randFloat(a) { return tidy(num(a.A) + Math.random() * (num(a.B) - num(a.A))); }
    sign(a) { return Math.sign(num(a.V)); }
    isNum(a) { const t = str(a.V).trim(); return t !== '' && Number.isFinite(+t); }

    replaceText(a) { return str(a.TEXT).split(str(a.A)).join(str(a.B)); }
    splitPart(a) { const p = str(a.TEXT).split(str(a.SEP)); const i = Math.round(num(a.N)); return p[i < 0 ? p.length + i : i - 1] ?? ''; }
    splitCount(a) { return str(a.TEXT) === '' ? 0 : str(a.TEXT).split(str(a.SEP)).length; }
    substr(a) { const t = [...str(a.TEXT)]; return t.slice(Math.max(0, Math.round(num(a.A)) - 1), Math.round(num(a.B))).join(''); }
    indexOfText(a) { return [...str(a.TEXT).slice(0, Math.max(0, str(a.TEXT).indexOf(str(a.SUB))))].length + (str(a.TEXT).includes(str(a.SUB)) ? 1 : 0); }
    convertCase(a) {
      const t = str(a.TEXT), c = str(a.CASE).toLowerCase();
      if (c.startsWith('upper')) return t.toLocaleUpperCase();
      if (c.startsWith('lower')) return t.toLocaleLowerCase();
      return t.toLocaleLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (m, s, l) => s + l.toLocaleUpperCase());
    }
    trimText(a) { return str(a.TEXT).trim(); }
    repeatText(a) { return str(a.TEXT).repeat(Math.max(0, Math.min(10000, Math.round(num(a.N))))); }
    startsWith(a) { return str(a.TEXT).startsWith(str(a.S)); }
    endsWith(a) { return str(a.TEXT).endsWith(str(a.S)); }
    matches(a) { try { return new RegExp(str(a.RE), 'u').test(str(a.TEXT)); } catch (e) { print('Motif invalide : ' + e.message, 'error'); return false; } }
    formatNum(a) { return num(a.V).toFixed(Math.max(0, Math.min(12, Math.round(num(a.N))))); }
    padNum(a) { const v = Math.round(num(a.V)); return (v < 0 ? '-' : '') + String(Math.abs(v)).padStart(Math.max(0, Math.round(num(a.N))), '0'); }
    typeOf(a) {
      const t = str(a.V).trim();
      if (t !== '' && Number.isFinite(+t)) return 'number';
      if (t === 'true' || t === 'false') return 'boolean';
      if (/^[[{]/.test(t)) { try { return Array.isArray(JSON.parse(t)) ? 'list' : 'object'; } catch (e) { /* texte */ } }
      return 'text';
    }

    whenStep() { return true; }
    whenDeleted() { return true; }
    whenCollide(a) { const n = str(a.OBJ).trim().toLowerCase(); return n === 'anything' || n === 'any' || n === hitName.toLowerCase(); }
    otherObject() { return hitName; }

    jsonGet(a) { return out(jget(a.J, a.KEY)); }
    jsonSet(a) { return jset(a.J, a.KEY, a.V); }
    jsonKeys(a) { const o = parse(a.J); return o && typeof o === 'object' ? JSON.stringify(Object.keys(o)) : '[]'; }
    jsonSize(a) { const o = parse(a.J); return o && typeof o === 'object' ? Object.keys(o).length : 0; }
    jsonHas(a) { return jget(a.J, a.KEY) !== undefined; }
    listJson(a, util) { const l = listOf(util, a.LIST); return l ? JSON.stringify(l.value) : '[]'; }
    jsonToList(a, util) {
      const l = listOf(util, a.LIST); if (!l) { print(`Liste introuvable : ${str(a.LIST)}`, 'error'); return; }
      const o = parse(a.J);
      l.value = (Array.isArray(o) ? o : o && typeof o === 'object' ? Object.values(o) : []).map(out); l._monitorUpToDate = false;
    }

    saveValue(a) { try { localStorage.setItem(saveKey(a.KEY), str(a.V)); } catch (e) { print('Sauvegarde impossible : ' + e.message, 'error'); } }
    loadValue(a) { try { return localStorage.getItem(saveKey(a.KEY)) ?? ''; } catch (e) { return ''; } }
    hasSave(a) { try { return localStorage.getItem(saveKey(a.KEY)) !== null; } catch (e) { return false; } }
    deleteSave(a) { try { localStorage.removeItem(saveKey(a.KEY)); } catch (e) { /* rien */ } }
    saveSlot(a) { return use(s => { if (!s.saveSlot(str(a.K), str(a.V), num(a.N))) print('Sauvegarde impossible.', 'warn'); }); }
    loadSlot(a) { return use(s => s.loadSlot(str(a.K), num(a.N))); }
    slotVersion(a) { return use(s => s.slotVersion(str(a.K))); }
    deleteSlot(a) { return use(s => s.deleteSlot(str(a.K))); }
    playCine(a) { return use(s => s.playCine(str(a.K))); }
    stopCine() { return use(s => s.stopCine()); }
    cinePlaying() { return use(s => s.cinePlaying()); }
    startDialogue(a) { return use(s => s.startDialogue(str(a.K))); }
    nextDialogue() { return use(s => s.nextDialogue()); }
    chooseDialogue(a) { return use(s => s.chooseDialogue(num(a.I))); }
    stopDialogue() { return use(s => s.stopDialogue()); }
    dialogueActive() { return use(s => s.dialogueActive()); }
    quest(a) { return use(s => s.quest(str(a.K))); }
    setQuest(a) { return use(s => s.setQuest(str(a.K), str(a.V))); }

    watchStart(a) { watches.set(str(a.NAME), performance.now()); }
    watchGet(a) { const t = watches.get(str(a.NAME)); return t == null ? 0 : Math.round(performance.now() - t) / 1000; }
    nowMs() { return Date.now(); }
    dateText() { return new Date().toLocaleString(); }

    broadcastData(a) { msgData = str(a.D); runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: str(a.MSG) }); }
    messageData() { return msgData; }
    fetchText(a) {
      const url = str(a.URL);
      if (!/^https?:\/\//i.test(url)) { print('Adresse web invalide : ' + url, 'error'); return ''; }
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
      return fetch(url, { signal: ctl.signal }).then(r => r.ok ? r.text() : (print(`Le site répond ${r.status} : ${url}`, 'error'), ''))
        .catch(e => { print('Téléchargement impossible : ' + (e.name === 'AbortError' ? 'trop long (10 s)' : e.message), 'error'); return ''; })
        .finally(() => clearTimeout(t));
    }
    copyText(a) { try { navigator.clipboard.writeText(str(a.TEXT)); } catch (e) { print('Presse-papiers indisponible', 'error'); } }
    openPage(a) { const u = str(a.URL); if (/^https?:\/\//i.test(u)) window.open(u, '_blank', 'noopener'); else print('Adresse web invalide : ' + u, 'error'); }
    printWarn(a) { print(str(a.TEXT), 'warn'); }
    printErr(a) { print(str(a.TEXT), 'error'); }
  }
  const ext = new MaxyPlus();
  window.__maxyPlus = { runtime, ext, life };
  Scratch.extensions.register(ext);
})(Scratch);

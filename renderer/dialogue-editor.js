// Éditeur visuel de dialogues et de quêtes pour MaxyEngine 4.
// S'ouvre via openDialogueEditor({ fichier, lire, ecrire, variables, fermer }).

import {
  DEFAULT_SPEED, DIALOGUE_FORMAT, DIALOGUE_VERSION,
  parseDialogue, validateDialogue, createDefaultDialogue,
  collectVariables, collectQuests, createDialoguePlayer, coerceValue
} from './maxy-dialogue.js';

const ZOOM_MIN = 0.3, ZOOM_MAX = 2.0, HISTORY_MAX = 80;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));

const COND_OPS = [
  ['==', 'est égal à (==)'],
  ['!=', 'est différent de (!=)'],
  ['>', 'supérieur à (>)'],
  ['>=', 'supérieur ou égal (>=)'],
  ['<', 'inférieur à (<)'],
  ['<=', 'inférieur ou égal (<=)'],
  ['contient', 'contient'],
  ['existe', 'existe / vrai'],
  ['vide', 'vide / faux']
];

const ACT_OPS = [
  ['set', 'Définir (=)'],
  ['add', 'Ajouter (+)'],
  ['sub', 'Retirer (-)'],
  ['mul', 'Multiplier (×)'],
  ['toggle', 'Inverser (!)'],
  ['append', 'Coller (.=)']
];

function ensureCss() {
  if (typeof document === 'undefined' || document.getElementById('dlgEditorCss')) return;
  const link = document.createElement('link');
  link.id = 'dlgEditorCss';
  link.rel = 'stylesheet';
  link.href = new URL('./dialogue-editor.css', import.meta.url).href;
  document.head.appendChild(link);
}

function readVarList(src) {
  const raw = typeof src === 'function' ? src() : src;
  const out = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) out.push({ name: item.trim(), value: '' });
      else if (item && typeof item === 'object' && item.name) out.push({ name: String(item.name).trim(), value: item.value ?? '' });
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) if (k.trim()) out.push({ name: k.trim(), value: v });
  }
  return out;
}

function uniqueId(nodes, prefix) {
  const used = new Set(nodes.map(n => n.id));
  let i = 1;
  while (used.has(`${prefix}_${i}`)) i++;
  return `${prefix}_${i}`;
}

function summarizeCond(c) {
  if (!c || !c.var) return 'Condition vide';
  const left = c.kind === 'quest' ? `Quête ${c.var}` : c.var;
  if (c.op === 'existe' || c.op === 'truthy') return `${left} existe`;
  if (c.op === 'vide' || c.op === 'falsy') return `${left} est vide`;
  return `${left} ${c.op || '=='} ${c.value ?? ''}`;
}

function summarizeAct(a) {
  const sym = { set: '=', add: '+=', sub: '-=', mul: '×=', toggle: '!', append: '.=' }[a.op] || '=';
  return a.op === 'toggle' ? `! ${a.var}` : `${a.var} ${sym} ${a.value ?? ''}`;
}

/**
 * Ouvre l'éditeur visuel de dialogues en plein écran par-dessus le studio.
 * @param {{ fichier?: string, lire?: Function, ecrire?: Function, variables?: any, fermer?: Function, resoudreUrl?: Function }} opts
 */
export function openDialogueEditor(opts = {}) {
  const prev = document.querySelector('.dlg-wrap');
  if (prev && typeof prev.__dlgClose === 'function') prev.__dlgClose();
  ensureCss();

  const filePath = String(opts.fichier || 'nouveau.dialogue');
  const fileName = filePath.split(/[\\/]/).pop() || filePath;
  const resolveUrl = opts.resoudreUrl || (rel => {
    const s = String(rel || '').trim();
    if (!s || /^(https?|app|data|blob):/i.test(s)) return s;
    const base = window.__scProject?.base || '';
    return base + s.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
  });

  let data = createDefaultDialogue(window.maxyLangue ? window.maxyLangue.tr : undefined);
  let selectedId = data.start;
  let selectedWire = null; // { fromId, port, toId }
  let inspTab = 'node'; // 'node' | 'quests'
  let dirty = false;
  let past = [], future = [];
  let view = { x: 40, y: 40, zoom: 1 };
  let loadError = '';
  let tryOverlay = null;
  let draftWire = null; // { fromId, port, x1, y1, x2, y2 }
  let dragNode = null;  // { id, sx, sy, ox, oy, moved, snap }
  let panDrag = null;   // { sx, sy, ox, oy }
  let spaceDown = false;
  let cardEls = new Map();
  let saveTimer = 0;

  const wrap = document.createElement('div');
  wrap.className = 'dlg-wrap';
  wrap.innerHTML = `
    <div class="dlg-top">
      <span class="dlg-title">Dialogues</span>
      <span class="dlg-file" title="${esc(filePath)}"><span class="dlg-dirty" id="dlgDirty"></span><span data-brut>${esc(fileName)}</span></span>
      <span class="dlg-sep"></span>
      <button type="button" class="dlg-btn" id="dlgAddLine" title="Ajouter une carte de réplique">+ Réplique</button>
      <button type="button" class="dlg-btn" id="dlgAddCond" title="Ajouter une carte de condition">+ Condition</button>
      <button type="button" class="dlg-btn" id="dlgAddAct" title="Ajouter une carte d'action ou de quête">+ Action / Quête</button>
      <span class="dlg-sep"></span>
      <button type="button" class="dlg-btn" id="dlgUndo" title="Annuler (Ctrl+Z)" disabled>${window.maxyLangue ? window.maxyLangue.undo : 'Annuler'}</button>
      <button type="button" class="dlg-btn" id="dlgRedo" title="Rétablir (Ctrl+Y)" disabled>Rétablir</button>
      <span class="dlg-sep"></span>
      <button type="button" class="dlg-btn ic" id="dlgZoomOut" title="Dézoomer">−</button>
      <button type="button" class="dlg-zoom-lbl" id="dlgZoomReset" title="Réinitialiser le zoom à 100 %">100 %</button>
      <button type="button" class="dlg-btn ic" id="dlgZoomIn" title="Zoomer">+</button>
      <button type="button" class="dlg-btn" id="dlgFit" title="Centrer toutes les cartes">Centrer</button>
      <button type="button" class="dlg-btn" id="dlgLayout" title="Ranger automatiquement les cartes">Auto-ranger</button>
      <span class="dlg-grow"></span>
      <button type="button" class="dlg-warn" id="dlgWarn" hidden></button>
      <span class="dlg-msg" id="dlgMsg"></span>
      <button type="button" class="dlg-btn try" id="dlgTry" title="Tester le dialogue sans lancer le jeu">Essayer</button>
      <button type="button" class="dlg-btn primary" id="dlgSave" title="Enregistrer (Ctrl+S)">Enregistrer</button>
      <button type="button" class="dlg-btn" id="dlgClose" title="Fermer (Échap)">Fermer</button>
    </div>
    <div class="dlg-banner" id="dlgBanner" hidden>
      <span id="dlgBannerTxt"></span>
      <button type="button" class="dlg-btn sm" id="dlgResetDefault">Créer un dialogue par défaut</button>
    </div>
    <div class="dlg-main">
      <div class="dlg-stage" id="dlgStage">
        <div class="dlg-world" id="dlgWorld">
          <svg class="dlg-wires" id="dlgWires">
            <defs>
              <marker id="dlgArrNext" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1.5 L8.5 5 L1 8.5 Z" fill="#5a93df"/></marker>
              <marker id="dlgArrChoice" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1.5 L8.5 5 L1 8.5 Z" fill="#d4a247"/></marker>
              <marker id="dlgArrThen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1.5 L8.5 5 L1 8.5 Z" fill="#5bb36d"/></marker>
              <marker id="dlgArrElse" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1.5 L8.5 5 L1 8.5 Z" fill="#d46963"/></marker>
            </defs>
            <g id="dlgWiresGroup"></g>
            <path id="dlgDraftPath" class="dlg-wire-path w-draft" hidden></path>
          </svg>
          <div class="dlg-nodes" id="dlgNodes"></div>
        </div>
        <div class="dlg-hint">Glisser le fond : déplacer · Molette : zoom · Glisser un point : relier · Double-clic : nouvelle réplique</div>
      </div>
      <aside class="dlg-insp">
        <div class="dlg-itabs">
          <button type="button" class="dlg-itab on" data-itab="node">Nœud</button>
          <button type="button" class="dlg-itab" data-itab="quests">Quêtes</button>
        </div>
        <div class="dlg-ibody" id="dlgInspBody"></div>
      </aside>
    </div>
    <datalist id="dlgVarsList"></datalist>
    <datalist id="dlgQuestsList"></datalist>`;
  document.body.appendChild(wrap);

  const $ = s => wrap.querySelector(s);
  const stageEl = $('#dlgStage'), worldEl = $('#dlgWorld'), wiresGroup = $('#dlgWiresGroup');
  const draftPathEl = $('#dlgDraftPath'), nodesEl = $('#dlgNodes'), inspBody = $('#dlgInspBody');
  const dirtyEl = $('#dlgDirty'), msgEl = $('#dlgMsg'), warnBtn = $('#dlgWarn');
  const bannerEl = $('#dlgBanner'), bannerTxt = $('#dlgBannerTxt');
  const undoBtn = $('#dlgUndo'), redoBtn = $('#dlgRedo'), zoomLbl = $('#dlgZoomReset');

  const nodeById = id => data.nodes.find(n => n.id === id) || null;
  const setStatus = (txt, cls = '') => {
    msgEl.textContent = txt;
    msgEl.className = 'dlg-msg' + (cls ? ' ' + cls : '');
    clearTimeout(saveTimer);
    if (txt) saveTimer = setTimeout(() => { msgEl.textContent = ''; msgEl.className = 'dlg-msg'; }, 2800);
  };

  function markDirty(on = true) {
    dirty = on;
    dirtyEl.classList.toggle('on', dirty);
  }

  function pushUndo(snap = null) {
    past.push(snap || JSON.stringify(data));
    if (past.length > HISTORY_MAX) past.shift();
    future = [];
    updateHistoryButtons();
    markDirty(true);
  }

  function updateHistoryButtons() {
    undoBtn.disabled = past.length === 0;
    redoBtn.disabled = future.length === 0;
  }

  function undo(redoMode = false) {
    const src = redoMode ? future : past;
    const dst = redoMode ? past : future;
    if (!src.length) return;
    dst.push(JSON.stringify(data));
    data = JSON.parse(src.pop());
    if (selectedId && !nodeById(selectedId)) selectedId = data.start || (data.nodes[0]?.id || '');
    selectedWire = null;
    markDirty(true);
    updateHistoryButtons();
    renderAll();
  }

  function refreshDataLists() {
    const vars = new Set(readVarList(opts.variables).map(v => v.name));
    collectVariables(data).forEach(v => vars.add(v));
    $('#dlgVarsList').innerHTML = [...vars].sort().map(v => `<option value="${esc(v)}"></option>`).join('');
    const quests = collectQuests(data);
    $('#dlgQuestsList').innerHTML = quests.map(q => `<option value="${esc(q.id)}">${esc(q.title)}</option>`).join('');
  }

  // ---------- Transformation vue (zoom & déplacement) ----------

  function applyTransform() {
    worldEl.style.transform = `translate(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px) scale(${view.zoom.toFixed(4)})`;
    const step = Math.max(12, 24 * view.zoom);
    stageEl.style.backgroundSize = `${step.toFixed(1)}px ${step.toFixed(1)}px`;
    stageEl.style.backgroundPosition = `${(view.x % step).toFixed(1)}px ${(view.y % step).toFixed(1)}px`;
    zoomLbl.textContent = Math.round(view.zoom * 100) + ' %';
  }

  function screenToWorld(clientX, clientY) {
    const r = stageEl.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.zoom, y: (clientY - r.top - view.y) / view.zoom };
  }

  function zoomAt(factor, clientX, clientY) {
    const r = stageEl.getBoundingClientRect();
    const px = clientX === undefined ? r.width / 2 : clientX - r.left;
    const py = clientY === undefined ? r.height / 2 : clientY - r.top;
    const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, view.zoom * factor));
    if (Math.abs(next - view.zoom) < 1e-4) return;
    const wx = (px - view.x) / view.zoom;
    const wy = (py - view.y) / view.zoom;
    view.zoom = next;
    view.x = px - wx * next;
    view.y = py - wy * next;
    applyTransform();
  }

  function fitAll() {
    if (!wrap.isConnected) return;
    if (!data.nodes.length) { view = { x: 40, y: 40, zoom: 1 }; applyTransform(); return; }
    const r = stageEl.getBoundingClientRect();
    const w = Math.max(200, r.width), h = Math.max(200, r.height);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of data.nodes) {
      const el = cardEls.get(n.id);
      const nw = el ? el.offsetWidth : 256;
      const nh = el ? el.offsetHeight : 140;
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
      x1 = Math.max(x1, n.x + nw); y1 = Math.max(y1, n.y + nh);
    }
    const pad = 48;
    const bw = Math.max(120, x1 - x0), bh = Math.max(120, y1 - y0);
    const z = Math.max(ZOOM_MIN, Math.min(1.1, Math.min((w - pad * 2) / bw, (h - pad * 2) / bh)));
    view.zoom = z;
    view.x = (w - bw * z) / 2 - x0 * z;
    view.y = (h - bh * z) / 2 - y0 * z;
    applyTransform();
  }

  // ---------- Dessin des fils SVG ----------

  function portCenterWorld(el) {
    if (!el) return null;
    const wr = worldEl.getBoundingClientRect();
    const pr = el.getBoundingClientRect();
    return {
      x: (pr.left + pr.width / 2 - wr.left) / view.zoom,
      y: (pr.top + pr.height / 2 - wr.top) / view.zoom
    };
  }

  function wireBezier(x1, y1, x2, y2) {
    const dx = x2 - x1;
    if (dx >= 36) {
      const c = Math.max(46, Math.min(170, dx * 0.48));
      return {
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + c).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - c).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        mx: (x1 + x2) / 2,
        my: (y1 + y2) / 2
      };
    }
    // Boucle ou retour en arrière : passe proprement par le bas pour rester lisible sans couper les cartes
    const outX = x1 + 42, inX = x2 - 42;
    const lowY = Math.max(y1, y2) + 86;
    return {
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${outX.toFixed(1)} ${y1.toFixed(1)}, ${outX.toFixed(1)} ${lowY.toFixed(1)}, ${((x1 + x2) / 2).toFixed(1)} ${lowY.toFixed(1)} S ${inX.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      mx: (x1 + x2) / 2,
      my: lowY
    };
  }

  function listWires() {
    const list = [];
    const ids = new Set(data.nodes.map(n => n.id));
    for (const n of data.nodes) {
      if (n.type === 'condition') {
        if (n.then && ids.has(n.then)) list.push({ fromId: n.id, port: 'then', toId: n.then, kind: 'then' });
        if (n.else && ids.has(n.else)) list.push({ fromId: n.id, port: 'else', toId: n.else, kind: 'else' });
      } else if (n.type === 'action') {
        if (n.next && ids.has(n.next)) list.push({ fromId: n.id, port: 'next', toId: n.next, kind: 'next' });
      } else {
        if (Array.isArray(n.choices)) {
          n.choices.forEach((c, i) => {
            if (c.next && ids.has(c.next)) list.push({ fromId: n.id, port: `choice:${i}`, toId: c.next, kind: 'choice' });
          });
        }
        if (n.next && ids.has(n.next)) list.push({ fromId: n.id, port: 'next', toId: n.next, kind: 'next' });
      }
    }
    return list;
  }

  function drawWires() {
    if (!wrap.isConnected) return;
    const wires = listWires();
    const ns = 'http://www.w3.org/2000/svg';
    wiresGroup.innerHTML = '';
    const markers = { next: 'url(#dlgArrNext)', choice: 'url(#dlgArrChoice)', then: 'url(#dlgArrThen)', else: 'url(#dlgArrElse)' };

    for (const w of wires) {
      const fromCard = cardEls.get(w.fromId), toCard = cardEls.get(w.toId);
      if (!fromCard || !toCard) continue;
      const outEl = fromCard.querySelector(`.dlg-port.out[data-port="${w.port}"]`);
      const inEl = toCard.querySelector('.dlg-port.in');
      const p1 = portCenterWorld(outEl), p2 = portCenterWorld(inEl);
      if (!p1 || !p2) continue;
      const geo = wireBezier(p1.x, p1.y, p2.x - 4, p2.y);
      const isSel = selectedWire && selectedWire.fromId === w.fromId && selectedWire.port === w.port;

      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'dlg-wire' + (isSel ? ' sel' : ''));
      const hit = document.createElementNS(ns, 'path');
      hit.setAttribute('class', 'dlg-wire-hit');
      hit.setAttribute('d', geo.d);
      hit.addEventListener('mousedown', e => {
        e.stopPropagation();
        selectedWire = { ...w };
        drawWires();
      });
      hit.addEventListener('dblclick', e => {
        e.stopPropagation();
        disconnectPort(w.fromId, w.port);
      });

      const path = document.createElementNS(ns, 'path');
      path.setAttribute('class', `dlg-wire-path w-${w.kind}`);
      path.setAttribute('d', geo.d);
      path.setAttribute('marker-end', markers[w.kind] || markers.next);
      g.append(hit, path);

      if (isSel) {
        const cut = document.createElementNS(ns, 'g');
        cut.setAttribute('class', 'dlg-wire-cut');
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', geo.mx.toFixed(1));
        c.setAttribute('cy', geo.my.toFixed(1));
        c.setAttribute('r', '9');
        const t = document.createElementNS(ns, 'text');
        t.setAttribute('x', geo.mx.toFixed(1));
        t.setAttribute('y', geo.my.toFixed(1));
        t.textContent = '×';
        cut.append(c, t);
        cut.addEventListener('mousedown', e => { e.stopPropagation(); disconnectPort(w.fromId, w.port); });
        g.appendChild(cut);
      }
      wiresGroup.appendChild(g);
    }

    if (draftWire) {
      const geo = wireBezier(draftWire.x1, draftWire.y1, draftWire.x2, draftWire.y2);
      draftPathEl.setAttribute('d', geo.d);
      draftPathEl.removeAttribute('hidden');
    } else {
      draftPathEl.setAttribute('hidden', '');
    }
  }

  function setPortTarget(fromId, port, targetId) {
    const n = nodeById(fromId);
    if (!n) return;
    pushUndo();
    if (port === 'then') n.then = targetId;
    else if (port === 'else') n.else = targetId;
    else if (port === 'next') n.next = targetId;
    else if (port.startsWith('choice:')) {
      const idx = Number(port.slice(7));
      if (Array.isArray(n.choices) && n.choices[idx]) n.choices[idx].next = targetId;
    }
    selectedWire = null;
    renderAll();
  }

  function disconnectPort(fromId, port) {
    setPortTarget(fromId, port, '');
  }

  // ---------- Rendu des cartes ----------

  function typeLabel(t) {
    return t === 'condition' ? 'Condition' : t === 'action' ? 'Action' : 'Réplique';
  }

  function renderNodes() {
    const issues = validateDialogue(data);
    const warnNodes = new Set(issues.filter(i => i.level !== 'info' && i.nodeId).map(i => i.nodeId));
    if (issues.length) {
      const errs = issues.filter(i => i.level !== 'info').length;
      warnBtn.hidden = false;
      warnBtn.textContent = errs ? `${errs} avertissement${errs > 1 ? 's' : ''}` : `${issues.length} note${issues.length > 1 ? 's' : ''}`;
      warnBtn.title = issues.map(i => `${i.nodeId ? i.nodeId + ' : ' : ''}${i.message}`).join('\n');
    } else {
      warnBtn.hidden = true;
    }

    nodesEl.innerHTML = '';
    cardEls.clear();

    for (const n of data.nodes) {
      const card = document.createElement('div');
      card.className = `dlg-node t-${n.type}` + (n.id === selectedId ? ' sel' : '') + (warnNodes.has(n.id) ? ' has-warn' : '');
      card.dataset.id = n.id;
      card.style.left = Math.round(n.x) + 'px';
      card.style.top = Math.round(n.y) + 'px';

      let bodyHtml = '';
      if (n.type === 'condition') {
        bodyHtml = `
          <div class="dlg-formula" data-brut>${esc(summarizeCond(n.condition))}</div>
          <div class="dlg-outs">
            <div class="dlg-out-row c-then"><span class="dlg-olbl">Alors</span><span class="dlg-port out${n.then ? ' connected' : ''}" data-port="then" title="Glisser pour relier la branche vraie"></span></div>
            <div class="dlg-out-row c-else"><span class="dlg-olbl">Sinon</span><span class="dlg-port out${n.else ? ' connected' : ''}" data-port="else" title="Glisser pour relier la branche fausse"></span></div>
          </div>`;
      } else if (n.type === 'action') {
        const items = [];
        if (Array.isArray(n.actions)) n.actions.forEach(a => items.push(`<div class="dlg-act-pill" data-brut>${esc(summarizeAct(a))}</div>`));
        if (n.quest && n.quest.id) items.push(`<div class="dlg-act-pill q" data-brut>Quête ${esc(n.quest.id)}${n.quest.state ? ' : ' + esc(n.quest.state) : ''}</div>`);
        bodyHtml = `
          <div class="dlg-act-list">${items.length ? items.join('') : '<div class="dlg-ntext empty">Aucun effet configuré</div>'}</div>
          <div class="dlg-outs">
            <div class="dlg-out-row c-next"><span class="dlg-olbl">Suite</span><span class="dlg-port out${n.next ? ' connected' : ''}" data-port="next" title="Glisser pour relier au nœud suivant"></span></div>
          </div>`;
      } else {
        const badges = [];
        if (n.portrait) badges.push('<span class="dlg-badge" title="Portrait défini">Img</span>');
        if (n.sound) badges.push('<span class="dlg-badge" title="Son défini">Son</span>');
        if (Array.isArray(n.actions) && n.actions.length) badges.push(`<span class="dlg-badge a" title="Change des variables">Var ×${n.actions.length}</span>`);
        if (n.quest && n.quest.id) badges.push('<span class="dlg-badge q" title="Met à jour une quête">Quête</span>');
        const speakerRow = (n.speaker || badges.length)
          ? `<div class="dlg-nspeaker"><span class="dlg-nspeaker-name"${n.speaker ? ' data-brut' : ''}>${esc(n.speaker || 'Narration')}</span>${badges.join('')}</div>`
          : '';
        const textHtml = n.text
          ? `<div class="dlg-ntext" data-brut>${esc(n.text)}</div>`
          : `<div class="dlg-ntext empty">Texte vide…</div>`;
        const outs = [];
        if (Array.isArray(n.choices) && n.choices.length) {
          n.choices.forEach((c, i) => {
            outs.push(`<div class="dlg-out-row c-choice">${c.condition ? '<span class="dlg-cond-tag" title="Choix conditionnel">Si</span>' : ''}<span class="dlg-olbl" data-brut>${i + 1}. ${esc(c.text)}</span><span class="dlg-port out${c.next ? ' connected' : ''}" data-port="choice:${i}" title="Glisser pour relier ce choix"></span></div>`);
          });
        }
        if (!Array.isArray(n.choices) || !n.choices.length || n.next) {
          outs.push(`<div class="dlg-out-row c-next"><span class="dlg-olbl">Suite</span><span class="dlg-port out${n.next ? ' connected' : ''}" data-port="next" title="Glisser pour relier au nœud suivant"></span></div>`);
        }
        bodyHtml = `${speakerRow}${textHtml}<div class="dlg-outs">${outs.join('')}</div>`;
      }

      card.innerHTML = `
        <div class="dlg-nh">
          <span class="dlg-port in" title="Entrée du nœud"></span>
          <span class="dlg-ntype">${typeLabel(n.type)}</span>
          ${data.start === n.id ? '<span class="dlg-start-pill">DÉPART</span>' : ''}
          <span class="dlg-nid" data-brut>${esc(n.id)}</span>
          <button type="button" class="dlg-ndel" title="Supprimer ce nœud">×</button>
        </div>
        <div class="dlg-nb">${bodyHtml}</div>`;

      card.addEventListener('mousedown', e => {
        if (e.target.closest('.dlg-port.out') || e.target.closest('.dlg-ndel')) return;
        e.stopPropagation();
        selectNode(n.id);
        if (e.button !== 0 || spaceDown) return;
        dragNode = { id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false, snap: JSON.stringify(data) };
      });

      card.querySelector('.dlg-ndel').addEventListener('click', e => {
        e.stopPropagation();
        deleteNode(n.id);
      });

      card.querySelectorAll('.dlg-port.out').forEach(portEl => {
        portEl.addEventListener('mousedown', e => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          const p = portCenterWorld(portEl);
          if (!p) return;
          draftWire = { fromId: n.id, port: portEl.dataset.port, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
          stageEl.classList.add('linking');
          drawWires();
        });
      });

      nodesEl.appendChild(card);
      cardEls.set(n.id, card);
    }

    requestAnimationFrame(drawWires);
  }

  function selectNode(id, switchTab = false) {
    selectedId = id;
    selectedWire = null;
    if (switchTab) inspTab = 'node';
    cardEls.forEach((el, cid) => el.classList.toggle('sel', cid === id));
    renderInspector();
    drawWires();
  }

  // ---------- Création / suppression / duplication / rangement ----------

  function addNode(type, worldPos = null) {
    const r = stageEl.getBoundingClientRect();
    let x, y;
    if (worldPos) {
      x = Math.round(worldPos.x - 120);
      y = Math.round(worldPos.y - 40);
    } else {
      x = Math.round((r.width / 2 - view.x) / view.zoom - 125 + (data.nodes.length % 5) * 24);
      y = Math.round((r.height / 2 - view.y) / view.zoom - 60 + (data.nodes.length % 5) * 20);
    }
    pushUndo();
    const prefix = type === 'condition' ? 'cond' : type === 'action' ? 'action' : 'replique';
    const id = uniqueId(data.nodes, prefix);
    let node;
    if (type === 'condition') {
      node = { id, type: 'condition', x, y, condition: { kind: 'var', var: '', op: '==', value: '' }, then: '', else: '' };
    } else if (type === 'action') {
      node = { id, type: 'action', x, y, actions: [{ op: 'set', var: '', value: '' }], next: '' };
    } else {
      node = { id, type: 'line', x, y, speaker: '', text: '', portrait: '', sound: '', speed: DEFAULT_SPEED, choices: [], next: '' };
    }
    data.nodes.push(node);
    if (!data.start) data.start = id;
    selectedId = id;
    inspTab = 'node';
    renderAll();
  }

  function deleteNode(id) {
    if (!nodeById(id)) return;
    pushUndo();
    data.nodes = data.nodes.filter(n => n.id !== id);
    // Nettoie les liens vers ce nœud
    for (const n of data.nodes) {
      if (n.next === id) n.next = '';
      if (n.then === id) n.then = '';
      if (n.else === id) n.else = '';
      if (Array.isArray(n.choices)) n.choices.forEach(c => { if (c.next === id) c.next = ''; });
    }
    if (data.start === id) data.start = data.nodes[0]?.id || '';
    if (selectedId === id) selectedId = data.start || '';
    selectedWire = null;
    renderAll();
  }

  function duplicateNode(id) {
    const src = nodeById(id);
    if (!src) return;
    pushUndo();
    const copy = clone(src);
    copy.id = uniqueId(data.nodes, src.id.replace(/_\d+$/, ''));
    copy.x = Math.round(src.x + 36);
    copy.y = Math.round(src.y + 36);
    data.nodes.push(copy);
    selectedId = copy.id;
    renderAll();
  }

  function renameNode(oldId, newId) {
    const clean = String(newId || '').trim().replace(/\s+/g, '_');
    if (!clean || clean === oldId) return false;
    if (data.nodes.some(n => n.id === clean)) {
      setStatus('Cet identifiant existe déjà.', 'err');
      return false;
    }
    const n = nodeById(oldId);
    if (!n) return false;
    pushUndo();
    n.id = clean;
    if (data.start === oldId) data.start = clean;
    for (const o of data.nodes) {
      if (o.next === oldId) o.next = clean;
      if (o.then === oldId) o.then = clean;
      if (o.else === oldId) o.else = clean;
      if (Array.isArray(o.choices)) o.choices.forEach(c => { if (c.next === oldId) c.next = clean; });
    }
    selectedId = clean;
    renderAll();
    return true;
  }

  function autoLayout() {
    if (!data.nodes.length) return;
    pushUndo();
    const map = new Map(data.nodes.map(n => [n.id, n]));
    const depth = new Map();
    const q = [];
    if (data.start && map.has(data.start)) { depth.set(data.start, 0); q.push(data.start); }
    while (q.length) {
      const id = q.shift();
      const d = depth.get(id), n = map.get(id);
      const outs = n.type === 'condition' ? [n.then, n.else] : [
        ...(Array.isArray(n.choices) ? n.choices.map(c => c.next) : []),
        n.next
      ];
      for (const t of outs) {
        if (t && map.has(t) && !depth.has(t)) { depth.set(t, d + 1); q.push(t); }
      }
    }
    const cols = new Map();
    let maxCol = 0;
    for (const n of data.nodes) {
      const c = depth.has(n.id) ? depth.get(n.id) : (maxCol + 1);
      if (depth.has(n.id)) maxCol = Math.max(maxCol, c);
      if (!cols.has(c)) cols.set(c, []);
      cols.get(c).push(n);
    }
    const sortedCols = [...cols.keys()].sort((a, b) => a - b);
    sortedCols.forEach((c, ci) => {
      let y = 50;
      for (const n of cols.get(c)) {
        const el = cardEls.get(n.id);
        const h = el ? el.offsetHeight : 140;
        n.x = 60 + ci * 320;
        n.y = y;
        y += h + 34;
      }
    });
    renderAll();
    requestAnimationFrame(fitAll);
  }

  // ---------- Inspecteur de droite ----------

  function targetOptionsHtml(current) {
    const optsHtml = ['<option value="">— Fin du dialogue —</option>'];
    for (const n of data.nodes) {
      const preview = n.type === 'line' ? (n.speaker || n.text.slice(0, 24) || n.id) : n.type === 'condition' ? summarizeCond(n.condition) : 'Action';
      optsHtml.push(`<option value="${esc(n.id)}" data-brut${n.id === current ? ' selected' : ''}>${esc(n.id)} · ${esc(preview.slice(0, 28))}</option>`);
    }
    if (current && !nodeById(current)) {
      optsHtml.push(`<option value="${esc(current)}" data-brut selected>${esc(current)} (introuvable)</option>`);
    }
    return optsHtml.join('');
  }

  function condEditorHtml(prefix, cond, optional = false) {
    const has = !!cond;
    const c = cond || { kind: 'var', var: '', op: '==', value: '' };
    const hideVal = c.op === 'existe' || c.op === 'vide' || c.op === 'truthy' || c.op === 'falsy';
    return `
      ${optional ? `<label class="dlg-inline"><input type="checkbox" data-c-en="${prefix}"${has ? ' checked' : ''} /> Condition d'affichage</label>` : ''}
      ${!optional || has ? `
        <div class="dlg-row2">
          <div class="dlg-field"><label>Source</label>
            <select class="dlg-select" data-c-kind="${prefix}">
              <option value="var"${c.kind !== 'quest' ? ' selected' : ''}>Variable</option>
              <option value="quest"${c.kind === 'quest' ? ' selected' : ''}>Quête</option>
            </select>
          </div>
          <div class="dlg-field"><label>${c.kind === 'quest' ? 'Quête' : 'Variable'}</label>
            <input class="dlg-input" list="${c.kind === 'quest' ? 'dlgQuestsList' : 'dlgVarsList'}" data-c-var="${prefix}" value="${esc(c.var)}" placeholder="${c.kind === 'quest' ? 'id_quete' : 'pieces'}" />
          </div>
        </div>
        <div class="dlg-row2">
          <div class="dlg-field"><label>Opérateur</label>
            <select class="dlg-select" data-c-op="${prefix}">${COND_OPS.map(([k, l]) => `<option value="${k}"${c.op === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
          </div>
          <div class="dlg-field"${hideVal ? ' style="opacity:.4"' : ''}><label>Valeur</label>
            <input class="dlg-input" data-c-val="${prefix}" value="${esc(c.value ?? '')}" placeholder="${c.kind === 'quest' ? 'en cours' : '10'}"${hideVal ? ' disabled' : ''} />
          </div>
        </div>` : ''}`;
  }

  function questEditorHtml(prefix, q) {
    const v = q || { id: '', state: '', title: '', step: '' };
    return `
      <div class="dlg-row2">
        <div class="dlg-field"><label>Quête</label>
          <input class="dlg-input" list="dlgQuestsList" data-q-id="${prefix}" value="${esc(v.id || '')}" placeholder="forgeron" />
        </div>
        <div class="dlg-field"><label>État</label>
          <input class="dlg-input" list="dlgQuestStates" data-q-state="${prefix}" value="${esc(v.state || '')}" placeholder="en cours" />
        </div>
      </div>
      <div class="dlg-row2">
        <div class="dlg-field"><label>Titre affiché</label>
          <input class="dlg-input" data-q-title="${prefix}" value="${esc(v.title || '')}" placeholder="Facultatif" />
        </div>
        <div class="dlg-field"><label>Étape / Objectif</label>
          <input class="dlg-input" data-q-step="${prefix}" value="${esc(v.step || '')}" placeholder="Trouver du fer" />
        </div>
      </div>`;
  }

  function actionsEditorHtml(prefix, actions) {
    const list = Array.isArray(actions) ? actions : [];
    return `
      ${list.map((a, i) => `
        <div class="dlg-subcard">
          <div class="dlg-row3">
            <input class="dlg-input" list="dlgVarsList" data-a-var="${prefix}:${i}" value="${esc(a.var || '')}" placeholder="variable" />
            <select class="dlg-select" data-a-op="${prefix}:${i}">${ACT_OPS.map(([k, l]) => `<option value="${k}"${a.op === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
            <div class="dlg-inline">
              <input class="dlg-input" data-a-val="${prefix}:${i}" value="${esc(a.value ?? '')}" placeholder="valeur"${a.op === 'toggle' ? ' disabled' : ''} />
              <button type="button" class="dlg-btn sm danger" data-a-del="${prefix}:${i}" title="Supprimer cet effet">×</button>
            </div>
          </div>
        </div>`).join('')}
      <button type="button" class="dlg-btn sm" data-a-add="${prefix}">+ Effet sur variable</button>`;
  }

  function renderInspector() {
    wrap.querySelectorAll('[data-itab]').forEach(b => b.classList.toggle('on', b.dataset.itab === inspTab));
    refreshDataLists();
    if (inspTab === 'quests') return renderQuestsInspector();

    const n = nodeById(selectedId);
    if (!n) {
      inspBody.innerHTML = `<div class="dlg-empty-insp">Clique sur une carte pour la modifier, ou ajoute une nouvelle carte depuis la barre du haut.</div>`;
      return;
    }

    const isStart = data.start === n.id;
    let body = `
      <datalist id="dlgQuestStates"><option value="en cours"></option><option value="terminée"></option><option value="échouée"></option></datalist>
      <div class="dlg-sec">
        <div class="dlg-sec-h"><span>Nœud</span>
          <div class="dlg-inline">
            <button type="button" class="dlg-btn sm" id="inDup" title="Dupliquer cette carte">Dupliquer</button>
            <button type="button" class="dlg-btn sm danger" id="inDel" title="Supprimer cette carte">Supprimer</button>
          </div>
        </div>
        <div class="dlg-row2">
          <div class="dlg-field"><label>Identifiant</label><input class="dlg-input" id="inId" value="${esc(n.id)}" /></div>
          <div class="dlg-field"><label>Type</label>
            <select class="dlg-select" id="inType">
              <option value="line"${n.type === 'line' ? ' selected' : ''}>Réplique</option>
              <option value="condition"${n.type === 'condition' ? ' selected' : ''}>Condition</option>
              <option value="action"${n.type === 'action' ? ' selected' : ''}>Action / Quête</option>
            </select>
          </div>
        </div>
        <div class="dlg-inline">
          <button type="button" class="dlg-btn sm${isStart ? ' primary' : ''}" id="inStart"${isStart ? ' disabled' : ''}>${isStart ? 'Nœud de départ actif' : 'Définir comme départ'}</button>
        </div>
      </div>`;

    if (n.type === 'line') {
      const choices = Array.isArray(n.choices) ? n.choices : [];
      body += `
        <div class="dlg-sec">
          <div class="dlg-sec-h"><span>Réplique</span></div>
          <div class="dlg-field"><label>Personnage</label><input class="dlg-input" id="inSpeaker" value="${esc(n.speaker || '')}" placeholder="Ex. Forgeron (vide = narration)" /></div>
          <div class="dlg-field"><label>Texte</label><textarea class="dlg-textarea" id="inText" placeholder="Texte de la réplique…">${esc(n.text || '')}</textarea><span class="dlg-help">Écris {variable} pour afficher une variable du jeu.</span></div>
          <div class="dlg-row2">
            <div class="dlg-field"><label>Portrait (facultatif)</label><input class="dlg-input" id="inPortrait" value="${esc(n.portrait || '')}" placeholder="assets/portrait.png" /></div>
            <div class="dlg-field"><label>Son (facultatif)</label><input class="dlg-input" id="inSound" value="${esc(n.sound || '')}" placeholder="assets/voix.wav" /></div>
          </div>
          <div class="dlg-row2">
            <div class="dlg-field"><label title="Caractères par seconde (0 = instantané)">Vitesse (car./s)</label><input class="dlg-input" type="number" min="0" max="400" id="inSpeed" value="${esc(n.speed ?? DEFAULT_SPEED)}" /></div>
            <div class="dlg-field"><label>Suite (sans choix)</label><select class="dlg-select" id="inNext">${targetOptionsHtml(n.next)}</select></div>
          </div>
        </div>
        <div class="dlg-sec">
          <div class="dlg-sec-h"><span>Choix du joueur (${choices.length})</span><button type="button" class="dlg-btn sm" id="inAddChoice">+ Ajouter</button></div>
          ${choices.length ? choices.map((c, i) => `
            <div class="dlg-subcard">
              <div class="dlg-subcard-h"><span>Choix ${i + 1}</span>
                <div class="dlg-inline">
                  <button type="button" class="dlg-btn sm" data-ch-up="${i}" title="Monter"${i === 0 ? ' disabled' : ''}>↑</button>
                  <button type="button" class="dlg-btn sm" data-ch-dn="${i}" title="Descendre"${i === choices.length - 1 ? ' disabled' : ''}>↓</button>
                  <button type="button" class="dlg-btn sm danger" data-ch-del="${i}" title="Supprimer">×</button>
                </div>
              </div>
              <input class="dlg-input" data-ch-txt="${i}" value="${esc(c.text)}" placeholder="Texte du choix" />
              <div class="dlg-field"><label>Vers le nœud</label><select class="dlg-select" data-ch-next="${i}">${targetOptionsHtml(c.next)}</select></div>
              ${condEditorHtml(`ch:${i}`, c.condition, true)}
              ${actionsEditorHtml(`ch:${i}`, c.actions)}
              <details${c.quest && c.quest.id ? ' open' : ''}><summary style="cursor:pointer;font-size:11px;color:var(--text-2)">Quête sur ce choix</summary><div style="margin-top:5px;display:flex;flex-direction:column;gap:5px">${questEditorHtml(`ch:${i}`, c.quest)}</div></details>
            </div>`).join('') : '<div class="dlg-help">Aucun choix : la réplique continue vers « Suite ».</div>'}
        </div>
        <div class="dlg-sec">
          <div class="dlg-sec-h"><span>Effets à l'entrée du nœud</span></div>
          ${actionsEditorHtml('node', n.actions)}
          <div style="margin-top:4px;padding-top:6px;border-top:1px solid rgba(255,255,255,.06)">
            <div class="dlg-help" style="margin-bottom:4px">Mise à jour de quête (facultatif)</div>
            ${questEditorHtml('node', n.quest)}
          </div>
        </div>`;
    } else if (n.type === 'condition') {
      body += `
        <div class="dlg-sec">
          <div class="dlg-sec-h"><span>Condition</span></div>
          ${condEditorHtml('node', n.condition, false)}
          <div class="dlg-field"><label>Si vrai (Alors)</label><select class="dlg-select" id="inThen">${targetOptionsHtml(n.then)}</select></div>
          <div class="dlg-field"><label>Si faux (Sinon)</label><select class="dlg-select" id="inElse">${targetOptionsHtml(n.else)}</select></div>
        </div>`;
    } else {
      body += `
        <div class="dlg-sec">
          <div class="dlg-sec-h"><span>Effets sur les variables</span></div>
          ${actionsEditorHtml('node', n.actions)}
        </div>
        <div class="dlg-sec">
          <div class="dlg-sec-h"><span>Étape de quête</span></div>
          ${questEditorHtml('node', n.quest)}
        </div>
        <div class="dlg-sec">
          <div class="dlg-field"><label>Suite</label><select class="dlg-select" id="inNext">${targetOptionsHtml(n.next)}</select></div>
        </div>`;
    }

    inspBody.innerHTML = body;
    bindNodeInspector(n);
  }

  function bindNodeInspector(n) {
    let textSnap = null;
    const armSnap = el => {
      el.addEventListener('focus', () => { textSnap = JSON.stringify(data); });
      el.addEventListener('blur', () => { textSnap = null; });
    };
    const commitText = fn => {
      if (textSnap) { pushUndo(textSnap); textSnap = null; }
      else markDirty(true);
      fn();
      renderNodes();
    };

    const $i = s => inspBody.querySelector(s);
    $i('#inDup').onclick = () => duplicateNode(n.id);
    $i('#inDel').onclick = () => deleteNode(n.id);
    $i('#inStart').onclick = () => { pushUndo(); data.start = n.id; renderAll(); };
    $i('#inId').onchange = e => { if (!renameNode(n.id, e.target.value)) e.target.value = n.id; };
    $i('#inType').onchange = e => {
      const t = e.target.value;
      if (t === n.type) return;
      pushUndo();
      n.type = t;
      if (t === 'condition') {
        n.condition = n.condition || { kind: 'var', var: '', op: '==', value: '' };
        n.then = n.then || n.next || ''; n.else = n.else || '';
      } else if (t === 'action') {
        n.actions = Array.isArray(n.actions) ? n.actions : [];
        n.next = n.next || n.then || '';
      } else {
        n.speaker = n.speaker || ''; n.text = n.text || ''; n.portrait = n.portrait || ''; n.sound = n.sound || '';
        n.speed = n.speed ?? DEFAULT_SPEED; n.choices = Array.isArray(n.choices) ? n.choices : [];
        n.next = n.next || n.then || '';
      }
      renderAll();
    };

    if (n.type === 'line') {
      const bindIn = (sel, key, num = false) => {
        const el = $i(sel); if (!el) return;
        armSnap(el);
        el.oninput = () => commitText(() => { n[key] = num ? Math.max(0, Math.min(400, Number(el.value) || 0)) : el.value; });
      };
      bindIn('#inSpeaker', 'speaker');
      bindIn('#inText', 'text');
      bindIn('#inPortrait', 'portrait');
      bindIn('#inSound', 'sound');
      bindIn('#inSpeed', 'speed', true);
      $i('#inNext').onchange = e => { pushUndo(); n.next = e.target.value; renderAll(); };
      $i('#inAddChoice').onclick = () => {
        pushUndo();
        if (!Array.isArray(n.choices)) n.choices = [];
        n.choices.push({ text: `Option ${n.choices.length + 1}`, next: '' });
        renderAll();
      };
      inspBody.querySelectorAll('[data-ch-txt]').forEach(el => {
        const idx = Number(el.dataset.chTxt);
        armSnap(el);
        el.oninput = () => commitText(() => { if (n.choices[idx]) n.choices[idx].text = el.value; });
      });
      inspBody.querySelectorAll('[data-ch-next]').forEach(el => {
        el.onchange = () => { pushUndo(); n.choices[Number(el.dataset.chNext)].next = el.value; renderAll(); };
      });
      inspBody.querySelectorAll('[data-ch-del]').forEach(el => {
        el.onclick = () => { pushUndo(); n.choices.splice(Number(el.dataset.chDel), 1); renderAll(); };
      });
      inspBody.querySelectorAll('[data-ch-up]').forEach(el => {
        el.onclick = () => { const i = Number(el.dataset.chUp); if (i > 0) { pushUndo(); [n.choices[i - 1], n.choices[i]] = [n.choices[i], n.choices[i - 1]]; renderAll(); } };
      });
      inspBody.querySelectorAll('[data-ch-dn]').forEach(el => {
        el.onclick = () => { const i = Number(el.dataset.chDn); if (i < n.choices.length - 1) { pushUndo(); [n.choices[i + 1], n.choices[i]] = [n.choices[i], n.choices[i + 1]]; renderAll(); } };
      });
    } else if (n.type === 'condition') {
      $i('#inThen').onchange = e => { pushUndo(); n.then = e.target.value; renderAll(); };
      $i('#inElse').onchange = e => { pushUndo(); n.else = e.target.value; renderAll(); };
    } else {
      $i('#inNext').onchange = e => { pushUndo(); n.next = e.target.value; renderAll(); };
    }

    // Liaison générique des conditions (nœud ou choix)
    const targetObj = prefix => prefix === 'node' ? n : n.choices[Number(prefix.slice(3))];
    inspBody.querySelectorAll('[data-c-en]').forEach(el => {
      el.onchange = () => {
        const o = targetObj(el.dataset.cEn);
        pushUndo();
        if (el.checked) o.condition = { kind: 'var', var: '', op: '==', value: '' };
        else delete o.condition;
        renderAll();
      };
    });
    const bindCondProp = (attr, key, reRender) => {
      inspBody.querySelectorAll(`[data-c-${attr}]`).forEach(el => {
        const prefix = el.dataset['c' + attr[0].toUpperCase() + attr.slice(1)];
        if (el.tagName === 'INPUT') armSnap(el);
        const handler = () => {
          const o = targetObj(prefix); if (!o) return;
          if (!o.condition) o.condition = { kind: 'var', var: '', op: '==', value: '' };
          if (reRender) { pushUndo(); o.condition[key] = el.value; renderAll(); }
          else commitText(() => { o.condition[key] = el.value; });
        };
        if (reRender) el.onchange = handler; else el.oninput = handler;
      });
    };
    bindCondProp('kind', 'kind', true);
    bindCondProp('op', 'op', true);
    bindCondProp('var', 'var', false);
    bindCondProp('val', 'value', false);

    // Liaison générique des actions sur variables
    inspBody.querySelectorAll('[data-a-add]').forEach(el => {
      el.onclick = () => {
        const o = targetObj(el.dataset.aAdd);
        pushUndo();
        if (!Array.isArray(o.actions)) o.actions = [];
        o.actions.push({ op: 'set', var: '', value: '' });
        renderAll();
      };
    });
    inspBody.querySelectorAll('[data-a-del]').forEach(el => {
      el.onclick = () => {
        const [prefix, idx] = splitLast(el.dataset.aDel);
        const o = targetObj(prefix);
        pushUndo();
        o.actions.splice(Number(idx), 1);
        if (!o.actions.length && o !== n) delete o.actions;
        renderAll();
      };
    });
    inspBody.querySelectorAll('[data-a-op]').forEach(el => {
      el.onchange = () => {
        const [prefix, idx] = splitLast(el.dataset.aOp);
        pushUndo();
        targetObj(prefix).actions[Number(idx)].op = el.value;
        renderAll();
      };
    });
    for (const [attr, key] of [['var', 'var'], ['val', 'value']]) {
      inspBody.querySelectorAll(`[data-a-${attr}]`).forEach(el => {
        const raw = el.getAttribute(`data-a-${attr}`);
        const [prefix, idx] = splitLast(raw);
        armSnap(el);
        el.oninput = () => commitText(() => { targetObj(prefix).actions[Number(idx)][key] = el.value; });
      });
    }

    // Liaison générique des quêtes (nœud ou choix)
    for (const [attr, key] of [['id', 'id'], ['state', 'state'], ['title', 'title'], ['step', 'step']]) {
      inspBody.querySelectorAll(`[data-q-${attr}]`).forEach(el => {
        const prefix = el.getAttribute(`data-q-${attr}`);
        armSnap(el);
        el.oninput = () => commitText(() => {
          const o = targetObj(prefix);
          if (!o.quest) o.quest = { id: '', state: '', title: '', step: '' };
          o.quest[key] = el.value;
          if (!o.quest.id.trim() && !o.quest.state.trim() && !o.quest.title.trim() && !o.quest.step.trim()) delete o.quest;
        });
      });
    }
  }

  function splitLast(s) {
    const i = s.lastIndexOf(':');
    return [s.slice(0, i), s.slice(i + 1)];
  }

  function renderQuestsInspector() {
    const issues = validateDialogue(data);
    const quests = Array.isArray(data.quests) ? data.quests : [];
    const vars = collectVariables(data);
    inspBody.innerHTML = `
      <div class="dlg-sec">
        <div class="dlg-sec-h"><span>Quêtes du dialogue (${quests.length})</span><button type="button" class="dlg-btn sm" id="qAdd">+ Ajouter</button></div>
        ${quests.length ? quests.map((q, i) => `
          <div class="dlg-subcard">
            <div class="dlg-subcard-h"><span data-brut>${esc(q.id || 'Nouvelle quête')}</span><button type="button" class="dlg-btn sm danger" data-q-del="${i}">×</button></div>
            <div class="dlg-row2">
              <div class="dlg-field"><label>Identifiant</label><input class="dlg-input" data-qm-id="${i}" value="${esc(q.id)}" placeholder="forgeron" /></div>
              <div class="dlg-field"><label>Titre</label><input class="dlg-input" data-qm-title="${i}" value="${esc(q.title)}" placeholder="L'épée brisée" /></div>
            </div>
            <div class="dlg-field"><label>Description</label><input class="dlg-input" data-qm-desc="${i}" value="${esc(q.description || '')}" placeholder="Description courte" /></div>
          </div>`).join('') : '<div class="dlg-help">Ajoute des quêtes ici pour renseigner leur titre dans le journal du joueur.</div>'}
      </div>
      <div class="dlg-sec">
        <div class="dlg-sec-h"><span>Variables détectées (${vars.length})</span></div>
        <div class="dlg-help" data-brut>${vars.length ? vars.join(', ') : 'Aucune variable utilisée dans ce dialogue.'}</div>
      </div>
      <div class="dlg-sec">
        <div class="dlg-sec-h"><span>Vérification (${issues.length})</span></div>
        ${issues.length ? issues.map((is, i) => `<div class="dlg-issue ${is.level}" data-iss="${i}"><span>${is.nodeId ? `<b data-brut>${esc(is.nodeId)}</b> : ` : ''}${esc(is.message)}</span></div>`).join('')
        : '<div class="dlg-help" style="color:var(--green)">Aucun problème détecté dans le graphe.</div>'}
      </div>`;

    inspBody.querySelector('#qAdd').onclick = () => {
      pushUndo();
      if (!Array.isArray(data.quests)) data.quests = [];
      data.quests.push({ id: `quete_${data.quests.length + 1}`, title: 'Nouvelle quête', description: '' });
      renderInspector();
    };
    inspBody.querySelectorAll('[data-q-del]').forEach(b => {
      b.onclick = () => { pushUndo(); data.quests.splice(Number(b.dataset.qDel), 1); renderInspector(); };
    });
    for (const [attr, key] of [['id', 'id'], ['title', 'title'], ['desc', 'description']]) {
      inspBody.querySelectorAll(`[data-qm-${attr}]`).forEach(el => {
        el.onchange = () => { pushUndo(); data.quests[Number(el.getAttribute(`data-qm-${attr}`))][key] = el.value.trim(); refreshDataLists(); };
      });
    }
    inspBody.querySelectorAll('[data-iss]').forEach(el => {
      el.onclick = () => {
        const is = issues[Number(el.dataset.iss)];
        if (is && is.nodeId && nodeById(is.nodeId)) {
          selectNode(is.nodeId, true);
          centerOnNode(is.nodeId);
        }
      };
    });
  }

  function centerOnNode(id) {
    const n = nodeById(id);
    if (!n) return;
    const r = stageEl.getBoundingClientRect();
    view.x = r.width / 2 - (n.x + 128) * view.zoom;
    view.y = r.height / 2 - (n.y + 60) * view.zoom;
    applyTransform();
  }

  function renderAll() {
    renderNodes();
    renderInspector();
    applyTransform();
  }

  // ---------- Mode « Essayer » sans lancer le jeu ----------

  function closeTry() {
    if (!tryOverlay) return;
    tryOverlay.dispose();
    tryOverlay.el.remove();
    tryOverlay = null;
  }

  function openTry() {
    closeTry();
    const vars = new Map();
    for (const v of readVarList(opts.variables)) vars.set(v.name, coerceValue(v.value));
    for (const name of collectVariables(data)) if (!vars.has(name)) vars.set(name, 0);

    const back = document.createElement('div');
    back.className = 'dlg-try-back';
    back.innerHTML = `
      <div class="dlg-try-modal">
        <div class="dlg-try-top">
          <h3>Essai du dialogue</h3>
          <span class="dlg-grow"></span>
          <button type="button" class="dlg-btn sm" id="tryRestart">Redémarrer</button>
          <button type="button" class="dlg-btn sm" id="tryJournal">Journal de quêtes</button>
          <button type="button" class="dlg-btn sm" id="tryClose">Fermer l'essai</button>
        </div>
        <div class="dlg-try-body">
          <div class="dlg-try-stage" id="tryStage">
            <div class="dlg-try-done" id="tryDone" hidden>
              <span>Dialogue terminé.</span>
              <button type="button" class="dlg-btn primary sm" id="tryReplay">Rejouer</button>
            </div>
          </div>
          <div class="dlg-try-side">
            <div class="dlg-try-sec">
              <div class="dlg-sec-h"><span>Variables de test</span><button type="button" class="dlg-btn sm" id="tryAddVar">+ Variable</button></div>
              <div class="dlg-try-vars" id="tryVars"></div>
            </div>
            <div class="dlg-sec-h" style="padding:8px 9px 2px"><span>Déroulement</span></div>
            <div class="dlg-try-log" id="tryLog"></div>
          </div>
        </div>
      </div>`;
    wrap.appendChild(back);

    const $t = s => back.querySelector(s);
    const tryStage = $t('#tryStage'), tryDone = $t('#tryDone'), tryVars = $t('#tryVars'), tryLog = $t('#tryLog');

    const dire = s => (window.maxyLangue ? window.maxyLangue.tr(s) : s);
    const log = (txt, cls = '') => {
      const d = document.createElement('div');
      if (cls) d.className = cls;
      d.setAttribute('data-brut', '');
      d.textContent = dire(txt);
      tryLog.appendChild(d);
      tryLog.scrollTop = tryLog.scrollHeight;
    };

    const renderTryVars = () => {
      tryVars.innerHTML = '';
      if (!vars.size) {
        tryVars.innerHTML = '<div class="dlg-help">Aucune variable.</div>';
        return;
      }
      for (const [k, v] of vars.entries()) {
        const row = document.createElement('div');
        row.className = 'dlg-try-vrow';
        const nm = document.createElement('input');
        nm.className = 'dlg-input dlg-try-vname'; nm.setAttribute('data-brut', ''); nm.value = k; nm.title = k;
        nm.onchange = () => {
          const nk = nm.value.trim();
          if (!nk || nk === k || vars.has(nk)) { nm.value = k; return; }
          const cur = vars.get(k);
          vars.delete(k); vars.set(nk, cur);
          renderTryVars();
        };
        const inp = document.createElement('input');
        inp.className = 'dlg-input'; inp.value = String(v ?? '');
        inp.oninput = () => { vars.set(k, coerceValue(inp.value)); };
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'dlg-btn sm danger'; del.textContent = '×'; del.style.padding = '0';
        del.onclick = () => { vars.delete(k); renderTryVars(); };
        row.append(nm, inp, del);
        tryVars.appendChild(row);
      }
    };

    const player = createDialoguePlayer({
      container: tryStage,
      resolveUrl,
      alwaysShowJournal: true,
      getVar: k => vars.get(k),
      setVar: (k, v) => { vars.set(k, v); renderTryVars(); },
      onEvent(type, detail) {
        if (type === 'line') {
          tryDone.hidden = true;
          log(`Réplique : ${detail.line.id}`);
        } else if (type === 'branch') {
          log(`${dire('Condition')} ${detail.nodeId} → ${detail.result ? '✓' : '✗'}`);
        } else if (type === 'action') {
          log(`${dire('Action')} : ${detail.nodeId}`);
        } else if (type === 'choice') {
          log(`Choix : ${detail.text}`, 'ok');
        } else if (type === 'quest' && detail.quest) {
          log(`Quête ${detail.quest.id} : ${detail.quest.state}${detail.quest.step ? ' (' + detail.quest.step + ')' : ''}`, 'ok');
        } else if (type === 'end') {
          tryDone.hidden = false;
          log('Fin du dialogue.');
        } else if (type === 'error') {
          tryDone.hidden = false;
          log(detail.message, 'err');
        }
      }
    });

    const runPreview = () => {
      tryLog.innerHTML = '';
      tryDone.hidden = true;
      player.resetQuests();
      renderTryVars();
      player.start(clone(data));
    };

    $t('#tryClose').onclick = closeTry;
    $t('#tryRestart').onclick = runPreview;
    $t('#tryReplay').onclick = runPreview;
    $t('#tryJournal').onclick = () => player.showJournal();
    $t('#tryAddVar').onclick = () => {
      let i = 1; while (vars.has(`var_${i}`)) i++;
      vars.set(`var_${i}`, 0);
      renderTryVars();
    };
    back.addEventListener('mousedown', e => { if (e.target === back) closeTry(); });

    tryOverlay = { el: back, dispose: () => player.dispose() };
    runPreview();
  }

  // ---------- Interactions souris & clavier du graphe ----------

  stageEl.addEventListener('mousedown', e => {
    if (e.button === 1 || (e.button === 0 && (spaceDown || e.target === stageEl || e.target === worldEl || e.target === nodesEl))) {
      e.preventDefault();
      if (e.button === 0 && !spaceDown) { selectedWire = null; drawWires(); }
      panDrag = { sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y };
      stageEl.classList.add('panning');
    }
  });

  stageEl.addEventListener('dblclick', e => {
    if (e.target !== stageEl && e.target !== worldEl && e.target !== nodesEl) return;
    addNode('line', screenToWorld(e.clientX, e.clientY));
  });

  stageEl.addEventListener('wheel', e => {
    e.preventDefault();
    zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY);
  }, { passive: false });

  const onMouseMove = e => {
    if (panDrag) {
      view.x = panDrag.ox + (e.clientX - panDrag.sx);
      view.y = panDrag.oy + (e.clientY - panDrag.sy);
      applyTransform();
      return;
    }
    if (dragNode) {
      const dx = (e.clientX - dragNode.sx) / view.zoom;
      const dy = (e.clientY - dragNode.sy) / view.zoom;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragNode.moved = true;
      const n = nodeById(dragNode.id);
      const card = cardEls.get(dragNode.id);
      if (n && card) {
        n.x = Math.round(dragNode.ox + dx);
        n.y = Math.round(dragNode.oy + dy);
        card.style.left = n.x + 'px';
        card.style.top = n.y + 'px';
        drawWires();
      }
      return;
    }
    if (draftWire) {
      const p = screenToWorld(e.clientX, e.clientY);
      draftWire.x2 = p.x; draftWire.y2 = p.y;
      cardEls.forEach(c => c.classList.remove('drop-target'));
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.dlg-node');
      if (hit) hit.classList.add('drop-target');
      drawWires();
    }
  };

  const onMouseUp = e => {
    if (panDrag) {
      panDrag = null;
      stageEl.classList.remove('panning');
    }
    if (dragNode) {
      if (dragNode.moved) pushUndo(dragNode.snap);
      dragNode = null;
    }
    if (draftWire) {
      const w = draftWire;
      draftWire = null;
      stageEl.classList.remove('linking');
      cardEls.forEach(c => c.classList.remove('drop-target'));
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.dlg-node');
      if (hit && hit.dataset.id) {
        setPortTarget(w.fromId, w.port, hit.dataset.id);
      } else {
        drawWires();
      }
    }
  };

  const onKeyDown = e => {
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (tryOverlay) return closeTry();
      if (draftWire) { draftWire = null; stageEl.classList.remove('linking'); cardEls.forEach(c => c.classList.remove('drop-target')); drawWires(); return; }
      return close();
    }
    if (tryOverlay) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault(); e.stopPropagation();
      save();
      return;
    }
    const typing = e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (typing) return;
    if (e.code === 'Space') { spaceDown = true; e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) {
      e.preventDefault(); e.stopPropagation();
      undo(e.key.toLowerCase() === 'y' || e.shiftKey);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selectedWire) disconnectPort(selectedWire.fromId, selectedWire.port);
      else if (selectedId) deleteNode(selectedId);
    }
  };

  const onKeyUp = e => { if (e.code === 'Space') spaceDown = false; };

  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp);

  // ---------- Sauvegarde, chargement et fermeture ----------

  function serialize() {
    const out = { format: DIALOGUE_FORMAT, version: DIALOGUE_VERSION, start: data.start, quests: data.quests || [], nodes: data.nodes };
    return JSON.stringify(out, null, 2) + '\n';
  }

  async function save() {
    if (typeof opts.ecrire !== 'function') {
      setStatus('Enregistré en mémoire.', 'ok');
      markDirty(false);
      return true;
    }
    try {
      await opts.ecrire(serialize());
      markDirty(false);
      setStatus('Enregistré', 'ok');
      return true;
    } catch (err) {
      setStatus('Échec de l\'enregistrement.', 'err');
      return false;
    }
  }

  function close() {
    closeTry();
    clearTimeout(saveTimer);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp);
    wrap.remove();
    if (typeof opts.fermer === 'function') { try { opts.fermer(); } catch { /* ignoré */ } }
  }
  wrap.__dlgClose = close;

  // Boutons de la barre du haut
  $('#dlgAddLine').onclick = () => addNode('line');
  $('#dlgAddCond').onclick = () => addNode('condition');
  $('#dlgAddAct').onclick = () => addNode('action');
  undoBtn.onclick = () => undo(false);
  redoBtn.onclick = () => undo(true);
  $('#dlgZoomOut').onclick = () => zoomAt(1 / 1.2);
  $('#dlgZoomIn').onclick = () => zoomAt(1.2);
  zoomLbl.onclick = () => { view.zoom = 1; applyTransform(); };
  $('#dlgFit').onclick = fitAll;
  $('#dlgLayout').onclick = autoLayout;
  $('#dlgTry').onclick = openTry;
  $('#dlgSave').onclick = save;
  $('#dlgClose').onclick = close;
  warnBtn.onclick = () => { inspTab = 'quests'; renderInspector(); };
  $('#dlgResetDefault').onclick = () => {
    pushUndo();
    data = createDefaultDialogue(window.maxyLangue ? window.maxyLangue.tr : undefined);
    selectedId = data.start;
    loadError = '';
    bannerEl.hidden = true;
    renderAll();
    requestAnimationFrame(fitAll);
  };
  wrap.querySelectorAll('[data-itab]').forEach(b => {
    b.onclick = () => { inspTab = b.dataset.itab; renderInspector(); };
  });

  // Chargement initial (synchrone ou asynchrone)
  async function loadInitial() {
    if (typeof opts.lire !== 'function') {
      data = createDefaultDialogue(window.maxyLangue ? window.maxyLangue.tr : undefined);
      selectedId = data.start;
      renderAll();
      requestAnimationFrame(fitAll);
      return;
    }
    try {
      const raw = await opts.lire();
      if (raw == null || (typeof raw === 'string' && !raw.trim())) {
        data = createDefaultDialogue(window.maxyLangue ? window.maxyLangue.tr : undefined);
        selectedId = data.start;
        markDirty(true);
      } else {
        const res = parseDialogue(raw);
        if (res.ok) {
          data = res.data;
          selectedId = data.start;
          if (res.warnings.length) setStatus(`${res.warnings.length} ajustement(s) à l'ouverture.`);
        } else {
          loadError = res.error;
          bannerTxt.textContent = `${res.error} Le fichier n'a pas été écrasé.`;
          bannerEl.hidden = false;
          data = { format: DIALOGUE_FORMAT, version: DIALOGUE_VERSION, start: '', quests: [], nodes: [] };
          selectedId = '';
        }
      }
    } catch {
      loadError = 'Impossible de lire le fichier de dialogue.';
      bannerTxt.textContent = loadError;
      bannerEl.hidden = false;
      data = { format: DIALOGUE_FORMAT, version: DIALOGUE_VERSION, start: '', quests: [], nodes: [] };
      selectedId = '';
    }
    renderAll();
    requestAnimationFrame(fitAll);
  }

  loadInitial();

  return {
    close,
    save,
    openTry,
    getData: () => clone(data)
  };
}

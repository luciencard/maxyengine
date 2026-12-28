// Langue de l'éditeur. Les textes sont écrits en français dans le code ; ce fichier les remplace à l'écran par ceux du dictionnaire choisi
// (renderer/langues/<code>.json). Un texte absent d'une langue s'affiche en anglais. Le contenu de l'utilisateur (noms d'objets, fichiers, code,
// console) n'est jamais touché. Ajouter une langue : bouton « Langue », puis « Ajouter une langue… ».
(function () {
  'use strict';
  const KEY = 'maxy.langue', OWN = 'maxy.langue.', here = new URL('langues/', document.currentScript.src).href;
  const SKIP = '.monaco-editor, #monaco, #hier, #folders, #assetCrumbs, #assets > [data-path], #libGrid .nm, #projName, #appVer, #consoleView, [data-brut], script, style, textarea, code, pre, kbd, svg, .wl-proj .p-text, .wl-proj .p-ic, .notranslate';
  const read = k => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* stockage indisponible */ } };
  const exact = new Map(), cache = new Map(), norm = s => s.replace(/\s+/g, ' ').trim();
  let patterns = [], lang = 'fr', list = [], busy = false, rtl = false;

  function pattern(key, v) {
    const ids = [], re = key.replace(/[.*+?^$|()[\]\\/]/g, '\\$&').replace(/\{(\d)\}/g, (m, d) => { ids.push(d); return '([^]*?)'; }).replace(/[{}]/g, '\\$&');
    return { key, re: new RegExp('^' + re + '$'), ids, v, n: key.replace(/\{\d\}/g, '').length };
  }
  const fill = (p, m, f) => p.v.replace(/\{(\d)\}/g, (x, d) => { const i = p.ids.indexOf(d); return i < 0 ? '' : f(m[i + 1]); });
  function learn(texts, over) {
    for (const [k, v] of Object.entries(texts)) {
      const key = norm(k); if (typeof v !== 'string' || (!over && exact.has(key))) continue;
      if (/\{\d\}/.test(key)) {
        const bare = key.replace(/^\{0\}(?=[A-ZÀ-Ý])/, '');       // « {0}Ouvrir » : l'icône est un élément à part, il reste « Ouvrir »
        if (bare !== key && !/\{\d\}/.test(bare)) { if (over || !exact.has(bare)) exact.set(bare, v.replace(/^\{0\}/, '')); continue; }
        if (norm(key.replace(/\{\d\}/g, '')).length < 3) continue;
        if (!over && patterns.some(p => p.key === key)) continue;       // l'anglais complète la langue choisie, il ne la remplace pas
        patterns = patterns.filter(p => p.key !== key); patterns.push(pattern(key, v));
      } else exact.set(key, v);
    }
    patterns.sort((a, b) => b.n - a.n); cache.clear();
  }
  function tr(text) {
    const s = norm(text); if (!s || !/[A-Za-zÀ-ÿ]/.test(s)) return null;
    if (cache.has(s)) return cache.get(s);
    let out = exact.get(s) ?? null;
    if (out == null && s.length > 1 && /[…:]$/.test(s)) { const b = exact.get(norm(s.slice(0, -1))); if (b != null) out = b + s.slice(-1); }
    if (out == null && s.length < 600) for (const p of patterns) { const m = p.re.exec(s); if (m && (p.n > 7 || /^\d/.test(m[1]))) {      // « {0} sur {1} » ne vaut que pour des nombres
      out = fill(p, m, g => (g.length > 20 && exact.get(g)) || g); break; } }      // une phrase entière dans une phrase (« X est connecté. … ») se traduit aussi
    if (cache.size > 4000) cache.clear(); cache.set(s, out); return out;
  }
  // ---------- Messages : une erreur est souvent faite de plusieurs morceaux (« Lancement impossible : a.rt, ligne 3 : … »), traduits un par un.
  // Les erreurs des langages de script viennent de erreurs.json, en anglais dans toutes les langues autres que le français.
  let errs = null;
  function learnErrors(t) {
    errs = { exact: new Map(), pats: [] };
    for (const [k, v] of Object.entries(t)) if (/\{\d\}/.test(k)) errs.pats.push(pattern(k, v)); else errs.exact.set(k, v);
    errs.pats.sort((a, b) => b.n - a.n);
  }
  function whole(s, ui, d) {
    let t = errs.exact.get(s); if (t != null) return t;
    if (!s.endsWith('.') && (t = errs.exact.get(s + '.')) != null) return t.replace(/\.$/, '');      // le point final est resté dans la phrase qui entoure ce morceau
    for (const p of errs.pats) { const m = p.re.exec(s); if (m && !(p.key.startsWith('{0} :') && m[1].includes(' : '))) return fill(p, m, g => deep(g, ui, d + 1)); }
    return ui ? tr(s) : null;
  }
  function piece(s, ui, d) {
    let t = whole(s, ui, d), i = 0; if (t != null) return t;
    while ((i = s.indexOf('. ', i + 1)) > 0) if ((t = whole(s.slice(0, i + 1), ui, d)) != null) return t + ' ' + deep(s.slice(i + 2), ui, d + 1);
    i = 0; while ((i = s.indexOf(' ? ', i + 1)) > 0) if ((t = whole(s.slice(0, i + 2), ui, d)) != null) return t + ' ' + deep(s.slice(i + 3), ui, d + 1);
    if ((i = s.indexOf(' : ')) > 0) {
      const a = s.slice(0, i), b = s.slice(i + 3), x = whole(a + ' :', ui, d) ?? (t = whole(a, ui, d), t == null ? null : t + ':'), y = deep(b, ui, d + 1);
      if (x != null || y !== b) return (x ?? a + ':') + ' ' + y;
    }
    i = 0; while ((i = s.indexOf(' (', i + 1)) > 0) if ((t = whole(s.slice(0, i), ui, d)) != null) return t + s.slice(i);
    if ((i = s.indexOf('. ')) > 0) { const b = s.slice(i + 2), y = deep(b, ui, d + 1); if (y !== b) return s.slice(0, i + 2) + y; }      // le début est un nom : on traduit la suite
    return null;
  }
  function deep(s, ui, d) {
    const m = /^(\s*)([^]*?)(\s*)$/.exec(s); if (d > 6 || !/[A-Za-zÀ-ÿ]{2}/.test(m[2])) return s;
    const t = piece(m[2], ui, d); return t == null ? s : m[1] + t + m[3];
  }
  /** Traduit un message de l'éditeur. ui : false pour ce qui vient d'un script (seules les erreurs connues du moteur sont alors traduites). */
  const message = (s, ui = true) => { s = String(s); return lang === 'fr' || !errs || s.length > 4000 ? s : deep(s, ui, 0); };
  const ATTR = ['title', 'placeholder', 'aria-label'];
  const skipped = el => !!(el && el.closest && el.closest(SKIP));
  function text(n) {
    const v = n.nodeValue, t = tr(v); if (t == null || t === norm(v)) return;
    n.nodeValue = /^\s*/.exec(v)[0] + t + /\s*$/.exec(v)[0];
    const e = n.parentElement; if (rtl && e && /[\u0590-\u08ff]/.test(t)) { e.style.unicodeBidi = 'plaintext'; if (getComputedStyle(e).textAlign === 'start') e.style.textAlign = 'left'; }
  }
  function attrs(el) { for (const a of ATTR) { const v = el.getAttribute(a); if (v) { const t = tr(v); if (t != null && t !== v) el.setAttribute(a, t); } } }
  function walk(root) {
    if (root.nodeType === 3) { if (!skipped(root.parentElement)) text(root); return; }
    if (root.nodeType !== 1 || skipped(root)) return;
    attrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => { if (n.nodeType !== 1 || !n.matches(SKIP)) return NodeFilter.FILTER_ACCEPT; if (n.tagName === 'TEXTAREA') attrs(n); return NodeFilter.FILTER_REJECT; } });      // zone de saisie : seulement son texte d'exemple
    while (w.nextNode()) { const n = w.currentNode; if (n.nodeType === 3) text(n); else attrs(n); }
  }
  function watch() {
    new MutationObserver(list => {
      if (busy) return; busy = true;
      try { for (const m of list) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') { if (!skipped(m.target.parentElement)) text(m.target); } else if (!skipped(m.target)) attrs(m.target); } } finally { busy = false; }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  }
  const load = async c => { const own = read(OWN + c); if (own) { try { return JSON.parse(own); } catch { /* fichier abîmé */ } } try { const r = await fetch(here + c + '.json'); return r.ok ? await r.json() : null; } catch { return null; } };
  const owns = () => { const o = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(OWN)) { const d = JSON.parse(localStorage.getItem(k)); o.push({ code: d.code, nom: d.nom, mots: Object.keys(d.textes).length, own: true }); } } } catch { /* rien */ } return o; };
  async function start() {
    try { list = await (await fetch(here + 'index.json')).json(); } catch { list = [{ code: 'fr', nom: 'Français' }]; }
    for (const o of owns()) { list = list.filter(l => l.code !== o.code); list.push(o); }
    const asked = read(KEY), sys = (navigator.languages || [navigator.language]).map(l => String(l).toLowerCase().split('-')[0]).find(c => list.some(l => l.code === c));
    const old = !asked && (() => { try { return Object.keys(localStorage).some(k => k.startsWith('studio.')); } catch { return false; } })();      // déjà utilisé avant les langues : il reste en français
    lang = asked && list.some(l => l.code === asked) ? asked : old ? 'fr' : sys || 'en'; if (!asked) write(KEY, lang);
    document.documentElement.lang = lang; try { window.studio.langue(lang); } catch { /* page hors de l'application */ }
    if (lang !== 'fr') {
      const [own, en] = await Promise.all([load(lang), lang === 'en' ? null : load('en')]);
      try { learnErrors(await (await fetch(here + 'erreurs.json')).json()); } catch { learnErrors({}); }
      if (own) { rtl = !!own.rtl; learn(own.textes || {}, true); } if (en) learn(en.textes || {}, false);
      if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
      busy = true; try { walk(document.documentElement); } finally { busy = false; }
      watch();
    }
    document.dispatchEvent(new CustomEvent('maxy-langue', { detail: { lang, list } }));
  }
  const pick = () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = () => res(i.files[0] || null); i.click(); });
  window.maxyLangue = {
    get code() { return lang; }, get list() { return list; }, tr: s => tr(s) ?? s, message, ready: null,
    /** « Annuler » veut dire deux choses : fermer une fenêtre (Cancel) ou défaire une action (Undo). Ici, le mot pour défaire. */
    get undo() { return this.tr('Annuler (Ctrl+Z)').replace(/\s*[(（].*$/, ''); },
    set(code) { write(KEY, code); location.reload(); },
    /** Modèle à remplir : tous les textes anglais, à traduire. */
    async model() { const en = await load('en'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ code: 'xx', nom: 'Nom de la langue', rtl: false, textes: en.textes }, null, 1)], { type: 'application/json' })); a.download = 'langue-modele.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
    async add() {
      const f = await pick(); if (!f) return null; let d; try { d = JSON.parse(await f.text()); } catch { throw new Error('Ce fichier de langue est illisible.'); }
      if (!d || !/^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(d.code || '') || !d.nom || typeof d.textes !== 'object') throw new Error('Ce fichier de langue est illisible.');
      const textes = {}; for (const [k, v] of Object.entries(d.textes)) if (typeof v === 'string' && v.length < 2000) textes[k] = v;
      const code = d.code.toLowerCase(); write(OWN + code, JSON.stringify({ code, nom: String(d.nom).slice(0, 40), rtl: !!d.rtl, textes })); this.set(code); return code;
    }
  };
  window.maxyLangue.ready = start();
})();

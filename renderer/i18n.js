// Langue de l'éditeur. Les textes sont écrits en français dans le code ; ce fichier les remplace à l'écran par ceux du dictionnaire choisi
// (renderer/langues/<code>.json). Un texte absent d'une langue s'affiche en anglais. Le contenu de l'utilisateur (noms d'objets, fichiers, code,
// console) n'est jamais touché. Ajouter une langue : bouton « Langue », puis « Ajouter une langue… ».
(function () {
  'use strict';
  const KEY = 'maxy.langue', OWN = 'maxy.langue.', here = new URL('langues/', document.currentScript.src).href;
  const SKIP = '.monaco-editor, #monaco, #hier, #folders, #assetCrumbs, #assets > [data-path], #libGrid .nm, #projName, #appVer, .log-list, [data-brut], script, style, textarea, code, pre, kbd, svg, .wl-proj .p-text, .wl-proj .p-ic, .notranslate';
  const read = k => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* stockage indisponible */ } };
  const exact = new Map(), cache = new Map(), norm = s => s.replace(/\s+/g, ' ').trim();
  let patterns = [], lang = 'fr', list = [], busy = false, rtl = false;

  function learn(texts, over) {
    for (const [k, v] of Object.entries(texts)) {
      const key = norm(k); if (typeof v !== 'string' || (!over && exact.has(key))) continue;
      if (/\{\d\}/.test(key)) {
        const bare = key.replace(/^\{0\}(?=[A-ZÀ-Ý])/, '');       // « {0}Ouvrir » : l'icône est un élément à part, il reste « Ouvrir »
        if (bare !== key && !/\{\d\}/.test(bare)) { if (over || !exact.has(bare)) exact.set(bare, v.replace(/^\{0\}/, '')); continue; }
        const ids = []; const re = key.replace(/[.*+?^$|()[\]\\/]/g, '\\$&').replace(/\{(\d)\}/g, (m, d) => { ids.push(d); return '(.*?)'; });
        if (norm(key.replace(/\{\d\}/g, '')).length < 3) continue;
        patterns = patterns.filter(p => p.key !== key); patterns.push({ key, re: new RegExp('^' + re + '$'), ids, v, n: key.replace(/\{\d\}/g, '').length });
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
      out = p.v.replace(/\{(\d)\}/g, (x, d) => { const i = p.ids.indexOf(d); return i < 0 ? '' : m[i + 1]; }); break; } }
    if (cache.size > 4000) cache.clear(); cache.set(s, out); return out;
  }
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
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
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
    document.documentElement.lang = lang;
    if (lang !== 'fr') {
      const [own, en] = await Promise.all([load(lang), lang === 'en' ? null : load('en')]);
      if (own) { rtl = !!own.rtl; learn(own.textes || {}, true); } if (en) learn(en.textes || {}, false);
      if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
      busy = true; try { walk(document.documentElement); } finally { busy = false; }
      watch();
    }
    document.dispatchEvent(new CustomEvent('maxy-langue', { detail: { lang, list } }));
  }
  const pick = () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = () => res(i.files[0] || null); i.click(); });
  window.maxyLangue = {
    get code() { return lang; }, get list() { return list; }, tr: s => tr(s) ?? s, ready: null,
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

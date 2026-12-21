// Langue du processus principal : les fenêtres du système (ouvrir, enregistrer…) et la page de connexion suivent la langue de l'éditeur.
// L'éditeur envoie sa langue à chaque ouverture (renderer/i18n.js) ; les textes viennent des mêmes dictionnaires.
'use strict';
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'renderer', 'langues'), read = c => { try { return JSON.parse(fs.readFileSync(path.join(DIR, c + '.json'), 'utf8')).textes || {}; } catch { return {}; } };
let code = 'fr', own = {}, en = {};
function set(c) {
  c = String(c || '').toLowerCase(); if (!/^[a-z]{2,3}(-[a-z]{2,4})?$/.test(c) || c === code) return;
  code = c; own = en = {}; if (c !== 'fr') { en = read('en'); own = c === 'en' ? en : read(c); }
}
/** Texte français → langue de l'éditeur (anglais s'il manque, français s'il est inconnu). */
const T = s => own[s] || en[s] || s;
/** Les fenêtres « ouvrir » et « enregistrer » d'Electron, avec leur titre et leurs filtres traduits. */
function dialogs(dialog) {
  const say = o => ({ ...o, ...(o.title ? { title: T(o.title) } : {}), ...(o.filters ? { filters: o.filters.map(f => ({ ...f, name: T(f.name) })) } : {}) });
  const wrap = name => (...a) => dialog[name](...a.map((x, i) => (i === a.length - 1 && x && typeof x === 'object' ? say(x) : x)));
  return new Proxy(dialog, { get: (d, k) => (k === 'showOpenDialog' || k === 'showSaveDialog' ? wrap(k) : typeof d[k] === 'function' ? d[k].bind(d) : d[k]) });
}
module.exports = { T, set, dialogs, get code() { return code; } };

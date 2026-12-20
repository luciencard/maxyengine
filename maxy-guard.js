// Garde contre les boucles sans fin des scripts JavaScript : une petite vérification est ajoutée dans chaque boucle quand
// l'éditeur donne le script au jeu. Le fichier du projet n'est pas modifié, et les numéros de ligne ne changent pas.
// Les jeux exportés reçoivent le script tel quel. Analyse du code : acorn (vendor/acorn, licence MIT).
const acorn = require('./vendor/acorn/acorn.js');

const LOOPS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement']);
const PRELUDE = 'var __maxyTick$=globalThis.__maxyTick||function(){};';

function parse(src) {
  const o = { ecmaVersion: 'latest', allowHashBang: true, allowReturnOutsideFunction: true };
  try { return acorn.parse(src, { ...o, sourceType: 'module' }); } catch { return acorn.parse(src, { ...o, sourceType: 'script' }); }
}
/** Renvoie le script avec ses boucles gardées. S'il a une faute de frappe, il est rendu tel quel : le moteur affichera l'erreur. */
function guardLoops(src) {
  let tree; try { tree = parse(src); } catch { return src; }
  const add = [];
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) walk(x); return; }
    if (typeof n.type !== 'string') return;
    if (LOOPS.has(n.type)) {
      const b = n.body;
      if (b.type === 'BlockStatement') add.push([b.start + 1, '__maxyTick$();']); else add.push([b.start, '{__maxyTick$();'], [b.end, '}']);
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k]);
  })(tree);
  if (!add.length) return src;
  // après les directives (« use strict ») et la ligne #!
  let at = 0; for (const s of tree.body) { if (!s.directive) break; at = s.end; }
  if (!at && src.startsWith('#!')) return src;
  add.push([at, (at ? ';' : '') + PRELUDE]);
  let out = '', from = 0;
  for (const [i, t] of add.map((a, n) => [a[0], a[1], n]).sort((a, b) => a[0] - b[0] || a[2] - b[2])) { out += src.slice(from, i) + t; from = i; }
  return out + src.slice(from);
}
module.exports = { guardLoops };

// Relève les textes français de l'éditeur : node tools/langues/extraire.mjs  → tools/langues/fr.json
// Un texte avec une partie variable devient « {0} objets ». Le traducteur (renderer/i18n.js) lit les mêmes clés.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const acorn = createRequire(import.meta.url)('../../vendor/acorn/acorn.js');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), R = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const JS = ['studio', 'hub', 'terrain-paint', 'mcp-panel', 'editor', 'plugins', 'publish', 'sound-studio', 'sound-fx', 'sound-music', 'anim-editor', 'ui-editor', 'dialogue-editor', 'maxy-dialogue', 'cine-editor', 'maxy-cine', 'store', 'export', 'scene-view3d', 'scene-view2d', 'maxy-catalog', 'maxy-perf', 'sc3d-fx', 'sc3d-nature', 'sc3d-core', 'sc3d-terrain', 'sc3d-nuages', 'sc3d-rock', 'sc3d-ciel', 'sc3d-phenomenes', 'sc3d-vehicule', 'sc3d-ragdoll', 'maxy-save'].map(f => `renderer/${f}.js`), HTML = ['hub', 'studio', 'editor'].map(f => `renderer/${f}.html`);
const found = new Map(), V = '\u0001';
const ok = s => /[A-Za-zÀ-ÿ]{2}/.test(s) && !/^[\w./:#-]*$/.test(s.replace(/^[A-ZÀ-Ý][a-zà-ÿ]+$/, ' ')) && !/[{};]|=>|^\.|^#|^--|px\b|var\(|^\w+\(|https?:|^[a-z-]+: /.test(s.replace(/\{\d+\}/g, ''));
function add(raw, f) { let n = 0; const s = raw.replace(/\s+/g, ' ').trim().replace(/\u0001/g, () => `{${n++}}`); if (!s || s.length > 900 || !ok(s)) return; if (!found.has(s)) found.set(s, f); }
const ent = s => s.replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
function html(src, f) {
  src = src.replace(/<(script|style|svg|pre|textarea)\b[\s\S]*?<\/\1>/g, ' <x>').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of src.matchAll(/\b(?:title|placeholder|aria-label|data-tip)="([^"]*)"/g)) add(ent(m[1]), f);
  for (const t of src.split(/<[^>]*>/)) add(ent(t), f);
}
for (const f of HTML) html(R(f), f);
for (const f of JS) {
  const seen = new Set();
  const visit = (n, p) => {
    if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(x => visit(x, p)); if (seen.has(n)) return; seen.add(n);
    if (n.type === 'TemplateLiteral') { const s = n.quasis.map(q => q.value.cooked).join(V); if (/</.test(s)) html(s, f); else add(s, f); }
    else if (n.type === 'Literal' && typeof n.value === 'string' && !(p && (p.type === 'ImportDeclaration' || (p.type === 'Property' && p.key === n)))) { if (/<\w/.test(n.value)) html(n.value, f); else add(n.value, f); }
    else if (n.type === 'BinaryExpression' && n.operator === '+') { /* morceaux collés : chaque morceau est relevé à part */ }
    for (const k in n) if (k !== 'type' && typeof n[k] === 'object') visit(n[k], n);
  };
  visit(acorn.parse(R(f), { ecmaVersion: 'latest', sourceType: 'module' }), null);
}
// Les blocs (anglais, identiques dans toutes les langues), les sélecteurs et les classes ne se traduisent pas
const CODE = /^\[|="|^(button|input|div|span|select|canvas|textarea)\b|\bun-|^\w+-\w+( \w+)*$|^(un|in|as|ic)-|^(when|if|set|change|say|repeat|forever|create|delete|hide|show|play|stop|move|point|go|turn|wait|clean|clone|camera|first person|broadcast|ask|start|switch|apply|splash|add|insert|replace|remove|rotate|look|put|think|glide|next|glb|rgba?|linear|bold|use strict|touching|key|mouse|connect|send|join|leave|save|load|get|position|rotation|text|animate|give|take|step|jump|push|launch|open|lock|unlock|share|spawn|reset|define|end|else|until|while)\b(?! d)|^[(<]\S* ?[a-z ]+/;
for (const s of [...found.keys()]) if (CODE.test(s) && !/[À-ÿ’«»…]/.test(s)) found.delete(s);
const list = [...found.keys()]; fs.writeFileSync(path.join(ROOT, 'tools/langues/fr.json'), JSON.stringify(list, null, 1));
console.log(list.length, 'textes,', list.reduce((a, s) => a + s.length, 0), 'caractères'); const by = {}; for (const [, f] of found) by[f] = (by[f] || 0) + 1; console.log(by);

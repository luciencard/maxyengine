// Une seule fois (déjà fait) : enlève le scratch-audio de la Scratch Foundation, fondu dans engine/assets/index-*.js, et utilise window.ScratchAudio (lib/scratch-audio.min.js, version TurboWarp).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), D = path.join(APP, 'engine', 'assets'), f = path.join(D, fs.readdirSync(D).find(x => /^index-.*\.js$/.test(x))), acorn = createRequire(import.meta.url)(path.join(APP, 'vendor', 'acorn', 'acorn.js'));
const s = fs.readFileSync(f, 'utf8'), a = s.indexOf('var V_={exports:{}};'), fin = 'const D4=N_(A4);', b = s.indexOf(fin); if (a < 0 || b < a) { console.log('Déjà retiré.'); process.exit(); }
const neuf = s.slice(0, a) + 'const D4=window.ScratchAudio;' + s.slice(b + fin.length);
// Rien de ce qui a été enlevé ne doit servir ailleurs
const noms = t => { const out = new Set(); for (const n of acorn.parse(t, { ecmaVersion: 'latest', sourceType: 'module' }).body) { if (n.type === 'VariableDeclaration') for (const d of n.declarations) d.id.type === 'Identifier' && out.add(d.id.name); else if (n.id) out.add(n.id.name); } return out; };
const avant = noms(s), apres = noms(neuf), perdus = [...avant].filter(x => !apres.has(x)), mots = new Set(); for (const t of acorn.tokenizer(neuf, { ecmaVersion: 'latest', sourceType: 'module' })) if (t.type.label === 'name') mots.add(t.value);
const doute = perdus.filter(x => mots.has(x)); console.log(`${((b - a) / 1024).toFixed(0)} Ko enlevés, ${perdus.length} noms retirés, à vérifier : ${doute.join(', ') || 'aucun'}`);
if (process.argv.includes('--ecrire')) fs.writeFileSync(f, neuf);

// Fabrique les dictionnaires de l'éditeur : node tools/langues/construire.mjs
//   en.json (anglais, traduction complète) et base.txt (vocabulaire principal, autres langues) → renderer/langues/<code>.json
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, '..', '..', 'renderer', 'langues');
export const NOMS = { fr: 'Français', en: 'English', es: 'Español', pt: 'Português', de: 'Deutsch', it: 'Italiano', nl: 'Nederlands', pl: 'Polski', ro: 'Română', cs: 'Čeština', hu: 'Magyar', sv: 'Svenska', el: 'Ελληνικά', ru: 'Русский', uk: 'Українська', tr: 'Türkçe', ar: 'العربية', fa: 'فارسی', ur: 'اردو', he: 'עברית', hi: 'हिन्दी', bn: 'বাংলা', id: 'Bahasa Indonesia', vi: 'Tiếng Việt', th: 'ไทย', zh: '简体中文', ja: '日本語', ko: '한국어', sw: 'Kiswahili' };
const dict = { en: JSON.parse(fs.readFileSync(path.join(HERE, 'en.json'), 'utf8')) };
let ref = null, errors = 0;
for (const line of fs.readFileSync(path.join(HERE, 'base.txt'), 'utf8').split(/\r?\n/)) {
  if (!line || line[0] === '#') continue; if (line[0] === '@') { ref = null; continue; }
  const [code, ...w] = line.split('|'); if (code === 'fr') { ref = w; continue; }
  if (!NOMS[code]) { console.error('langue inconnue :', code); errors++; continue; }
  if (w.length !== ref.length || w.some(x => !x.trim())) { console.error(`${code} : ${w.length} mots au lieu de ${ref.length} (groupe « ${ref[0]} »)`); errors++; continue; }
  const d = dict[code] || (dict[code] = {}); ref.forEach((k, i) => { d[k] = w[i]; });
}
// Le choix de la langue se lit dans la langue choisie
for (const [c, d] of Object.entries(dict)) if (d.Langage && c !== 'en') d.Langue = { es: 'Idioma', pt: 'Idioma', it: 'Lingua', ro: 'Limbă' }[c] || d.Langage;
const list = JSON.parse(fs.readFileSync(path.join(HERE, 'fr.json'), 'utf8'));
if (errors) process.exit(1);
fs.mkdirSync(OUT, { recursive: true });
for (const [c, d] of Object.entries(dict)) fs.writeFileSync(path.join(OUT, c + '.json'), JSON.stringify({ code: c, nom: NOMS[c], rtl: ['ar', 'fa', 'ur', 'he'].includes(c) || undefined, textes: d }, null, 0).replace(/","/g, '",\n"') + '\n');
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(Object.entries(NOMS).map(([code, nom]) => ({ code, nom, mots: code === 'fr' ? list.length : Object.keys(dict[code]).length }))) + '\n');
console.log(Object.entries(dict).map(([c, d]) => `${c} ${Object.keys(d).length}`).join(', '));

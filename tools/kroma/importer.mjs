// Copie Kroma2D Studio (interface compilée et fonctions système) dans MaxyEngine : node tools/kroma/importer.mjs <dépôt kroma2d-studio>
// Les ressources lourdes (sons, modèles 3D, FFmpeg, IA) ne sont pas copiées : elles viennent de l'application Kroma2D si elle est installée.
import fs from 'node:fs'; import path from 'node:path';
const de = path.resolve(process.argv[2]), vers = path.resolve('kroma2d'), pkg = JSON.parse(fs.readFileSync(path.join(de, 'package.json'), 'utf8'));
for (const d of ['dist', 'electron']) fs.cpSync(path.join(de, d), path.join(vers, d), { recursive: true, force: true });
for (const f of ['LICENSE.txt', 'LICENCES-TIERS.txt']) fs.copyFileSync(path.join(de, f), path.join(vers, f));
fs.mkdirSync(path.join(vers, 'vendor'), { recursive: true });
for (const f of fs.readdirSync(path.join(de, 'vendor')).filter(f => /^manifest-.*\.json$/.test(f))) fs.writeFileSync(path.join(vers, 'vendor', f), JSON.stringify(JSON.parse(fs.readFileSync(path.join(de, 'vendor', f), 'utf8'))));
// Le dossier des ressources est choisi par MaxyEngine (kroma.js), pas par l'emplacement de l'application
let n = 0;
for (const f of fs.readdirSync(path.join(vers, 'electron'))) {
  const p = path.join(vers, 'electron', f), a = fs.readFileSync(p, 'utf8');
  const b = a.replaceAll('process.resourcesPath', '(globalThis.kromaRessources || process.resourcesPath)').replace("require('onnxruntime-node')", "require(process.env.KROMA_ORT || 'onnxruntime-node')")
    .replace("  return path.join(app.getPath('userData'), 'ai-models');", "  for (const d of globalThis.kromaModeles || []) if (models().some((m) => present(d, m))) return d;\n  return path.join(app.getPath('userData'), 'ai-models');");
  if (a !== b) { fs.writeFileSync(p, b); n++; }
}
fs.writeFileSync(path.join(vers, 'version.json'), JSON.stringify({ version: pkg.version }));
console.log('Kroma2D', pkg.version, 'copié,', n, 'fichiers adaptés');

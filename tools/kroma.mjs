// Refait kroma2d/ depuis la source publique de Kroma2D Studio.
//   node tools/kroma.mjs                 télécharge la version notée dans kroma2d/SOURCE.json, la construit et remplace kroma2d/
//   node tools/kroma.mjs <dossier>       même chose depuis une copie locale du dépôt, déjà installée (npm ci)
//   ... --verifie                        et échoue si le résultat diffère de ce que Git contient
import { execSync, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), K = path.join(APP, 'kroma2d'), { depot, commit } = JSON.parse(fs.readFileSync(path.join(K, 'SOURCE.json'), 'utf8'));
const args = process.argv.slice(2), local = args.find(a => !a.startsWith('--')), S = local ? path.resolve(local) : fs.mkdtempSync(path.join(os.tmpdir(), 'kroma2d-'));
const git = (...a) => execFileSync('git', a, { cwd: S, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim(), npm = c => execSync(c, { cwd: S, stdio: 'inherit', env: { ...process.env, ONNXRUNTIME_NODE_INSTALL: 'skip' } });
if (!local) { git('init', '-q'); git('fetch', '-q', '--depth', '1', depot, commit); git('checkout', '-q', 'FETCH_HEAD'); npm('npm ci --ignore-scripts --no-audit --no-fund'); }
if (git('rev-parse', 'HEAD') !== commit) throw new Error(`Kroma2D : la copie n'est pas à la version ${commit}`);
npm('npm run build');

/** Les seuls changements faits au code de Kroma2D : où trouver ses ressources lourdes quand il tourne dans MaxyEngine. */
const une = (s, a, b, f) => { if (s.split(a).length !== 2) throw new Error(`${f} : le passage à adapter a changé`); return s.replace(a, () => b); };
const ADAPTE = {
  'ai-core.cjs': (s, f) => une(s, "require('onnxruntime-node')", "require(process.env.KROMA_ORT || 'onnxruntime-node')", f),
  'ai-models.cjs': (s, f) => { const r = "  return path.join(app.getPath('userData'), 'ai-models');"; return une(s, r, '  for (const d of globalThis.kromaModeles || []) if (models().some((m) => present(d, m))) return d;\n' + r, f); }
};

for (const d of ['dist', 'electron']) fs.rmSync(path.join(K, d), { recursive: true, force: true });
fs.cpSync(path.join(S, 'dist'), path.join(K, 'dist'), { recursive: true }); fs.mkdirSync(path.join(K, 'electron'));
for (const f of fs.readdirSync(path.join(S, 'electron'))) {
  let s = fs.readFileSync(path.join(S, 'electron', f), 'utf8').replace(/\r\n/g, '\n').replaceAll('process.resourcesPath', '(globalThis.kromaRessources || process.resourcesPath)');
  if (ADAPTE[f]) s = ADAPTE[f](s, f); fs.writeFileSync(path.join(K, 'electron', f), s);
}
for (const f of ['LICENSE.txt', 'LICENCES-TIERS.txt']) fs.copyFileSync(path.join(S, f), path.join(K, f));
const version = JSON.parse(fs.readFileSync(path.join(S, 'package.json'), 'utf8')).version; fs.writeFileSync(path.join(K, 'version.json'), JSON.stringify({ version }));
if (!local) fs.rmSync(S, { recursive: true, force: true });
console.log(`Kroma2D ${version} construit depuis ${commit.slice(0, 7)}`);
if (args.includes('--verifie')) {
  execFileSync('git', ['add', '-A', 'kroma2d'], { cwd: APP }); const ecart = execFileSync('git', ['diff', '--cached', '--stat', '--', 'kroma2d'], { cwd: APP }).toString();
  if (ecart) { console.error('kroma2d/ diffère de sa source :\n' + ecart); process.exit(1); } console.log('kroma2d/ est identique à sa source.');
}

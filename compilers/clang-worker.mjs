// Processus de compilation C++ : Clang et LLD en WebAssembly (@yowasp/clang, licence ISC), sans rien installer sur l'ordinateur.
// Il reste ouvert entre deux compilations (charger Clang prend la plus grande partie du temps) et se ferme après 3 minutes sans travail.
// Lancé par compilers/cpp.js : node clang-worker.mjs <dossier du paquet>. Dialogue par messages { id, files, main, debug }.
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const { runClang } = await import(pathToFileURL(path.join(process.argv[2], 'gen', 'bundle.js')).href);
const FLAGS = ['-std=c++20', '-O3', '-fno-math-errno', '-fassociative-math', '-freciprocal-math', '-fno-signed-zeros', '-fno-trapping-math', '-g', '-fno-exceptions', '-Wall', '-Wno-unused', '-Wno-missing-braces', '-fvisibility=hidden', '-fdiagnostics-color=never', '-fno-caret-diagnostics', '-fdiagnostics-absolute-paths',
  '-I/include', '-include', 'maxy.hpp'];
const LINK = ['-mexec-model=reactor', '-Wl,-z,stack-size=262144', '-Wl,--gc-sections', '-Wl,--no-merge-data-segments'];
const text = list => Buffer.concat(list.map(b => Buffer.from(b))).toString('utf8');
let idle = null; const rest = () => { clearTimeout(idle); idle = setTimeout(() => process.exit(0), 180000); };

/** check : analyse seule (fautes de l'éditeur pendant l'écriture), sans fabriquer de fichier. */
async function build({ files, main, check, simd }) {
  const err = [], opts = { stdout: b => b && err.push(b.slice()), stderr: b => b && err.push(b.slice()) };
  const args = ['clang++', ...FLAGS, ...(simd ? ['-msimd128'] : []), ...(check ? ['-fsyntax-only', main] : [...LINK, main, '-o', 'out.wasm'])];
  try { const out = await runClang(args, files, opts); return { wasm: check ? null : out['out.wasm'], log: text(err) }; }
  catch (e) { return { wasm: null, log: text(err) || String(e && e.message || e) }; }
}
let chain = Promise.resolve();
process.on('message', m => { clearTimeout(idle); chain = chain.then(async () => { const t = performance.now(), r = await build(m); process.send({ id: m.id, ms: Math.round(performance.now() - t), log: r.log, wasm: r.wasm ? Buffer.from(r.wasm).toString('base64') : null }); rest(); }); });
process.on('disconnect', () => process.exit(0));
process.send({ ready: true }); rest();

// Fabrique compilers/csharp/bin/Maxy.dll et MaxyCompiler.dll, après une modification de Maxy.cs ou de Compiler.cs (sous Windows) :
//   node tools/build-csharp.mjs <dossier avec runtime/, ref/ et roslyn/ : les paquets NuGet de Microsoft dépliés>
// --verifier : refait les fichiers ailleurs et les compare à ceux du dépôt.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const net = path.resolve(process.argv[2]), verify = process.argv.includes('--verifier'), here = fileURLToPath(new URL('../compilers/csharp/', import.meta.url)), bin = path.join(here, 'bin');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maxy-cs-')), csc = path.join(net, 'roslyn/tasks/net472/csc.exe'), bc = path.join(net, 'roslyn/tasks/netcore/bincore'), native = path.join(net, 'runtime/runtimes/browser-wasm/native/System.Private.CoreLib.dll'), ref = path.join(net, 'runtime/runtimes/browser-wasm/lib/net10.0'), gen = path.join(net, 'ref/analyzers/dotnet/cs');
let bad = 0;
function build(src, out, more) {
  const args = ['/nologo', '/nostdlib+', '/unsafe+', '/optimize+', '/deterministic+', '/debug-', '/langversion:latest', '/utf8output', '/target:exe', `/pathmap:"${here.replace(/[\\/]$/, '')}"=/csharp`, `/out:"${path.join(tmp, out)}"`,
    ...[...fs.readdirSync(ref).filter(f => f.endsWith('.dll')).map(f => path.join(ref, f)), native, ...more].map(f => `/r:"${f}"`),
    ...fs.readdirSync(gen).filter(f => /^Microsoft\.Interop\.(JavaScript\.JSImportGenerator|SourceGeneration)\.dll$/.test(f)).map(f => `/analyzer:"${path.join(gen, f)}"`), `"${path.join(here, src)}"`];
  fs.writeFileSync(path.join(tmp, 'a.rsp'), args.join('\n'));
  let log; try { log = execFileSync(csc, ['/noconfig', '@' + path.join(tmp, 'a.rsp')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { bad = 1; console.log(String(e.stdout || e.message)); return; }
  if (log.trim()) console.log(log.trim()); const made = fs.readFileSync(path.join(tmp, out)), to = path.join(bin, out);
  if (verify) { const same = fs.existsSync(to) && fs.readFileSync(to).equals(made); if (!same) bad = 1; console.log(`${same ? 'ok  ' : 'RATÉ'} ${out} correspond à ${src}`); } else { fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(to, made); console.log(`${out} : ${made.length} octets`); }
}
build('Maxy.cs', 'Maxy.dll', []); build('Compiler.cs', 'MaxyCompiler.dll', ['Microsoft.CodeAnalysis.dll', 'Microsoft.CodeAnalysis.CSharp.dll'].map(f => path.join(bc, f)));
fs.rmSync(tmp, { recursive: true, force: true }); process.exitCode = bad;

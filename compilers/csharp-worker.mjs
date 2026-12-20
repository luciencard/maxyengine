// Processus de compilation C# : Roslyn (licence MIT) exécuté par .NET en WebAssembly, sans rien installer sur l'ordinateur.
// Il reste ouvert entre deux compilations et se ferme après 3 minutes sans travail.
// Lancé par compilers/csharp.js : node csharp-worker.mjs <dossier de .NET> <dossier de MaxyCompiler.dll>. Dialogue par messages { id, request }.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [, , NET, BIN] = process.argv, url = (...p) => pathToFileURL(path.join(NET, ...p)).href;
const buffer = (...p) => { const b = fs.readFileSync(path.join(...p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const asset = (f, dir) => ({ name: f, virtualPath: f, buffer: buffer(dir, f) }), dlls = d => fs.readdirSync(d).filter(f => f.endsWith('.dll'));
let idle = null; const rest = () => { clearTimeout(idle); idle = setTimeout(() => process.exit(0), 180000); };

const { dotnet } = await import(url('native', 'dotnet.js')), lib = path.join(NET, 'lib'), ros = path.join(NET, 'roslyn'), core = 'System.Private.CoreLib.dll';
const api = await dotnet.withConfig({
  mainAssemblyName: 'MaxyCompiler.dll', globalizationMode: 'invariant', loadAllSatelliteResources: true, disableIntegrityCheck: true, debugLevel: 0,
  runtimeConfig: { runtimeOptions: { configProperties: { 'System.Globalization.Invariant': true, 'System.Globalization.PredefinedCulturesOnly': false } } },
  resources: {
    jsModuleNative: [{ name: 'dotnet.native.js', resolvedUrl: url('native', 'dotnet.native.js') }], jsModuleRuntime: [{ name: 'dotnet.runtime.js', resolvedUrl: url('native', 'dotnet.runtime.js') }],
    wasmNative: [{ name: 'dotnet.native.wasm', buffer: buffer(NET, 'native', 'dotnet.native.wasm') }], coreAssembly: [asset(core, lib)],
    assembly: [...dlls(lib).filter(f => f !== core).map(f => asset(f, lib)), ...dlls(ros).map(f => asset(f, ros)), asset('MaxyCompiler.dll', BIN)],
    satelliteResources: fs.existsSync(path.join(ros, 'fr')) ? { fr: dlls(path.join(ros, 'fr')).map(f => asset(f, path.join(ros, 'fr'))) } : {}
  }
}).create();
const P = (await api.getAssemblyExports('MaxyCompiler.dll')).MaxyCompiler.Program;
for (const [f, d] of [...dlls(lib).map(f => [f, lib]), ['Maxy.dll', BIN]]) P.AddLibrary(f.slice(0, -4), new Uint8Array(fs.readFileSync(path.join(d, f))));
P.Language('fr'); await P.Warm();

process.on('message', m => { clearTimeout(idle); const t = performance.now(); let result, error; try { result = P.Compile(JSON.stringify(m.request)); } catch (e) { error = String(e && e.message || e); } process.send({ id: m.id, ms: Math.round(performance.now() - t), result, error }); rest(); });
process.on('disconnect', () => process.exit(0));
process.send({ ready: true }); rest();

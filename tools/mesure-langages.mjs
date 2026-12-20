// Le même calcul en JavaScript, en C++ et en C# : MAXY_TOOLS=<dossier des outils> node tools/mesure-langages.mjs (rien d'autre ne doit tourner)
// JavaScript est mesuré tel quel (jeu exporté) et avec la garde des boucles (éditeur) ; C++ et C# ont toujours la garde.
import { createRequire } from 'node:module'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
// chargé comme module même par le Node d'Electron, plus ancien
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maxy-mesure-')); fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}'); for (const n of ['maxycs.js', 'maxywasm.js']) fs.copyFileSync(new URL('../renderer/' + n, import.meta.url), path.join(tmp, n));
const { csharpGame } = await import(pathToFileURL(path.join(tmp, 'maxycs.js')).href), { wasmScript } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../renderer/maxywasm.js', import.meta.url), 'utf8')));
const rq = createRequire(import.meta.url), { CppCompiler } = rq('../compilers/cpp.js'), { guardLoops } = rq('../maxy-guard.js');
const cpp = new CppCompiler({ tools: process.env.MAXY_TOOLS || '', cache: path.join(os.tmpdir(), 'maxy-mesure-cpp') }); if (!cpp.installed()) { console.log('Clang est absent : MAXY_TOOLS=<dossier des outils>'); process.exit(1); }
const cs = new (rq('../compilers/csharp.js').CsharpCompiler)({ tools: process.env.MAXY_TOOLS || '', cache: path.join(os.tmpdir(), 'maxy-mesure-cs') }); if (!cs.installed()) { console.log('.NET est absent : MAXY_TOOLS=<dossier des outils>'); process.exit(1); }
const net = path.join(tmp, 'net'); fs.mkdirSync(net); const sharp = (fields, setup, body) => `using Maxy;\nusing static System.MathF;\npublic class A : Script {\n${fields}\n  public override void Start() { ${setup} }\n  public override void Update(float dt) { ${body} }\n}\n`;
globalThis.__maxyTick = () => {};
const head = '#include <maxy.hpp>\nusing namespace maxy;\n', wrap = (fields, setup, body) => `${head}class A : public Script {\n${fields}\n  void start() override { ${setup} }\n  void update(float dt) override { ${body} }\n};\nMAXY_SCRIPT(A)\n`;
const CASES = {
  'attraction de 600 corps': {
    js: `const n=600,P=new Float32Array(n*3),V=new Float32Array(n*3);for(let i=0;i<n*3;i++)P[i]=Math.sin(i*12.9)*10;return ()=>{for(let i=0;i<n;i++){let ax=0,ay=0,az=0;for(let j=0;j<n;j++){const x=P[j*3]-P[i*3],y=P[j*3+1]-P[i*3+1],z=P[j*3+2]-P[i*3+2],d=x*x+y*y+z*z+0.1,k=1/(d*Math.sqrt(d));ax+=x*k;ay+=y*k;az+=z*k}V[i*3]+=ax*1e-4;V[i*3+1]+=ay*1e-4;V[i*3+2]+=az*1e-4}for(let i=0;i<n*3;i++)P[i]+=V[i]*1e-3;let q=0;for(let i=0;i<n*3;i++)q+=Math.abs(P[i]);return q}`,
    cpp: wrap('  static const int n = 600; float P[n * 3], V[n * 3] = {};', 'for (int i = 0; i < n * 3; i++) P[i] = (float)sin(i * 12.9) * 10;',
      'for (int i = 0; i < n; i++) { float ax = 0, ay = 0, az = 0; for (int j = 0; j < n; j++) { const float x = P[j*3] - P[i*3], y = P[j*3+1] - P[i*3+1], z = P[j*3+2] - P[i*3+2], d = x*x + y*y + z*z + 0.1f, k = 1 / (d * sqrtf(d)); ax += x * k; ay += y * k; az += z * k; } V[i*3] += ax * 1e-4f; V[i*3+1] += ay * 1e-4f; V[i*3+2] += az * 1e-4f; } for (int i = 0; i < n * 3; i++) P[i] += V[i] * 1e-3f; double q = 0; for (int i = 0; i < n * 3; i++) q += fabsf(P[i]); vars["r"] = q;'),
    cs: sharp('  const int n = 600; float[] P = new float[n * 3], V = new float[n * 3];', 'for (int i = 0; i < n * 3; i++) P[i] = (float)Math.Sin(i * 12.9) * 10;',
      'for (int i = 0; i < n; i++) { float ax = 0, ay = 0, az = 0; for (int j = 0; j < n; j++) { float x = P[j*3] - P[i*3], y = P[j*3+1] - P[i*3+1], z = P[j*3+2] - P[i*3+2], d = x*x + y*y + z*z + 0.1f, k = 1 / (d * Sqrt(d)); ax += x * k; ay += y * k; az += z * k; } V[i*3] += ax * 1e-4f; V[i*3+1] += ay * 1e-4f; V[i*3+2] += az * 1e-4f; } for (int i = 0; i < n * 3; i++) P[i] += V[i] * 1e-3f; double q = 0; for (int i = 0; i < n * 3; i++) q += Abs(P[i]); Vars["r"] = q;')
  },
  'nombres premiers jusqu\'à 400 000': {
    js: 'const N=400000,S=new Uint8Array(N+1);return ()=>{S.fill(1);let c=0;for(let i=2;i<=N;i++)if(S[i]){c++;for(let j=i*2;j<=N;j+=i)S[j]=0}return c}',
    cpp: wrap('  static const int N = 400000; unsigned char S[N + 1];', '', 'memset(S, 1, sizeof S); int c = 0; for (int i = 2; i <= N; i++) if (S[i]) { c++; for (int j = i * 2; j <= N; j += i) S[j] = 0; } vars["r"] = c;'),
    cs: sharp('  const int N = 400000; byte[] S = new byte[N + 1];', '', 'Array.Fill(S, (byte)1); int c = 0; for (int i = 2; i <= N; i++) if (S[i] != 0) { c++; for (int j = i * 2; j <= N; j += i) S[j] = 0; } Vars["r"] = c;')
  },
  '2000 appels au moteur (me.x += 1)': {
    js: 'const me=arguments[0];return ()=>{for(let i=0;i<2000;i++)me.x+=1;return 0}', cpp: wrap('', '', 'for (int i = 0; i < 2000; i++) me.x += 1; vars["r"] = 0;'),
    cs: sharp('', '', 'for (int i = 0; i < 2000; i++) Me.X += 1; Vars["r"] = 0;')
  }
};
const med = l => l.slice().sort((a, b) => a - b)[l.length >> 1], time = (f, n) => { const t = performance.now(); for (let i = 0; i < n; i++) f(); return (performance.now() - t) / n; };
for (const [name, c] of Object.entries(CASES)) {
  const r = await cpp.compile(os.tmpdir(), 'mesure.cpp', c.cpp); if (!r.ok) { console.log(r.errors); process.exitCode = 1; continue; } cpp.stop();
  const maxy = { vars: {} }, o = { parent: {}, position: { x: 0 } }, me = () => ({ o, get x() { return o.position.x; }, set x(v) { o.position.x = +v; } });
  const s = wasmScript({ module: new WebAssembly.Module(r.wasm), rel: 'mesure.cpp', me: me(), maxy, say() {}, stuck: () => false }); s.start();
  const d = await cs.compile('', { 'scripts/A.cs': c.cs }); cs.stop(); if (!d.ok) { console.log(d.errors); process.exitCode = 1; continue; } for (const n of ['dotnet.js', 'dotnet.native.js', 'dotnet.runtime.js', 'dotnet.native.wasm', 'package.json', ...d.libs.map(l => l + '.bin')]) fs.copyFileSync(cs.runtimeFile(n), path.join(net, n));
  const game = await csharpGame({ data: d, base: pathToFileURL(net).href + '/', maxy, stuck: () => false, read: async u => { const b = fs.readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } }), s2 = game.create({ rel: 'scripts/A.cs', me: me(), say() {} }); s2.start();
  const F = { 'JavaScript exporté': new Function(c.js)(me()), 'JavaScript éditeur': new Function(guardLoops(c.js.replace(/^/, '{') + '}'))(me()), 'C++': () => { s.update(0.016); return maxy.vars.r; }, 'C#': () => { s2.update(0.016); return maxy.vars.r; } }, T = {}, R = {};
  for (const [k, f] of Object.entries(F)) { R[k] = f(); for (let i = 0; i < 60; i++) f(); T[k] = []; }
  // Par paires : la vitesse du processeur change sans arrêt, donc seul le rapport entre deux mesures voisines compte.
  const names = Object.keys(F), ref = names[0], ratio = Object.fromEntries(names.map(n => [n, []]));
  for (let k = 0; k < 60; k++) { const t = {}; for (let i = 0; i < names.length; i++) { const n = names[(i + k) % names.length]; t[n] = time(F[n], 4); T[n].push(t[n]); } for (const n of names) ratio[n].push(t[n] / t[ref]); }
  const q = (l, x) => l.slice().sort((a, b) => a - b)[Math.floor(l.length * x)];
  console.log(name + '\n' + names.map(n => `  ${n.padEnd(19)} le plus rapide ${Math.min(...T[n]).toFixed(3)} ms · ${med(ratio[n]).toFixed(2)} fois le temps de JavaScript exporté (un essai sur deux entre ${q(ratio[n], 0.25).toFixed(2)} et ${q(ratio[n], 0.75).toFixed(2)})`).join('\n') + '\n  résultats ' + Object.values(R).map(v => +(+v).toFixed(2)).join(' / '));
}
cpp.stop(); fs.rmSync(tmp, { recursive: true, force: true }); process.exit();

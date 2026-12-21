// C# : compilation, gardes, fautes, lignes et vie d'un script, dans Node. MAXY_TOOLS=<dossier des outils> node tools/test-csharp.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const rq = createRequire(import.meta.url), { CsharpCompiler } = rq('../compilers/csharp.js'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maxy-cs-'));
const cs = new CsharpCompiler({ tools: process.env.MAXY_TOOLS || '', cache: path.join(tmp, 'cache') }); if (!cs.installed()) { console.log('C# non testé : .NET est absent (MAXY_TOOLS=<dossier des outils>)'); process.exit(0); }
let ok = 0, bad = 0; const check = (n, good, more = '') => { good ? ok++ : bad++; console.log(`${good ? 'ok  ' : 'RATÉ'} ${n}${good ? '' : ' : ' + more}`); };
const HARD = `using Maxy;
using System.Threading.Tasks;
public class Dur : Script {
  int n; readonly int[] t = { 3, 1, 2 }; // }
  int Carre => n * n; int this[int i] => t[i]; static int F(int x) => x < 2 ? 1 : x * F(x - 1);
  int P { get => n; set => n = value; } public Dur() => n = 4;
  static IEnumerable<int> Pairs(int max) { for (int i = 0; ; i += 2) { if (i > max) yield break; yield return i; } }
  record Point(int A, int B); struct V { public int X; public static V operator +(V a, V b) => new V { X = a.X + b.X }; }
  public override void Start() {
    int s = 0; for (int i = 0; i < 3; i++) for (int j = 0; j < 2; j++) if (i == j) s += 10; else s++; /* fin */
    while (s > 20) s--; do s++; while (s < 25);
    for (;;) break; foreach (var (k, v) in new Dictionary<string, int> { ["a"] = 1 }) s += v;
  encore: if (s++ < 30) goto encore;
    switch (s) { case 31: foreach (var x in t) s += x; break; default: s = -1; break; }
    Func<int, int> g = x => { return x + 1; }; int Local(int x) => x * 2; void Rien() => s++;
    Rien(); P = P + 1; Log(s, " ", Carre, " ", this[0], " ", F(5), " ", string.Join(",", Pairs(6)), " ", g(1), " ", Local(4), " ", new Point(1, 2), " ", (new V { X = 1 } + new V { X = 2 }).X);
    Vars["nom"] = "Zoé"; Log($"{Vars["nom"]} {Vars["nom"] == "Zoé"} {1.5f} é");
  }
  public override async void OnClick() { Log("avant"); await Task.Delay(20); Log("après"); throw new Exception("tard"); }
  public override void OnMessage(string m) { if (m == "catch") while (true) try { n++; } catch (Exception) { } if (m == "profond") Aide.Casse(); }
}`;
const files = { 'scripts/Dur.cs': HARD, 'scripts/Deux.cs': 'class Deux : Script { public override void Start() { Tilemap().Fill(1, 2, 3, 4, 5); var l = CreateLight2D("T", 1, 2); l.Radius = 80; l.X += 4; Lights2D.Enabled = true; Log(Tilemap("Sol").Tile(6, 7), " ", l.X, " ", l.Y, " ", l.Radius, " ", l.Visible, " ", Lights2D.Enabled, " ", Me.TouchingSolidTiles()); } }', 'scripts/Aide.cs': 'static class Aide {\n  public static void Casse() {\n    throw new InvalidOperationException("ici");\n  }\n}' };
try {
  const r = await cs.compile('', files); check('le C# difficile compile', r.ok, JSON.stringify(r.errors)); check('seule la classe Script est reliée', JSON.stringify(r.classes) === '{"scripts/Dur.cs":"Dur","scripts/Deux.cs":"Deux"}', JSON.stringify(r.classes));
  const f = await cs.compile('', { ...files, 'scripts/B.cs': 'class B : Script {\n  int F(int n) => n + zut;\n  public override void Start() { while (true) Me.Zut(); }\n}', 'scripts/C.cs': 'class C : Script { B b; }', 'scripts/D.cs': 'class D : Script { }' });
  const at = f.errors.map(e => `${e.file}:${e.line}:${e.col}`); check('les fautes ont leur ligne et leur colonne d\'origine', at[0] === 'scripts/B.cs:2:23' && at[1] === 'scripts/B.cs:3:50', at.join(' '));
  check('un fichier fautif n\'arrête que ceux qui en dépendent', f.classes['scripts/D.cs'] === 'D' && f.classes['scripts/Dur.cs'] && !f.classes['scripts/C.cs'] && /besoin d'un autre fichier/.test(f.errors.find(e => e.file.endsWith('C.cs')).message), JSON.stringify(f.classes));
  check('relu du cache', (await cs.compile('', files)).cached === true);

  const www = path.join(tmp, 'www'); fs.mkdirSync(www); for (const n of ['dotnet.js', 'dotnet.native.js', 'dotnet.runtime.js', 'dotnet.native.wasm', 'package.json', ...r.libs.map(l => l + '.bin')]) fs.copyFileSync(cs.runtimeFile(n), path.join(www, n));
  const src = path.join(tmp, 'src'); fs.mkdirSync(src); fs.writeFileSync(path.join(src, 'package.json'), '{"type":"module"}'); for (const n of ['maxycs.js', 'maxywasm.js']) fs.copyFileSync(new URL('../renderer/' + n, import.meta.url), path.join(src, n));
  const { csharpGame } = await import(pathToFileURL(path.join(src, 'maxycs.js')).href), vars = {}, J = [], T = [], lum = {}; let beat = performance.now(); const o = { parent: {}, position: { x: 0 } }, me = { o, name: 'Cube' };
  const g = await csharpGame({ data: r, base: pathToFileURL(www).href + '/', maxy: { vars, find: () => null, tiles: { get: (n, c, r) => { T.push(n); return c * 10 + r; }, fill: (...a) => T.push(...a) }, lights: { enabled: false, get: n => lum[n], create: (n, x, y, radius, color) => { lum[n] = { x, y, radius, color }; } } }, stuck: () => performance.now() - beat > 1000, read: async u => { const b = fs.readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
  const s = g.create({ rel: 'scripts/Dur.cs', me, say: (t, l) => J.push(l + ' ' + t) }), err = m => { beat = performance.now(); try { s.onMessage(m); return 'rien'; } catch (e) { return e.line + ' ' + e.message; } };
  check('seules les méthodes écrites sont appelées', Object.keys(s).filter(k => k !== '__free').sort().join() === 'onClick,onMessage,start', Object.keys(s).join()); s.start();
  check('le calcul est le même avec les gardes', J[0] === 'log 38 25 3 120 0,2,4,6 2 8 Point { A = 1, B = 2 } 3', J[0]); check('textes et variables', J[1] === 'log Zoé True 1.5 é' && vars.nom === 'Zoé', J[1]);
  check('une boucle qui attrape les erreurs est arrêtée', /^20 boucle sans fin/.test(err('catch')), J.at(-1)); const p = err('profond'); check('erreur dans un autre fichier : sa ligne est dite', /InvalidOperationException : ici \(scripts\/Aide\.cs, ligne 3\)/.test(p), p);
  J.length = 0; g.create({ rel: 'scripts/Deux.cs', me: { t: {}, name: 'Lutin', touchingSolidTiles: n => n === 'Tuiles' }, say: t => J.push(t) }).start(); check('tuiles et lumières 2D', J[0] === '67 5 2 80 true true true' && T.join() === 'Tuiles,1,2,3,4,5,Sol' && lum.T.color === '#ffd9a0', J[0] + ' ' + T + ' ' + JSON.stringify(lum));
  const s1 = g.create({ rel: 'scripts/Dur.cs', me, say: (t, l) => J.push(l + ' ' + t), late: e => J.push('tard ligne ' + e.line + ' ' + e.message) }); beat = performance.now(); s1.onClick(); await new Promise(r => setTimeout(r, 300)); check('await continue, et une erreur après await est dite', J.includes('log après') && J.includes('tard ligne 19 tard'), J.slice(2).join(' | '));
  const s2 = g.create({ rel: 'scripts/Dur.cs', me, say: (t, l) => J.push('2 ' + t) }); s2.start(); check('les autres scripts marchent encore', J.at(-1) === '2 Zoé True 1.5 é', J.at(-1));
  J.length = 0; s2.onClick(); s2.__free(); await new Promise(r => setTimeout(r, 100)); check('un script fini ne reprend pas après await', J.join() === '2 avant', J.join());
} catch (e) { check('essai', false, e && e.stack || e); }
cs.stop(); fs.rmSync(tmp, { recursive: true, force: true }); console.log(`${ok} réussis, ${bad} en échec`); process.exit(bad ? 1 : 0);

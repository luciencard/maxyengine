// Scripts C# : compilation par Roslyn (dans .NET en WebAssembly), erreurs en français, table des lignes.
// Utilisé par l'éditeur (main.js), le serveur MCP (maxy-tools.js), les exports et les essais.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { Tool, unzip } = require('./tool.js');

/** .NET et Roslyn de Microsoft (licence MIT), depuis nuget.org. Versions fixes, vérifiées par leur empreinte. */
const NET = '10.0.16', nuget = (id, v) => `https://api.nuget.org/v3-flatcontainer/${id}/${v}/${id}.${v}.nupkg`, W = 'runtimes/browser-wasm/', R = 'tasks/netcore/bincore/';
const PACKAGES = [
  { url: nuget('microsoft.netcore.app.runtime.mono.browser-wasm', NET), size: 24583825, sha256: '9415136ca53af191126c92b09cff3be8bd4085c83126305fa35bd8b4dd2af852', files: unzip,
    to: n => /^runtimes\/browser-wasm\/native\/dotnet(\.native|\.runtime)?\.js$|\/dotnet\.native\.wasm$/.test(n) ? 'native/' + path.posix.basename(n) : n === W + 'native/System.Private.CoreLib.dll' || n.startsWith(W + 'lib/net10.0/') && n.endsWith('.dll') ? 'lib/' + path.posix.basename(n) : /^(LICENSE|THIRD-PARTY-NOTICES)\.TXT$/i.test(n) ? n : null },
  { url: nuget('microsoft.net.compilers.toolset', '5.13.0'), size: 22888592, sha256: '972d6829f790377de74906976fccb1b4bc360c14ea450c0eff8c72d4e0398a6c', files: unzip,
    to: n => n.startsWith(R) && /^(fr\/)?Microsoft\.CodeAnalysis(\.CSharp)?(\.resources)?\.dll$/.test(n.slice(R.length)) ? 'roslyn/' + n.slice(R.length) : null }
];
const SIZE = Math.round(PACKAGES.reduce((a, p) => a + p.size, 0) / 1e6);
const BIN = path.join(__dirname, 'csharp', 'bin'), isCs = r => /\.cs$/i.test(r || '');
/** Fichier du jeu : classes, bibliothèque compilée, lignes et fautes. L'éditeur le fabrique à la demande. */
const CS_DATA = 'scripts/csharp.compiled.json';
const GAME4 = fs.readFileSync(path.join(__dirname, 'csharp', 'Maxy4.cs'), 'utf8');
const SKIP = /^(exports?|types|node_modules|bin|obj|library)$/i;
const ignored = name => name.startsWith('.') || SKIP.test(name);
const isProjectCs = r => r.startsWith('scripts/') && isCs(r) && !r.split('/').some(ignored);

class CsharpCompiler extends Tool {
  constructor(o) { super(o); this.last = Promise.resolve(); }
  get label() { return 'C#'; } get folder() { return 'dotnet-' + NET; } get packages() { return PACKAGES; } get worker() { return 'csharp-worker.mjs'; }
  get proofs() { return ['native/dotnet.native.wasm', 'native/package.json', 'lib/System.Private.CoreLib.dll', 'roslyn/Microsoft.CodeAnalysis.CSharp.dll']; }
  args() { return [this.dir(), BIN.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked')]; }
  finish(dir) { fs.writeFileSync(path.join(dir, 'native', 'package.json'), '{"type":"module"}\n'); }
  /** Fichier du moteur .NET demandé par un jeu : /dotnet/<nom>. Les bibliothèques sont nommées .bin, car des antivirus bloquent les .dll. */
  runtimeFile(name) {
    if (!/^[\w.-]+$/.test(name)) return null; const m = /^(.+)\.bin$/.exec(name);
    return !m ? path.join(this.dir(), 'native', name) : m[1] === 'Maxy' ? path.join(BIN, 'Maxy.dll') : path.join(this.dir(), 'lib', m[1] + '.dll');
  }
  /** Tous les .cs du dossier scripts/ : ils forment une seule bibliothèque. Ailleurs, ce sont souvent des fichiers d'un autre moteur, importés avec des modèles. */
  gather(project) {
    const files = {}, walk = (d, r) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (ignored(e.name)) continue; if (e.isDirectory()) walk(path.join(d, e.name), r + e.name + '/'); else if (isCs(e.name)) files[r + e.name] = fs.readFileSync(path.join(d, e.name), 'utf8').replace(/^\uFEFF/, ''); } };
    try { walk(path.join(project, 'scripts'), 'scripts/'); } catch (e) { if (e.code !== 'ENOENT') throw e; } return Object.fromEntries(Object.entries(files).sort(([a], [b]) => a < b ? -1 : 1));
  }
  async ask(request) {
    request = { ...request, files: { ...request.files, 'Maxy4.cs': GAME4 } };
    const r = await this.run({ request }); if (r.error) { this.stop(); throw new Error('Le compilateur C# a eu un problème : ' + r.error.split('\n')[0]); } return { ms: r.ms, ...JSON.parse(r.result) }; }
  /** Démarre .NET d'avance : la première compilation est la plus longue. */
  warm() { if (this.installed() && !this.proc) this.ask({ files: { 'a.cs': 'class A : Script { public override void Start() { foreach (var x in new List<int> { 1 }) Log("a", x, Me.X); } }' } }).catch(() => { /* sera redit à la compilation */ }); }
  /** Fautes pendant l'écriture. source : texte non enregistré. null : le C# n'est pas installé. */
  async check(project, rel, source) {
    if (!this.installed()) return null; rel = rel.replace(/\\/g, '/'); const files = this.gather(project); if (source != null) files[rel] = source; if (files[rel] == null) throw new Error(`Fichier introuvable : ${rel}`);
    const r = await this.ask({ files, check: true }); return { errors: r.errors, warnings: r.warnings, script: !!r.classes[rel] };
  }
  /** Compile tous les scripts. files : { chemin: texte } à la place du dossier. Un fichier fautif n'empêche pas les autres de marcher : ok dit s'il n'y a aucune faute. */
  compile(project, files) { const p = this.last.catch(() => {}).then(() => this.compile1(files || this.gather(project))); this.last = p; p.catch(() => {}); return p; }
  async compile1(files) {
    const api = this.api || (this.api = crypto.createHash('sha256').update(GAME4).update(fs.readFileSync(path.join(BIN, 'Maxy.dll'))).update(fs.readFileSync(path.join(BIN, 'MaxyCompiler.dll'))).digest('hex'));
    const hash = crypto.createHash('sha256').update(JSON.stringify([NET, PACKAGES[1].sha256, api, files])).digest('hex').slice(0, 32), file = path.join(this.cache, hash + '.json');
    try { return { ...JSON.parse(fs.readFileSync(file, 'utf8')), cached: true }; } catch { /* pas encore compilé */ }
    const first = Object.keys(files)[0] || 'scripts';
    if (!this.installed()) return { ok: false, missing: true, errors: [{ file: first, line: 1, col: 1, message: `le C# n'est pas installé : ouvre ce script dans MaxyEngine et accepte l'installation (${SIZE} Mo à télécharger)` }], warnings: [], classes: {} };
    const r = await this.ask({ files }); r.ok = !r.errors.length; fs.mkdirSync(this.cache, { recursive: true }); fs.writeFileSync(file, JSON.stringify(r)); return r;
  }
  /** Export : ajoute la bibliothèque compilée. Une faute arrête l'export avec sa ligne. */
  async addCompiled(project, files) {
    const list = Object.fromEntries(Object.keys(files).filter(isProjectCs).sort().map(r => [r, files[r].toString('utf8').replace(/^\uFEFF/, '')])); if (!Object.keys(list).length) return files;
    const r = await this.compile(project, list); if (!r.ok) throw new Error(`Script C# ${r.errors[0].file}, ligne ${r.errors[0].line} : ${r.errors[0].message}`);
    const { classes, libs, lines, dll } = r; files[CS_DATA] = Buffer.from(JSON.stringify({ errors: [], classes, libs, lines, dll })); return files;
  }
}
/** Modèle d'un nouveau script. */
function csTemplate(type, name) {
  const C = String(name || 'Script').normalize('NFD').replace(/[^A-Za-z0-9_]/g, '').replace(/^(\d)/, '_$1') || 'MonScript', d3 = type === '3d';
  return `using Maxy;

public class ${C === 'Script' ? 'MonScript' : C} : Script
{
    float vitesse = ${d3 ? '5' : '200'};

    public override void Start()
    {
        Log("Bonjour, je suis ", Me.Name);
    }

    // Appelée à chaque image ; dt = temps écoulé en secondes
    public override void Update(float dt)
    {
${d3 ? '        Me.Move(Axis("horizontal") * vitesse * dt, 0, -Axis("vertical") * vitesse * dt);\n        if (KeyPressed("space")) Me.Jump();' : '        Me.X += Axis("horizontal") * vitesse * dt;\n        Me.Y += Axis("vertical") * vitesse * dt;'}
    }

    public override void OnCollision(GameObject autre)
    {
        Log("Je touche ", autre.Name);
    }
}
`;
}
/** Fonctions, méthodes et propriétés lues dans Maxy.cs, pour la saisie assistée et le guide. */
function csApi() {
  const src = fs.readFileSync(path.join(__dirname, 'csharp', 'Maxy.cs'), 'utf8'), part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const read = t => { const o = new Map(); for (const m of t.matchAll(/^        public (?:static )?(?!override|static|readonly)([\w<>]+) (\w+)(\(([^)]*)\))?/gm)) if (!o.has(m[2])) o.set(m[2], { name: m[2], sig: `${m[1]} ${m[2]}${m[3] || ''}`, args: !!(m[4] || '').trim(), prop: !m[3] }); return [...o.values()]; };
  const more = GAME4.split('\n').filter(s => s.startsWith('        public static '));
  const methods = more.filter(s => s.includes('(this GameObject obj')).join('\n').replace(/this GameObject obj(, )?/g, '');
  const functions = more.filter(s => !s.includes('(this GameObject obj')).join('\n');
  return { methods: read(part('class GameObject', 'struct Var') + '\n' + methods), functions: read(part('// ---------- Le jeu', 'internal static string Join') + '\n' + functions) };
}
module.exports = { CsharpCompiler, csTemplate, csApi, isCs, isProjectCs, CS_DATA, CS_SIZE: SIZE };

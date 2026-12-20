// Banc de mesure de MaxyEngine : lance les vraies scènes dans la vraie version exportée et mesure toujours la même chose (P.measure dans renderer/maxy-perf.js).
//
//   npm run banc                                  Salon, Ruelle et Canyon, 3 essais chacun
//   npm run banc -- Salon Cubes-1500-0            scènes au choix ; Cubes-F-D : F cubes fixes et D cubes qui tombent
//   npm run banc -- --contre=<commit>             compare le code actuel à un commit, en alternant les deux
//   npm run banc -- Canyon+lod+cascades           avec ces réglages de scène
//   npm run banc -- --verifier Salon              souris, ombres et mémoire : rien ne doit changer ni monter (verifier.js)
//
// Autres options : --essais=3 --images=600 --projets=<dossier> --sortie=<fichier.json> --captures=<dossier>
// Ne touche ni à la souris ni au clavier. Ferme les autres jeux avant : le résultat dépend de ce que fait l'ordinateur.
'use strict';
const { app, BrowserWindow, protocol } = require('electron'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), args = process.argv.slice(app.isPackaged ? 1 : 2).filter(a => a !== '.' && path.resolve(a) !== __dirname);
const opt = (name, d) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : d; };
const TRIES = +opt('essais', 3), IMAGES = +opt('images', 600), VERSUS = opt('contre', ''), OUT = opt('sortie', ''), SHOTS = opt('captures', ''), CHECK = args.includes('--verifier');
const PROJECTS = opt('projets', path.join(os.tmpdir(), 'maxy-projets', 'Projets'));
const names = args.filter(a => !a.startsWith('--')), SCENES = names.length ? names : ['Salon', 'Ruelle', 'Canyon'];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maxy-banc-'));
app.setPath('userData', path.join(tmp, 'donnees'));
for (const s of ['force_high_performance_gpu', 'ignore-gpu-blocklist', 'disable-gpu-vsync', 'disable-frame-rate-limit', 'disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'enable-precise-memory-info']) app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('force-device-scale-factor', '1');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

// ---------- Scènes ----------
const object = (id, kind, position, more = {}) => ({ id, name: id, kind, active: true, parent: null, script: '', collider: kind !== 'camera', position, rotation: [0, 0, 0], scale: [1, 1, 1], ...more });
const MESH = { color: '#b08060', roughness: 0.8, metalness: 0, castShadow: true, receiveShadow: true };
const base = () => [object('cam', 'camera', [0, 18, 46], { rotation: [-20, 0, 0], camera: { fov: 60, main: true } }), object('sol', 'cube', [0, -0.5, 0], { scale: [120, 1, 120], mesh: MESH })];
const project = (name, objects, more = {}) => ({ 'project.maxycode': JSON.stringify({ name, type: '3d', mainScene: 'scenes/Main.scene' }), 'scenes/Main.scene': JSON.stringify({ environment: {}, objects }), ...more });
function cubes(name, fixed, falling) {
  const o = base(), n = Math.ceil(Math.sqrt(fixed));
  for (let i = 0; i < fixed; i++) o.push(object('c' + i, 'cube', [(i % n - n / 2) * 2.2, 0.5, (Math.floor(i / n) - n / 2) * 2.2], { mesh: MESH }));
  for (let i = 0; i < falling; i++) o.push(object('d' + i, 'cube', [(i % 10 - 5) * 2.2, 3 + Math.floor(i / 10) * 1.5, 0], { mesh: MESH, rigidbody: { enabled: true, gravity: 1, bounce: 0.3 } }));
  return project(name, o);
}
/** Un cube par langage, qui fait le même calcul à chaque image. */
function languages(name) {
  const ext = { MaxyCode: 'mc', JavaScript: 'js', Python: 'py', Rattle: 'rt' };
  return project(name, [...base(), ...Object.entries(ext).map(([l, e], i) => object(l, 'cube', [i * 6 - 9, 2, 20], { scale: [3, 3, 3], script: `scripts/${l}.${e}`, mesh: MESH }))], {
    'scripts/MaxyCode.mc': 'when app run\nforever\n    repeat (200)\n        change [n v] by (1)\n    end\n    rotate by x: (0) y: (2) z: (0) degrees\nend\n',
    'scripts/JavaScript.js': 'export default class J extends Maxy.Script {\n  update(dt) { let n = 0; for (let i = 0; i < 20000; i++) n += Math.sin(i); this.n = n; this.rotation.y += 60 * dt; }\n}\n',
    'scripts/Python.py': 'from maxycode import Script, maxy\n\nclass P(Script):\n    def update(self, dt):\n        n = 0\n        for i in range(2000):\n            n += i\n        self.rotation.y += 60 * dt\n',
    'scripts/Rattle.rt': '#![dialect(Rust)]\nuse maxy::*;\n#[derive(Default)]\nstruct R { n: f32 }\nimpl Script for R {\n    fn update(&mut self, me: &mut Object, dt: f32) {\n        let mut n = 0.0;\n        for i in 0..20000 { n += i as f32; }\n        self.n = n;\n        me.set_rotation(0.0, self.n % 360.0, 0.0);\n    }\n}\n'
  });
}
/** « Canyon+lod+cascades » : la scène, avec ces réglages activés. */
function sceneFiles(full) {
  const [name, ...on] = full.split('+'), files = baseFiles(name); if (!on.length) return files;
  const main = JSON.parse(files['project.maxycode']).mainScene || 'scenes/Main.scene', s = JSON.parse(files[main]), e = s.environment = s.environment || {};
  if (on.includes('lod')) e.lod = true;
  if (on.includes('rapier')) e.physics = 'rapier';
  if (on.includes('cascades')) e.sun = { direction: [-0.5, -1, -0.3], color: '#ffffff', intensity: 1.5, shadows: true, ...e.sun, cascades: true };
  files[main] = Buffer.from(JSON.stringify(s)); return files;
}
function baseFiles(name) {
  let files; const c = /^Cubes-(\d+)-(\d+)$/.exec(name);
  if (c) files = cubes(name, +c[1], +c[2]);
  else if (name === 'Langages') files = languages(name);
  else if (name === 'Plage') files = { ...require(path.join(ROOT, 'templates.js')).build('3d', 'plage').files };
  else {
    const dir = path.join(PROJECTS, name), out = {};
    if (!fs.existsSync(path.join(dir, 'project.maxycode'))) throw new Error(`Projet « ${name} » introuvable dans ${PROJECTS}. Crée-le dans MaxyEngine (plugin « Projets réalistes »), puis indique son dossier parent avec --projets=…`);
    const walk = (d, r) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name), r + e.name + '/') : (out[r + e.name] = fs.readFileSync(path.join(d, e.name))); };
    walk(dir, ''); return out;
  }
  if (!files['project.maxycode']) files['project.maxycode'] = JSON.stringify({ name, type: '3d', mainScene: 'scenes/Main.scene' });
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v)]));
}

// ---------- Versions du moteur ----------
const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 30 });
const versions = [{ id: 'actuel', root: ROOT }];
if (VERSUS) {
  const rev = git('rev-parse', '--short', VERSUS + '^{commit}').toString().trim(), dir = path.join(tmp, 'contre'); fs.mkdirSync(dir);
  const prefix = git('rev-parse', '--show-prefix').toString().trim(), tar = path.join(tmp, 'contre.tar');
  execFileSync('git', ['archive', '--format=tar', '-o', tar, `${rev}:${prefix}`, 'renderer', 'engine', 'export', 'vendor'], { cwd: path.join(ROOT, path.relative(path.join('/', prefix), '/') || '.') });
  execFileSync('tar', ['-xf', 'contre.tar', '-C', 'contre'], { cwd: tmp });
  versions.unshift({ id: rev, root: dir });
}
const PERF = fs.readFileSync(path.join(ROOT, 'renderer', 'maxy-perf.js'));   // le même chronomètre pour toutes les versions
function site(root, files, name) {
  const { buildWww } = require(path.join(root, 'export', 'stores', 'www.js')), own = f => (fs.existsSync(path.join(root, 'node_modules', f)) ? root : ROOT);
  const www = buildWww({ root, ui: path.join(root, 'renderer'), three: path.join(own('three'), 'node_modules', 'three'), pyodide: path.join(own('pyodide'), 'node_modules', 'pyodide') }, files, { name, type: '3d' });
  www['banc/maxy-perf.js'] = PERF;
  www['moteur.html'] = Buffer.from(String(www['moteur.html']).replace('<head>', '<head><script src="/banc/maxy-perf.js"></script>'));
  return www;
}

// ---------- Cœurs du processeur ----------
// Les processeurs récents ont des cœurs rapides et des cœurs lents : Windows passe une fenêtre en arrière-plan de l'un à l'autre, et deux essais
// identiques peuvent alors différer du simple au triple. Le banc reste sur les cœurs rapides, en priorité haute (ses propres processus seulement).
const powershell = code => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', code], { encoding: 'utf8', windowsHide: true }).trim();
let fast = null;
function fastCores() {
  if (process.platform !== 'win32') return '';
  try {
    return powershell(`Add-Type -Namespace M -Name C -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool GetSystemCpuSetInformation(System.IntPtr b, int n, out int r, System.IntPtr p, int f);'
$n = 0; [void][M.C]::GetSystemCpuSetInformation([IntPtr]::Zero, 0, [ref]$n, [IntPtr]::Zero, 0); $b = [Runtime.InteropServices.Marshal]::AllocHGlobal($n); [void][M.C]::GetSystemCpuSetInformation($b, $n, [ref]$n, [IntPtr]::Zero, 0)
$l = for ($i = 0; $i -lt $n; $i += [Runtime.InteropServices.Marshal]::ReadInt32($b, $i)) { [pscustomobject]@{ g = [Runtime.InteropServices.Marshal]::ReadInt16($b, $i + 12); p = [Runtime.InteropServices.Marshal]::ReadByte($b, $i + 14); e = [Runtime.InteropServices.Marshal]::ReadByte($b, $i + 18) } }
$max = ($l | Measure-Object e -Maximum).Maximum; $m = [long]0; $l | Where-Object { $_.e -eq $max -and $_.g -eq 0 -and $_.p -lt 63 } | ForEach-Object { $m = $m -bor ([long]1 -shl $_.p) }; $m`);
  } catch { return ''; }
}
function steady(pids) {
  for (const p of pids) try { os.setPriority(p, os.constants.priority.PRIORITY_HIGH); } catch { /* droits insuffisants : la mesure continue */ }
  if (fast === null) fast = /^\d+$/.test(fast = fastCores()) && +fast > 0 ? fast : '';
  // Cœurs rapides, et pas de mode économie d'énergie (Windows l'applique aux fenêtres en arrière-plan)
  if (fast) try {
    powershell(`Add-Type -Namespace M -Name P -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool SetProcessInformation(System.IntPtr h, int c, int[] i, int n);'
foreach ($i in ${pids.join(',')}) { $q = Get-Process -Id $i; $q.ProcessorAffinity = [IntPtr][long]${fast}; [void][M.P]::SetProcessInformation($q.Handle, 4, [int[]](1, 1, 0), 12) }`);
  } catch { /* idem */ }
}

// ---------- Mesure ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const wait = ms => new Promise(r => setTimeout(r, ms)), median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
let www = null;
async function run(root, name, files, shot, version) {
  www = site(root, files, name);
  const win = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, frame: false, show: false, focusable: false, webPreferences: { backgroundThrottling: false } }), errors = [];
  win.webContents.on('console-message', (_e, level, text) => { if (level >= 3) errors.push(text.slice(0, 300)); });
  win.setContentSize(1920, 1080); win.setIgnoreMouseEvents(true); win.showInactive();
  try {
    const t0 = Date.now(); await win.loadURL('app://jeu/jouer.html');
    const ev = code => win.webContents.executeJavaScript(`(async () => { const f = document.querySelector('iframe'), w = f && f.contentWindow; ${code} })()`);
    const until = async (code, what, ms = 90000) => { const end = Date.now() + ms; while (!(await ev(code).catch(() => false))) { if (Date.now() > end) throw new Error(`${name} : ${what}. ${errors.join(' | ')}`); await wait(100); } };
    await until('return !!(w && w.__maxyPerf && w.__sc3d && w.__sc3d.running && w.__sc3d.world)', 'le jeu ne démarre pas');
    const load = Date.now() - t0;
    // Prêt quand plus aucune texture, géométrie ni shader n'arrive pendant 2 s
    let last = '', same = 0;
    while (same < 8) { const k = await ev('const i = w.__sc3d.renderer.info; return [i.programs.length, i.memory.textures, i.memory.geometries, w.__sc3d.lod && w.__sc3d.world.env.lod ? (await w.eval("import(\'/studio/sc3d-lod.js\')")).lodReady() || Math.random() : 0].join()'); same = k === last ? same + 1 : 0; last = k; await wait(250); }
    steady(app.getAppMetrics().map(p => p.pid));
    if (CHECK) { const r = await require('./verifier.js')({ ev, until, wait, name, version }); if (errors.length) r.problems.push(...new Set(errors)); return r; }
    const r = await ev(`return w.__maxyPerf.measure({ images: ${IMAGES} })`);
    r.load = load; r.errors = errors; r.ram = app.getAppMetrics().reduce((n, p) => n + p.memory.workingSetSize, 0) / 1024;
    if (shot) { await wait(300); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, shot + '.png'), (await win.webContents.capturePage()).toPNG()); }
    return r;
  } finally { win.destroy(); }
}
const fr = (v, d = 1) => (v == null ? '-' : v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
/** Médiane des essais, et écart entre le plus petit et le plus grand en % de la médiane. */
function merge(list) {
  const pick = f => { const v = list.map(f); if (v.some(x => x == null)) return null; const m = median(v); return { v: m, spread: m ? (Math.max(...v) - Math.min(...v)) / m * 100 : 0, all: v }; };
  const cpu = {}; for (const k of new Set(list.flatMap(r => Object.keys(r.cpu)))) cpu[k] = pick(r => r.cpu[k] || 0);
  return { fps: pick(r => r.fps), low1: pick(r => r.low1), ms: pick(r => r.ms), cpuMedian: pick(r => r.cpuMedian), cpuTotal: pick(r => r.cpuTotal), cpu, gpu: pick(r => r.gpu), calls: pick(r => r.calls), triangles: pick(r => r.triangles), vram: pick(r => r.inventory.vram / 1048576), materials: pick(r => r.inventory.materials), ram: pick(r => r.ram), load: pick(r => r.load), cost: pick(r => r.cost) };
}
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  protocol.handle('app', q => { const p = decodeURIComponent(new URL(q.url).pathname).slice(1) || 'jouer.html', d = www[p]; return d ? new Response(d, { headers: { 'content-type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' } }) : new Response('', { status: 404 }); });
  const all = {}, checks = []; let card = '', size = '', failed = false;
  for (const name of SCENES) {
    const files = sceneFiles(name), got = Object.fromEntries(versions.map(v => [v.id, []]));
    if (CHECK) { for (const v of versions) { const r = await run(v.root, name, files, '', v.id); checks.push(r); console.log(JSON.stringify({ ...r, shadows: r.shadows && [r.shadows.length + ' essais', `regroupés ${r.shadows[1].grouped} en ${r.shadows[1].groups}`, ...r.shadows.filter(x => x.diff).map(x => `${x.what} ${x.diff}/${x.noise}`)], memory: r.memory.map(m => `${m.geometries}/${m.textures}/${Math.round(m.mb)}`).join(' '), problems: r.problems.slice(0, 4) })); if (v.id === 'actuel' && r.problems.length) failed = true; } continue; }
    for (let i = 0; i < TRIES; i++) for (const v of i % 2 ? versions.slice().reverse() : versions) {
      const r = await run(v.root, name, files, SHOTS && !i ? `${name}-${v.id}` : ''); got[v.id].push(r); card = r.renderer; size = r.size.join(' x ');
      if (r.errors.length) { failed = true; console.log(`  ERREURS ${name} ${v.id} : ${[...new Set(r.errors)].join(' | ')}`); }
      console.log(`  ${name} ${v.id} essai ${i + 1} : ${fr(r.fps, 0)} FPS, processeur ${fr(r.cpuMedian, 2)} ms, carte ${fr(r.gpu, 2)} ms, coût corrigé ${fr(r.cost, 1)} (${Object.entries(r.cpu).map(([k, v]) => `${k} ${fr(v, 2)}`).join(', ')})`);
    }
    all[name] = Object.fromEntries(versions.map(v => [v.id, merge(got[v.id])]));
  }
  if (CHECK) { if (OUT) fs.writeFileSync(OUT, JSON.stringify(checks, null, 1) + '\n'); console.log(failed ? '\nDes différences ont été trouvées.' : '\nTout est identique.'); return finish(failed ? 1 : 0); }
  console.log(`\nCœurs utilisés : ${fast ? '0x' + BigInt(fast).toString(16) : 'tous'}`);
  console.log(`${card}\n${os.cpus()[0].model.trim()}, ${size}, ${IMAGES} images, ${TRIES} essais (médiane, écart entre essais)\n`);
  console.log('| Scène | Version | FPS | 1 % low | Processeur | Coût corrigé | Carte graphique | Draw calls | Triangles | VRAM estimée | Chargement |\n|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [name, by] of Object.entries(all)) for (const [id, m] of Object.entries(by)) console.log(`| ${name} | ${id} | ${fr(m.fps.v, 0)} (${fr(m.fps.spread, 0)} %) | ${fr(m.low1.v, 0)} | ${fr(m.cpuMedian.v, 2)} ms (${fr(m.cpuMedian.spread, 0)} %) | ${fr(m.cost.v, 1)} (${fr(m.cost.spread, 0)} %) | ${m.gpu ? `${fr(m.gpu.v, 2)} ms (${fr(m.gpu.spread, 0)} %)` : 'indisponible'} | ${fr(m.calls.v, 0)} | ${fr(m.triangles.v, 0)} | ${fr(m.vram.v, 0)} Mo | ${fr(m.load.v / 1000)} s |`);
  console.log('\nCoût corrigé : temps processeur du jeu divisé par celui d\'un calcul étalon fait au même moment (100 = autant). À comparer d\'une version à l\'autre ; les FPS et les millisecondes changent avec la vitesse du processeur.');
  console.log('\n| Scène | Version | Partage du processeur, en ms par image |\n|---|---|---|');
  for (const [name, by] of Object.entries(all)) for (const [id, m] of Object.entries(by)) console.log(`| ${name} | ${id} | ${Object.entries(m.cpu).map(([k, c]) => `${k} ${fr(c.v, 2)}`).join(', ')} |`);
  if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ date: new Date().toISOString(), version: require(path.join(ROOT, 'package.json')).version, carte: card, processeur: os.cpus()[0].model.trim(), taille: size, images: IMAGES, essais: TRIES, scenes: all }, null, 1) + '\n'); }
  finish(failed ? 1 : 0);
}).catch(e => { console.log('ÉCHEC : ' + (e.stack || e)); finish(1); });
function finish(code) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* fichiers encore ouverts : dossier temporaire */ } app.exit(code); }

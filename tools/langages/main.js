// Le même test pour tous les langages, en 2D et en 3D, dans le vrai moteur :
//   npx electron tools/langages                 tous les tests
// Chaque objet compte ses moments de vie (lancement, image, pas fixe, collision, message, clic, destruction) ; tous doivent donner pareil.
// C++ : il faut Clang (27 Mo). MAXY_TOOLS=<dossier des outils>, par défaut celui de MaxyEngine ; sans lui, ces essais sont sautés et c'est dit.
// Puis un jeu dont les scripts ont une boucle sans fin, une erreur ou un crash : les autres doivent continuer.
const { app, BrowserWindow, protocol } = require('electron'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..', '..'), { guardLoops } = require(path.join(ROOT, 'maxy-guard.js'));
app.setPath('userData', path.join(os.tmpdir(), 'maxy-langages'));
for (const s of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows']) app.commandLine.appendSwitch(s);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const L = require('./scripts.js'), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
let ok = 0, bad = 0; const check = (n, good, more = '') => { good ? ok++ : bad++; console.log(`${good ? 'ok  ' : 'RATÉ'} ${n}${more ? ' : ' + more : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { CppCompiler, isCpp } = require(path.join(ROOT, 'compilers', 'cpp.js')), cpp = new CppCompiler({ tools: process.env.MAXY_TOOLS || path.join(app.getPath('appData'), require(path.join(ROOT, 'package.json')).name, 'outils'), cache: path.join(os.tmpdir(), 'maxy-langages', 'cpp') });
if (!cpp.installed()) { console.log('C++ non testé : Clang est absent de ' + cpp.dir()); delete L.life.cpp; delete L.crash.cpp; }
const { CsharpCompiler, isCs } = require(path.join(ROOT, 'compilers', 'csharp.js')), cs = new CsharpCompiler({ tools: cpp.tools, cache: path.join(os.tmpdir(), 'maxy-langages', 'cs') });
if (!cs.installed()) { console.log('C# non testé : .NET est absent de ' + cs.dir()); delete L.life.cs; delete L.crash.cs; }
let www = {}, refused = {};

async function play(files, type, code, until, limit = 40000) {
  const { buildWww } = require(path.join(ROOT, 'export', 'stores', 'www.js')), ctx = { root: ROOT, ui: path.join(ROOT, 'renderer'), three: path.join(ROOT, 'node_modules', 'three'), pyodide: path.join(ROOT, 'node_modules', 'pyodide'), dotnet: n => cs.runtimeFile(n) };
  const proj = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v)])); refused = {};
  const src = path.join(os.tmpdir(), 'maxy-langages', 'projet');
  for (const rel of Object.keys(files).filter(isCpp)) { const r = await cpp.compile(src, rel, files[rel]); if (r.ok) proj[rel + '.wasm'] = r.wasm; else { refused['jeux-cache/jeu/' + rel + '.wasm'] = JSON.stringify(r.errors); delete proj[rel]; } }
  const list = Object.fromEntries(Object.entries(files).filter(([k]) => isCs(k))); if (Object.keys(list).length) { const r = await cs.compile('', list); proj['scripts/csharp.compiled.json'] = Buffer.from(JSON.stringify(r)); }
  www = buildWww(ctx, proj, { name: 'Langages', type });
  for (const k in www) if (/^jeux-cache\/jeu\/.*\.js$/.test(k)) www[k] = Buffer.from(guardLoops(www[k].toString('utf8')));      // comme dans l'éditeur
  const w = new BrowserWindow({ width: 640, height: 480, show: false, focusable: false, webPreferences: { backgroundThrottling: false } }), err = [];
  w.webContents.on('console-message', (_e, l, m) => { if (l >= 3) err.push(m); });
  w.showInactive(); await w.loadURL('app://jeu/jouer.html');
  const ev = c => w.webContents.executeJavaScript(`(async()=>{const f=document.querySelector('iframe'),g=f&&f.contentWindow,rt=g&&g.__maxyPlus&&g.__maxyPlus.runtime;if(!rt||!g.Maxy&&${!/ /.test(code)})return null;
    if(!g.__journal){g.__journal=[];rt.on('SC_PRINT',p=>g.__journal.push((p.level||'log')+' '+p.text));}
    const V={};for(const v of Object.values(rt.getTargetForStage().variables))V[v.name]=v.value;${c}})()`).catch(e => ({ erreur: String(e) }));
  const t = Date.now(); let r = null; while (Date.now() - t < limit && !(r = await ev(until))) await sleep(150);
  const out = r && await ev(code); w.destroy(); return { out, err, ready: !!r };
}

async function sameLife(name, type, physics) {
  const langs = Object.keys(L.life), p = L.project(type, physics, langs);
  // le jeu met lui-même « fini » à 1 ; on arrête ensuite la partie pour les destructions en 2D
  const { out, err, ready } = await play(p, type, `const a={...V};if('${type}'==='2d'){rt.stopAll();for(const v of Object.values(rt.getTargetForStage().variables))a[v.name]=v.value;}return {V:a,J:g.__journal};`, 'return V.fini==1');
  if (!ready) { check(name + ' : le jeu se lance', false, JSON.stringify(err).slice(0, 600)); return; }
  const V = out.V, want = { lancement: 1, collision: 1, avec: type === '3d' ? 'Sol' : 'Mur', message: 1, clic: 1, detruit: 1 };
  for (const l of langs) {
    const got = Object.fromEntries(Object.keys(want).map(k => [k, V[l + '_' + k]])), miss = Object.keys(want).filter(k => String(got[k]) !== String(want[k]) && !(type === '2d' && l === 'mc' && k === 'detruit'));
    check(`${name}, ${l}`, !miss.length && V[l + '_image'] > 20, miss.length ? miss.map(k => `${k} = ${got[k]} au lieu de ${want[k]}`).join(', ') : `images ${V[l + '_image']}, pas fixes ${V[l + '_fixe']}`);
  }
  const f = langs.filter(l => l !== 'mc').map(l => +V[l + '_fixe']);      /* MaxyCode part avant les autres, qui attendent le chargement de Python */ check(`${name} : même nombre de pas fixes partout`, Math.max(...f) === Math.min(...f) && f[0] > 60 && +V.mc_fixe >= f[0], `${f.join(' ')} (mc ${V.mc_fixe})`);
  const bad = [...out.J.filter(x => x.startsWith('error')), ...err]; check(`${name} : aucune erreur`, !bad.length, bad.slice(0, 4).join(' | '));
}

async function crashes() {
  const langs = Object.keys(L.crash), p = L.crashProject(langs), n = langs.reduce((a, l) => a + Object.keys(L.crash[l]).length, 0);
  const { out, err, ready } = await play(p, '3d', 'const J=g.__journal.slice();const a=V.vivant;await new Promise(r=>setTimeout(r,500));return {J,a,b:rt.getTargetForStage().lookupVariableByNameAndType("vivant","").value};', `return g.__journal.filter(x=>x.startsWith('error')).length>=${n}`, 90000);
  if (!ready) console.log('   journal incomplet', JSON.stringify(err).slice(0, 500));
  const J = (out || (await 0) || { J: [] }).J;
  for (const l of langs) for (const [k, c] of Object.entries(L.crash[l])) { const m = J.find(x => x.includes(`${l}_${k}.`)); check(`${l}, ${c.name}`, !!m && new RegExp('ligne ' + c.line + '\\b').test(m) && c.says.test(m), m || 'aucun message'); }
  check('les autres scripts continuent', !!out && out.b > out.a, out && `${out.a} → ${out.b}`);
}

/** Modèle « Six langages » relancé trois fois : rien avant start(), une seule mise à jour par image, et le relais repart. */
async function relaunch() {
  const t = require(path.join(ROOT, 'templates.js')).build('3d', 'langages').files, sc = JSON.parse(t['scenes/Main.scene']), drop = ['cpp', 'cs'].filter(l => !L.life[l]);
  if (drop.length) { console.log('relance non testée : il faut C++ et C#'); return; }
  sc.objects.unshift({ ...sc.objects.find(o => o.name === 'JavaScript'), id: 'compteur', name: 'Compteur', position: [0, 9, 0], script: 'scripts/Compteur.js' });
  const files = { ...t, 'project.maxycode': JSON.stringify({ format: 'scratchcode', version: 2, engine: '1.2', name: 'Langages', type: '3d', mainScene: 'scenes/Main.scene', settings: { title: 'Langages' } }), 'scenes/Main.scene': JSON.stringify(sc),
    'scripts/Compteur.js': `const v = Maxy.vars, tot = n => { v.trop_tot = (v.trop_tot || '') + n + ' '; };
export default class Compteur extends Maxy.Script {
  start() { this.pret = true; v.maj = 0; }
  update() { if (!this.pret) return tot('update'); v.maj++; }
  onMessage(m) { if (!this.pret) tot('message'); if (m === 'bonjour') v.bonjour = (+v.bonjour || 0) + 1; }
}
` };
  const { out, err, ready } = await play(files, '3d', `const S=g.Maxy.vars,wait=async f=>{const t=Date.now();while(!f()){if(Date.now()-t>30000)return false;await new Promise(r=>setTimeout(r,50));}return true;};let tours=0;
    for(let i=0;i<3;i++){rt.stopAll();S.bonjour=0;rt.greenFlag();rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'rien'});await new Promise(r=>setTimeout(r,60));S.tours=0;if(await wait(()=>+S.tours>=1))tours++;}
    let n=0;const compte=()=>{n++;g.requestAnimationFrame(compte);};await new Promise(r=>g.requestAnimationFrame(r));const b0=+S.maj;g.requestAnimationFrame(compte);await wait(()=>n>=40);return {tours,tot:S.trop_tot||'',n,maj:+S.maj-b0,J:g.__journal};`, 'return +V.tours>=1', 90000);
  if (!ready || !out || out.erreur) { check('relance', false, JSON.stringify([out, err]).slice(0, 500)); return; }
  check('relancé trois fois, le relais repart', out.tours === 3, `${out.tours} sur 3`); check('rien avant start()', !out.tot, out.tot.slice(0, 80)); check('une mise à jour par image après trois relances', Math.abs(out.maj - out.n) <= 2, `${out.maj} pour ${out.n} images`);
  const bad = [...out.J.filter(x => x.startsWith('error')), ...err]; check('relance : aucune erreur', !bad.length, bad.slice(0, 3).join(' | '));
}

app.whenReady().then(async () => {
  protocol.handle('app', q => { const p = decodeURIComponent(new URL(q.url).pathname).slice(1), d = www[p]; return refused[p] ? new Response(refused[p], { status: 422 }) : d ? new Response(d, { headers: { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' } }) : new Response('', { status: 404 }); });
  app.on('window-all-closed', () => { /* la fenêtre suivante arrive */ });
  const only = process.argv.find(a => a.startsWith('--seul=')), do1 = k => !only || only.includes(k);
  try {
    if (do1('3d')) await sameLife('3D classique', '3d', '');
    if (do1('rapier')) await sameLife('3D Rapier', '3d', 'rapier');
    if (do1('2d')) await sameLife('2D', '2d', '');
    if (do1('relance')) await relaunch();
    if (do1('crash')) await crashes();
  } catch (e) { check('essai', false, e.stack); }
  console.log(`${ok} réussis, ${bad} ratés`); cpp.stop(); cs.stop(); app.exit(bad ? 1 : 0);
});

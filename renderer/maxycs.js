// Scripts C# : .NET en WebAssembly exécute la bibliothèque compilée (compilers/csharp.js), reliée au jeu par compilers/csharp/Maxy.cs.
// .NET ne démarre qu'une fois par page ; il est chargé seulement si le jeu a un script C#.
// Ce fichier ne dépend pas de la page : tools/test-csharp.mjs l'essaie dans Node.
import { gameBridge } from './maxywasm.js';

// Maxy4.cs emploie un préfixe réservé du canal de lecture. Aucune variable de scène n'est créée.
export function readGameText(game, key) {
  if (!key.startsWith('\u0001maxy4:')) return String(game.maxy.vars[key] ?? '');
  let i = 7;
  const number = () => { const end = key.indexOf(':', i), n = Number(key.slice(i, end)); i = end + 1; return n; };
  const field = () => { const n = number(), s = key.slice(i, i + n); i += n; return s; };
  const op = number(), x = number(), y = number(), z = number(), h = number(), name = field();
  return String(game.b.command(op, name ? game.maxy.find(name) : null, field(), field(), x, y, z, h, field(), field()));
}

const ABI = 1, HOOKS = ['start', 'update', 'fixedUpdate', 'onCollision', 'onMessage', 'onClick', 'onDestroy'];
let host = null, game = null, boots = 0;      // host : .NET démarré ; game : la partie en cours, que les appels du C# utilisent

const now = () => { if (!game) throw new Error('le jeu est arrêté'); return game; };
const imports = {
  get: (i, p) => now().b.get(i, p), set: (i, p, v) => now().b.set(i, p, v), call: (i, a, x, y, z) => now().b.call(i, a, x, y, z), withText: (i, a, t, n) => now().b.withText(i, a, t, n),
  tile: (a, n, x, y, z, u, v) => now().b.tile(a, n, x, y, z, u, v), light: (a, n, t, x, y, r) => now().b.light(a, n, t, x, y, r),
  name: i => String(now().b.object(i).name), world: k => now().b.world(k), log: (l, t) => now().say(t, l === 2 ? 'error' : l === 1 ? 'warn' : 'log'), stuck: () => now().stuck(),
  find: n => now().b.idOf(now().maxy.find(n)), key: (k, once) => !!(once ? now().maxy.keyPressed(k) : now().maxy.key(k)), height: (w, x, z) => { const h = now().b.height(w, x, z); return h == null ? NaN : h; },
  varGet: k => now().b.num(now().maxy.vars[k]), varSet: (k, v) => { now().maxy.vars[k] = v; }, varText: k => readGameText(now(), k), varSetText: (k, v) => { now().maxy.vars[k] = v; },
  later: () => { const g = now(); setTimeout(() => g.pump()); },
  send: m => now().maxy.send(m), goToScene: n => now().maxy.goToScene(n), uiText: (n, v) => { now().maxy.ui(n).text = v; }, uiValue: (n, v) => { now().maxy.ui(n).value = v; }, uiShow: (n, on) => { const u = now().maxy.ui(n); on ? u.show() : u.hide(); }
};

/** Démarre .NET. base : adresse du dossier dotnet/ ; libs : bibliothèques utiles au jeu ; read(url) : octets d'un fichier. */
async function boot(base, libs, read) {
  const turn = boots++ ? '?' + boots : '';      // .NET s'était arrêté : une nouvelle adresse en donne un tout neuf
  const { dotnet } = await import(base + 'dotnet.js' + turn), asset = f => ({ name: f, virtualPath: f, buffer: read(base + f.replace(/\.dll$/, '.bin')) }), core = 'System.Private.CoreLib';
  const api = await dotnet.withConfig({
    mainAssemblyName: 'Maxy.dll', globalizationMode: 'invariant', disableIntegrityCheck: true, debugLevel: 0,
    runtimeConfig: { runtimeOptions: { configProperties: { 'System.Globalization.Invariant': true } } },
    resources: {
      jsModuleNative: [{ name: 'dotnet.native.js', resolvedUrl: base + 'dotnet.native.js' + turn }], jsModuleRuntime: [{ name: 'dotnet.runtime.js', resolvedUrl: base + 'dotnet.runtime.js' + turn }],
      wasmNative: [asset('dotnet.native.wasm')], coreAssembly: [asset(core + '.dll')], assembly: libs.filter(l => l !== core).map(l => asset(l + '.dll'))
    }
  }).create();
  api.setModuleImports('maxy', imports);
  const H = (await api.getAssemblyExports('Maxy.dll')).Maxy.Host;
  if (H.Version() !== ABI) throw new Error(`la bibliothèque C# de ce jeu vient d'une autre version du moteur (interface ${H.Version()}, il faut ${ABI})`);
  return { H, libs: new Set(libs) };
}
const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
/** Méthode et position dans le code compilé → { file, line } ; la table vient de la compilation. */
export function lineOf(lines, method, offset) {
  const t = lines && lines.at[method]; if (!t) return null; let k = 0;
  for (let i = 3; i < t.length && t[i] <= offset; i += 3) k = i;
  return { file: lines.files[t[k + 1]], line: t[k + 2] };
}
const fault = message => Object.assign(new Error(message), { wasm: true, line: 0 });
/** « méthode+position,…|message » → erreur avec sa ligne. */
function friendly(t, lines, rel) {
  const cut = t.indexOf('|'), e = fault(t.slice(cut + 1).replace(/^Error: /, ''));
  for (const f of t.slice(0, cut).split(',')) { const [m, o] = f.split('+'), at = lineOf(lines, m, +o); if (!at) continue; if (at.file === rel) e.line = at.line; else e.message += ` (${at.file}, ligne ${at.line})`; break; }
  return e;
}

/**
 * data : réponse du compilateur { classes, libs, dll, lines } ; maxy : API Maxy ; stuck() : vrai si un script bloque la page.
 * wake() : un script commence ; late(erreur) : erreur arrivée après un « await ».
 * Renvoie { create({ rel, me, say, late }) } : create donne un script avec les mêmes méthodes que JavaScript (start, update, onCollision…).
 */
export async function csharpGame({ data, base, maxy, stuck, wake = () => {}, read = async u => { const r = await fetch(u); if (!r.ok) throw new Error('fichier absent : ' + u.split('/').pop()); return r.arrayBuffer(); } }) {
  if (!host) host = boot(base, data.libs, read).catch(e => { host = null; throw e; });
  const { H, libs } = await host;
  const more = data.libs.filter(l => !libs.has(l)); if (more.length) throw new Error(`relance le jeu : il manque ${more.join(', ')}`);
  const g = game = { maxy, stuck, say: () => {}, b: null, dead: '' }; const scripts = new Map();
  g.pump = () => { let id; if (g === game && !g.dead) while ((id = H.Next())) { wake(); scripts.get(id)(); } };
  g.b = gameBridge({ maxy, say: (t, l) => g.say(t, l) });
  const bad = H.Load(bytes(data.dll)); if (bad) throw friendly(bad, data.lines);
  return {
    create({ rel, me, say, late = e => say(e.message, 'error') }) {
      const type = data.classes[rel]; if (!type) throw new Error('aucune classe de ce fichier n\'hérite de Script : écris public class NomDuScript : Script { … }');
      /** Appelle .NET au nom de ce script. Si .NET lui-même s'est arrêté, tous les scripts C# sont perdus, mais pas le jeu. */
      const enter = f => {
        if (g !== game) return null; if (g.dead) throw fault(g.dead); const last = g.say; g.say = say;
        try { return f(); } catch (e) { host = null; g.dead = 'le moteur C# s\'est arrêté, souvent à cause d\'une lambda qui s\'appelle elle-même sans fin (' + String(e && e.message || e).split('\n')[0].slice(0, 200) + '). Relance le jeu'; throw fault(g.dead); } finally { g.say = last; }
      };
      const r = enter(() => H.Create(type, g.b.idOf(me))); if (r[0] === '!') throw friendly(r.slice(1), data.lines, rel);
      const [id, bits] = r.split(' ').map(Number), script = {};
      HOOKS.forEach((h, i) => { if (bits >> i & 1) script[h] = v => { const t = enter(() => H.Run(id, i, i === 3 ? g.b.idOf(v) : i === 1 || i === 2 ? v : 0, i === 4 ? String(v) : null)); if (t) throw friendly(t, data.lines, rel); }; });
      scripts.set(id, () => { try { const t = enter(() => H.Pump()); if (t) late(friendly(t, data.lines, rel)); } catch (e) { late(e); } });
      script.__free = () => { if (g === game && !g.dead) H.Free(id); };
      return script;
    }
  };
}

// Jeu de bureau (Windows, Linux) : le moteur Electron + le jeu, sous forme de liste de fichiers. Sert au dossier, au MSIX, au .deb et à Steam.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { zipEntries } = require('./zip'), { ico } = require('./png'), { LANCEUR } = require('./linux');
const MOTEURS = require('./moteurs.json');

/** Archive officielle d'Electron pour un autre système, gardée après le premier téléchargement et contrôlée par son empreinte. */
async function moteur(ctx, key, send) {
  const name = `electron-v${MOTEURS.electron}-${key}.zip`, file = path.join(ctx.cache, name), ok = b => crypto.createHash('sha256').update(b).digest('hex') === MOTEURS[key];
  for (const f of [file, ...(ctx.autres || []).map(d => path.join(d, name))]) if (fs.existsSync(f)) { const b = fs.readFileSync(f); if (ok(b)) return b; }
  const label = key.startsWith('linux') ? 'Linux' : 'Windows';
  send(`Téléchargement du moteur ${label} (une seule fois)…`, 5);
  const r = await ctx.fetch(`https://github.com/electron/electron/releases/download/v${MOTEURS.electron}/${name}`);
  if (!r.ok) throw new Error(`Le moteur ${label} n'a pas pu être téléchargé (${r.status}). Vérifie ta connexion à Internet.`);
  const total = +r.headers.get('content-length') || 0, parts = []; let n = 0, last = 0;
  for await (const c of r.body) { parts.push(Buffer.from(c)); n += c.length; const p = total ? Math.floor(n / total * 30) : 0; if (p > last) { last = p; send(`Téléchargement du moteur ${label} : ${Math.round(n / 1e6)} Mo sur ${Math.round(total / 1e6)} Mo`, 5 + p); } }
  const b = Buffer.concat(parts); if (!ok(b)) throw new Error('Le moteur téléchargé est abîmé. Relance l\'export.');
  fs.mkdirSync(ctx.cache, { recursive: true }); fs.writeFileSync(file, b); return b;
}
/** Fichiers du moteur : copie de celui de MaxyStudio si c'est le même système, sinon l'archive officielle. */
async function engineFiles(ctx, plat, send) {
  const out = {};
  if (ctx.platform === plat && ctx.execPath && !ctx.forcerTelechargement) {
    const dir = path.dirname(ctx.execPath), prev = process.noAsar, exe = path.basename(ctx.execPath); process.noAsar = true;
    try {
      const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (!rel && (/^(resources|usr)$/i.test(e.name) || /^(Uninstall|AppRun|\.DirIcon)/i.test(e.name) || /\.(desktop|png|svg)$/i.test(e.name))) continue;
        const f = path.join(d, e.name); if (e.isDirectory()) walk(f, rel + e.name + '/'); else if (e.isFile()) out[rel + (!rel && e.name === exe ? '#exe' : e.name)] = { data: fs.readFileSync(f), mode: fs.statSync(f).mode & 0o777 };
      } }; walk(dir, '');
    } finally { process.noAsar = prev; }
    return out;
  }
  for (const e of zipEntries(await moteur(ctx, plat === 'win32' ? 'win32-x64' : 'linux-x64', send))) if (!e.dir && !/^resources\//.test(e.name)) out[/^electron(\.exe)?$/.test(e.name) ? '#exe' : e.name] = { data: e.data(), mode: (e.mode & 0o777) || 0o644 };
  return out;
}
/** Nom, icône et version visibles dans Windows (explorateur, barre des tâches, gestionnaire). */
function brandExe(data, game, icons) {
  const R = require('resedit'), exe = R.NtExecutable.from(data, { ignoreCert: true }), res = R.NtExecutableResource.from(exe);
  const I = R.Data.IconFile.from(ico(icons)), g = R.Resource.IconGroupEntry.fromEntries(res.entries);
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.length ? g[0].id : 1, g.length ? g[0].lang : 1033, I.icons.map(i => i.data));
  const [v] = R.Resource.VersionInfo.fromEntries(res.entries), n = [...String(game.version).split('.').map(x => parseInt(x, 10) || 0), 0, 0, 0].slice(0, 4);
  if (v) {
    v.setFileVersion(...n); v.setProductVersion(...n);
    for (const l of v.getAllLanguagesForStringValues()) v.setStringValues(l, { FileDescription: game.name, ProductName: game.name, InternalName: game.name, OriginalFilename: game.exe + '.exe', CompanyName: game.author || game.name, LegalCopyright: `${new Date().getFullYear()} ${game.author || game.name}`, FileVersion: game.version, ProductVersion: game.version });
    v.outputToResourceEntries(res.entries);
  }
  res.outputResource(exe); return Buffer.from(exe.generate());
}
const asciiName = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'jeu';

/** Dossier complet : { chemin: { data, mode } }. steam : réglages pour l'interface Steam par-dessus le jeu. */
async function desktopFiles(ctx, plat, game, www, icons, send) {
  const F = await engineFiles(ctx, plat, send), out = {};
  for (const [n, f] of Object.entries(F)) if (n !== '#exe') out[n] = f;
  if (plat === 'win32') out[game.exe + '.exe'] = { data: brandExe(F['#exe'].data, game, icons), mode: 0o755 };
  else { out.moteur = { data: F['#exe'].data, mode: 0o755 }; out[asciiName(game.name)] = { data: Buffer.from(LANCEUR), mode: 0o755 }; for (const n of ['chrome-sandbox', 'chrome_crashpad_handler']) if (out[n]) out[n].mode = 0o755; }
  const A = 'resources/app/'; for (const [n, d] of Object.entries(www)) out[`${A}www/${n}`] = { data: d, mode: 0o644 };
  out[A + 'icone.png'] = { data: icons[256], mode: 0o644 };
  out[A + 'main.js'] = { data: fs.readFileSync(path.join(ctx.root, 'export', 'app-main.js')), mode: 0o644 };
  out[A + 'package.json'] = { data: Buffer.from(JSON.stringify({ name: asciiName(game.name), productName: game.name, version: /^\d+\.\d+\.\d+$/.test(game.version) ? game.version : '1.0.0', main: 'main.js', private: true, desktopName: asciiName(game.name) + '.desktop' }, null, 2)), mode: 0o644 };
  return out;
}
module.exports = { desktopFiles, asciiName, moteur };

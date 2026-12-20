// Export du jeu depuis MaxyEngine : Windows, Microsoft Store, Linux, Steam, Android, iPhone (Xcode) et macOS.
// Les paquets eux-mêmes sont fabriqués par export/stores, qui ne dépend pas d'Electron.
'use strict';
const path = require('path'), fs = require('fs'), fsp = fs.promises, crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const X = require('./export/stores');

module.exports = function initExport({ app, ipcMain, dialog, shell, safeStorage, nativeImage, BrowserWindow, dirs, cfgName, openDirs, walkFiles, safeName, cpp, cs }) {
  const MAC = process.platform === 'darwin';
  const ctx = () => ({
    ...dirs, dotnet: n => cs().runtimeFile(n), cache: path.join(app.getPath('userData'), 'moteurs'), autres: process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'electron', 'Cache')] : [],
    platform: process.platform, execPath: process.execPath, fetch
  });
  const opened = dir => { if (!openDirs.has(dir)) throw new Error('Projet non ouvert.'); };
  const winOf = e => BrowserWindow.fromWebContents(e.sender);
  const readCfg = async dir => JSON.parse(await fsp.readFile(path.join(dir, cfgName), 'utf8'));
  async function gameFiles(dir, target) { const o = {}; for (const rel of await walkFiles(dir)) o[rel] = await fsp.readFile(path.join(dir, rel)); await cpp().addCompiled(dir, o, { mobile: /^(apk|aab|ios)$/.test(target) }); return cs().addCompiled(dir, o); }

  /** Réglages complets, à partir de project.maxycode (clé « export ») et de ce que la fenêtre envoie. */
  function gameInfo(cfg, opts = {}) {
    const e = { ...(cfg.export || {}), ...opts }, name = String(e.nom || cfg.name || 'Jeu').trim() || 'Jeu';
    const id = e.id || 'com.mesjeux.' + (X.asciiName(name).replace(/-/g, '') || 'jeu').replace(/^(\d)/, 'jeu$1');
    return {
      name, exe: safeName(name), type: cfg.type, id, idApple: e.idApple || id.replace(/_/g, '-'), version: e.version || '1.0.0', code: +e.code || 1, orientation: e.orientation || 'paysage',
      plein: e.plein !== false, fullscreen: !!e.fullscreen, tactile: e.tactile || 'auto', author: e.auteur || '', madeWith: `MaxyEngine ${app.getVersion()}`, equipe: e.equipe || '',
      steam: e.steam || '', steamSys: e.steamSys, ms: { identite: e.msIdentite || '', editeur: e.msEditeur || '', nomEditeur: e.msNom || '' }
    };
  }

  // ---------- Icône ----------
  const rgba = img => {
    const { width: w } = img.getSize(), b = Buffer.from(img.toBitmap()); // bitmap BGRA
    for (let i = 0; i < b.length; i += 4) { const t = b[i]; b[i] = b[i + 2]; b[i + 2] = t; }
    return { size: w, rgba: b };
  };
  function iconFrom(png) {
    const i = png ? nativeImage.createFromBuffer(Buffer.from(png)) : nativeImage.createFromPath(path.join(dirs.root, 'build', 'icon.png'));
    if (i.isEmpty()) throw new Error('Cette icône ne se lit pas : choisis une autre image.');
    return rgba(i.resize({ width: 1024, height: 1024, quality: 'best' }));
  }
  function icns(I) {
    const parts = [['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024]].map(([t, n]) => { const d = I.png(n), h = Buffer.alloc(8); h.write(t, 0, 'latin1'); h.writeUInt32BE(d.length + 8, 4); return Buffer.concat([h, d]); });
    const body = Buffer.concat(parts), head = Buffer.alloc(8); head.write('icns', 0, 'latin1'); head.writeUInt32BE(body.length + 8, 4); return Buffer.concat([head, body]);
  }

  // ---------- macOS : le moteur de MaxyEngine est copié, puis l'application est signée pour cet ordinateur ----------
  async function macApp(folder, game, files, icon, steam) {
    const bundle = path.resolve(process.execPath, '..', '..', '..'), out = path.join(folder, `${game.exe}.app`), I = X.iconSet(icon);
    await fsp.mkdir(folder, { recursive: true });
    const prev = process.noAsar; process.noAsar = true;
    try { await fsp.cp(bundle, out, { recursive: true, verbatimSymlinks: true, filter: src => !/\.app\/Contents\/Resources\/(app\.asar|app\.asar\.unpacked|app|default_app\.asar)$/.test(src) }); }
    finally { process.noAsar = prev; }
    const plist = path.join(out, 'Contents', 'Info.plist');
    let p = await fsp.readFile(plist, 'utf8');
    const set = (k, v) => { p = p.replace(new RegExp(`(<key>${k}</key>\\s*<string>)[^<]*`), (_m, a) => a + String(v).replace(/[<&]/g, '')); };
    set('CFBundleName', game.name); set('CFBundleDisplayName', game.name); set('CFBundleIdentifier', game.idApple); set('CFBundleShortVersionString', game.version);
    set('CFBundleVersion', game.code); set('CFBundleIconFile', 'jeu.icns'); set('NSHumanReadableCopyright', game.author || game.name);
    p = p.replace(/<key>ElectronAsarIntegrity<\/key>\s*<dict>\s*<key>[^<]*<\/key>\s*<dict>[\s\S]*?<\/dict>\s*<\/dict>/, '');
    await fsp.writeFile(plist, p);
    const R = path.join(out, 'Contents', 'Resources'); await fsp.writeFile(path.join(R, 'jeu.icns'), icns(I));
    const www = X.buildWww(ctx(), files, { name: game.name, type: game.type, version: game.version, madeWith: game.madeWith, plein: game.plein, tactile: game.tactile === 'oui' ? 'oui' : 'non', fullscreen: game.fullscreen, steam });
    await X.writeTree(path.join(R, 'app'), {
      ...Object.fromEntries(Object.entries(www).map(([n, d]) => ['www/' + n, d])), 'icone.png': I.png(256), 'main.js': fs.readFileSync(path.join(dirs.root, 'export', 'app-main.js')),
      'package.json': Buffer.from(JSON.stringify({ name: X.asciiName(game.name), productName: game.name, version: game.version, main: 'main.js', private: true }))
    });
    await new Promise((res, rej) => execFile('codesign', ['--force', '--deep', '--sign', '-', out], err => err ? rej(new Error('La signature locale de l\'application a échoué : ' + err.message)) : res()));
    return out;
  }

  // ---------- Clés de signature Android : une par identifiant, chiffrées par le système sur cet ordinateur ----------
  const keyFile = id => path.join(app.getPath('userData'), 'cles-android', String(id).replace(/[^\w.]/g, '_') + '.json');
  function readKey(id) {
    if (!fs.existsSync(keyFile(id))) return null;
    const k = JSON.parse(fs.readFileSync(keyFile(id), 'utf8'));
    return { key: k.chiffre ? safeStorage.decryptString(Buffer.from(k.key, 'base64')) : k.key, cert: k.cert };
  }
  function writeKey(id, { key, cert }) {
    const chiffre = safeStorage.isEncryptionAvailable(), f = keyFile(id);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if (fs.existsSync(f)) fs.copyFileSync(f, f.replace(/\.json$/, `.${Date.now()}.ancienne`)); // une clé remplacée n'est jamais perdue
    fs.writeFileSync(f, JSON.stringify({ chiffre, key: chiffre ? safeStorage.encryptString(key).toString('base64') : key, cert }), { mode: 0o600 });
  }
  const keyInfo = id => { const k = readKey(id); return k ? { empreinte: crypto.createHash('sha256').update(X.certDer(k.cert)).digest('hex').toUpperCase().replace(/..(?=.)/g, '$&:') } : null; };

  // ---------- Export ----------
  let running = false;
  async function runExport(win, dir, target, opts, iconPng, out) {
    opened(dir); if (running) throw new Error('Un export est déjà en cours.');
    running = true;
    try {
      const game = gameInfo(await readCfg(dir), opts), bad = X.check(target, game); if (bad.length) throw new Error(bad.join(' '));
      if (!MAC && (target === 'macos' || (target === 'ios' && !process.env.MAXY_XCODE))) throw new Error(target === 'ios' ? 'Le projet Xcode se fabrique sur un Mac.' : 'L\'application macOS se fabrique sur un Mac.');
      const send = (text, pct) => { if (!win.isDestroyed()) win.webContents.send('export:progress', text, pct); };
      const files = await gameFiles(dir, target), icon = iconFrom(iconPng);
      let r;
      if (target === 'macos') {
        const folder = X.freshDir(path.join(out, `${game.exe} (macOS)`), `${game.exe}.app`); send('Fabrication de l\'application…', 20);
        r = { folder, main: await macApp(folder, game, files, icon) };
      } else {
        let keys = null;
        if (target === 'apk' || target === 'aab') { keys = readKey(game.id); if (!keys) { keys = X.newKey(game.author || game.name); writeKey(game.id, keys); } }
        const c = ctx(); if (MAC) c.macApp = f => macApp(f, game, files, icon, String(game.steam));
        r = await X.exportTo(c, target, { files, game, icon, keys, out, send });
      }
      send('Terminé.', 100); return { ...r, launcher: r.main };
    } finally { running = false; }
  }
  async function pickDir(win, from) {
    if (process.env.MAXY_EXPORT_DIR) return process.env.MAXY_EXPORT_DIR; // tests automatiques : pas de fenêtre de choix
    const r = await dialog.showOpenDialog(win, { title: 'Dossier des exports', defaultPath: from || app.getPath('desktop'), properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  }

  ipcMain.handle('export:defaults', async (_e, dir) => { opened(dir); return { ...gameInfo(await readCfg(dir)), dossier: process.env.MAXY_EXPORT_DIR || app.getPath('desktop'), mac: MAC, xcode: MAC || !!process.env.MAXY_XCODE }; });
  ipcMain.handle('export:check', async (_e, dir, target, opts) => { opened(dir); return X.check(target, gameInfo(await readCfg(dir), opts)); });
  ipcMain.handle('export:run', (e, dir, target, opts, icon, out) => runExport(winOf(e), dir, target, opts, icon, out));
  // Appel sans réglages : le jeu pour ce système
  ipcMain.handle('export:game', async (e, dir) => {
    opened(dir); const out = await pickDir(winOf(e)); if (!out) return null;
    return runExport(winOf(e), dir, MAC ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux', {}, null, out);
  });
  ipcMain.handle('export:pickDir', (e, from) => pickDir(winOf(e), from));
  ipcMain.handle('export:open', (_e, file) => shell.showItemInFolder(String(file)));
  ipcMain.handle('export:keyInfo', (_e, id) => keyInfo(id));
  ipcMain.handle('export:keySave', async (e, id, pass) => {
    if (String(pass || '').length < 8) throw new Error('Choisis un mot de passe d\'au moins 8 caractères.');
    let k = readKey(id); if (!k) { k = X.newKey(id); writeKey(id, k); }
    const r = await dialog.showSaveDialog(winOf(e), { title: 'Copie de la clé de signature', defaultPath: path.join(app.getPath('documents'), `cle-${id}.pem`), filters: [{ name: 'Clé de signature', extensions: ['pem'] }] });
    if (r.canceled || !r.filePath) return null;
    await fsp.writeFile(r.filePath, crypto.createPrivateKey(k.key).export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: String(pass) }) + k.cert, { mode: 0o600 });
    return r.filePath;
  });
  ipcMain.handle('export:keyLoad', async (e, id, pass) => {
    const r = await dialog.showOpenDialog(winOf(e), { title: 'Choisir la clé de signature', properties: ['openFile'], filters: [{ name: 'Clé de signature', extensions: ['pem'] }] });
    if (r.canceled) return null;
    const t = await fsp.readFile(r.filePaths[0], 'utf8'), bloc = re => (t.match(re) || [''])[0];
    const cert = bloc(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/); let key;
    try { key = crypto.createPrivateKey({ key: bloc(/-----BEGIN (?:ENCRYPTED |RSA )?PRIVATE KEY-----[\s\S]+?-----END (?:ENCRYPTED |RSA )?PRIVATE KEY-----/), passphrase: String(pass) }); } catch { throw new Error('Fichier ou mot de passe incorrect.'); }
    if (!cert || key.asymmetricKeyType !== 'rsa' || !new crypto.X509Certificate(cert).checkPrivateKey(key)) throw new Error('Ce fichier ne contient pas une clé RSA avec son certificat.');
    writeKey(id, { key: key.export({ type: 'pkcs8', format: 'pem' }), cert: cert + '\n' }); return keyInfo(id);
  });

  // ---------- Xcode (macOS seulement) ----------
  const sh = (cmd, args, cwd, onData) => new Promise((res, rej) => {
    const p = spawn(cmd, args, { cwd }); let all = ''; const f = d => { all = (all + d).slice(-200000); if (onData) onData(String(d)); };
    p.stdout.on('data', f); p.stderr.on('data', f); p.on('error', rej);
    p.on('close', c => c ? rej(new Error(([...new Set(all.match(/error: .+/g) || [all.trim().split('\n').pop() || `code ${c}`])]).slice(0, 3).join('\n'))) : res(all));
  });
  ipcMain.handle('xcode:status', async () => {
    if (!MAC) return { ok: false };
    try { return { ok: true, version: (await sh('xcodebuild', ['-version'])).split('\n')[0] }; } catch { return { ok: false }; }
  });
  ipcMain.handle('xcode:run', async (e, dir, action) => {
    if (!MAC) throw new Error('Xcode existe seulement sur macOS.');
    const proj = path.join(String(dir), 'Jeu.xcodeproj'); if (!fs.existsSync(proj)) throw new Error('Crée d\'abord le projet Xcode.');
    if (action === 'ouvrir') { const err = await shell.openPath(proj); if (err) throw new Error(err); return true; }
    const line = t => { const l = t.trim().split('\n').pop(); if (l && !e.sender.isDestroyed()) e.sender.send('export:progress', l.slice(0, 160), null); };
    for (const [c, a] of X.buildSteps(dir, action)) await sh(c, a, dir, line);
    if (action === 'simulateur') {
      const list = JSON.parse(await sh('xcrun', ['simctl', 'list', 'devices', 'available', '-j'])), all = Object.values(list.devices).flat().filter(d => /^iPhone/.test(d.name)), d = all.find(x => x.state === 'Booted') || all.pop();
      if (!d) throw new Error('Aucun simulateur d\'iPhone : installe-en un dans Xcode, Réglages, Composants.');
      if (d.state !== 'Booted') await sh('xcrun', ['simctl', 'boot', d.udid]);
      const A = path.join(dir, 'build', 'Build', 'Products', 'Debug-iphonesimulator', 'Jeu.app'), id = (await sh('defaults', ['read', path.join(A, 'Info'), 'CFBundleIdentifier'])).trim();
      await sh('open', ['-a', 'Simulator']); await sh('xcrun', ['simctl', 'bootstatus', d.udid]); await sh('xcrun', ['simctl', 'install', d.udid, A]); await sh('xcrun', ['simctl', 'launch', d.udid, id]);
      return d.name;
    }
    const ipa = fs.readdirSync(path.join(dir, 'ipa')).find(f => f.endsWith('.ipa')); if (!ipa) throw new Error('Xcode n\'a pas produit de .ipa.');
    return path.join(dir, 'ipa', ipa);
  });
};

// Export d'un jeu MaxyEngine vers chaque plateforme. Ce module ne dépend pas d'Electron : l'application et les tests l'utilisent pareil.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { buildWww } = require('./www'), { buildAndroid } = require('./android'), { newKey, certDer } = require('./signature'), { pngRGBA, pngRGB } = require('./png');
const { desktopFiles, asciiName } = require('./bureau'), { tgz, deb } = require('./linux'), { buildMsix } = require('./msix'), { steamFiles } = require('./steam'), { xcodeProject, buildSteps } = require('./xcode');
const { writeZip } = require('./zip'), langue = require('../../langue.js');

// ---------- Icônes : une seule image carrée, toutes les tailles ----------
/** Redimensionne une image RGBA (moyenne des pixels en réduction, lissage en agrandissement). */
function scale(src, sw, sh, w, h) {
  const out = Buffer.alloc(w * h * 4), fx = sw / w, fy = sh / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0; const add = (px, py, k) => { const i = (Math.max(0, Math.min(sh - 1, py)) * sw + Math.max(0, Math.min(sw - 1, px))) * 4, al = src[i + 3] * k; r += src[i] * al; g += src[i + 1] * al; b += src[i + 2] * al; a += al; n += k; };
    if (fx > 1) { const x0 = x * fx, x1 = x0 + fx, y0 = y * fy, y1 = y0 + fy; for (let j = Math.floor(y0); j < y1; j++) for (let i = Math.floor(x0); i < x1; i++) { const k = (Math.min(x1, i + 1) - Math.max(x0, i)) * (Math.min(y1, j + 1) - Math.max(y0, j)); if (k > 1e-6) add(i, j, k); } }
    else { const u = (x + 0.5) * fx - 0.5, v = (y + 0.5) * fy - 0.5, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j; add(i, j, (1 - p) * (1 - q)); add(i + 1, j, p * (1 - q)); add(i, j + 1, (1 - p) * q); add(i + 1, j + 1, p * q); }
    const o = (y * w + x) * 4; if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; } out[o + 3] = a / n;
  }
  return out;
}
const paste = (w, h, img, iw, ih) => { const o = Buffer.alloc(w * h * 4), x0 = (w - iw) >> 1, y0 = (h - ih) >> 1; for (let y = 0; y < ih; y++) img.copy(o, ((y + y0) * w + x0) * 4, y * iw * 4, (y + 1) * iw * 4); return o; };
const flat = (img, c) => { const o = Buffer.from(img); for (let i = 0; i < o.length; i += 4) { const a = o[i + 3] / 255; for (let k = 0; k < 3; k++) o[i + k] = o[i + k] * a + c[k] * (1 - a); o[i + 3] = 255; } return o; };
/** icon : { size, rgba } */
function iconSet({ size, rgba }) {
  const s = n => scale(rgba, size, size, n, n), png = n => pngRGBA(n, n, s(n)), one = scale(rgba, size, size, 1, 1), c = [one[0], one[1], one[2]];
  return {
    png, bureau: () => Object.fromEntries([16, 24, 32, 48, 64, 128, 256].map(n => [n, png(n)])), apple: () => pngRGB(1024, 1024, flat(s(1024), c)),
    // Android découpe l'icône en rond, carré ou goutte : l'image au centre, ses propres couleurs floues autour
    android: () => ({ devant: pngRGBA(432, 432, paste(432, 432, s(288), 288, 288)), fond: pngRGB(432, 432, flat(scale(scale(flat(rgba, c), size, size, 6, 6), 6, 6, 432, 432), c)) }),
    ms: () => ({ 'StoreLogo.png': png(50), 'Square44x44Logo.png': png(44), 'Square150x150Logo.png': png(150), 'Wide310x150Logo.png': pngRGBA(310, 150, paste(310, 150, s(150), 150, 150)) })
  };
}

// ---------- Réglages ----------
const ID_ANDROID = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i, ID_APPLE = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const RESERVES = /(^|\.)(abstract|assert|boolean|break|byte|case|catch|char|class|const|continue|default|do|double|else|enum|extends|final|finally|float|for|goto|if|implements|import|instanceof|int|interface|long|native|new|package|private|protected|public|return|short|static|strictfp|super|switch|synchronized|this|throw|throws|transient|try|void|volatile|while|true|false|null)(\.|$)/;
/** Renvoie la liste des réglages à corriger pour cette plateforme (vide si tout va bien). */
function check(target, g) {
  const e = [];
  if (!g.name) e.push('Donne un nom au jeu.');
  if (!/^\d{1,5}(\.\d{1,5}){1,2}$/.test(g.version)) e.push('La version s\'écrit comme 1.0.0.');
  if (/^(apk|aab)$/.test(target)) { if (!ID_ANDROID.test(g.id) || RESERVES.test(g.id)) e.push('L\'identifiant s\'écrit comme com.tonnom.tonjeu (lettres, chiffres et points).'); if (target === 'aab' && /^com\.(example|maxygame\.modele)/.test(g.id)) e.push('Google Play refuse cet identifiant : mets le tien.'); }
  if (/^(apk|aab|ios)$/.test(target) && !(g.code >= 1 && g.code <= 2100000000)) e.push('Le numéro de compilation est un nombre entier, à partir de 1.');
  if (target === 'ios' && !ID_APPLE.test(g.idApple || g.id)) e.push('L\'identifiant s\'écrit comme com.tonnom.tonjeu (lettres, chiffres, tirets et points).');
  if (target === 'msix') { if (!/^[A-Za-z0-9.-]{3,50}$/.test(g.ms.identite || '')) e.push('Recopie « Package/Identity/Name » depuis le Partner Center.'); if (!/^CN=.+/.test(g.ms.editeur || '')) e.push('Recopie « Package/Identity/Publisher » (il commence par CN=).'); if (!g.ms.nomEditeur) e.push('Recopie le nom affiché de l\'éditeur.'); }
  if (target === 'steam' && !/^\d{3,10}$/.test(String(g.steam || ''))) e.push('Mets le numéro d\'application Steam (App ID), un nombre donné par Steamworks.');
  return e;
}

// ---------- Export ----------
/** Vide un dossier d'export précédent ; si le dossier contient autre chose, en choisit un nouveau. */
function freshDir(dir, mark) {
  for (let i = 1; ; i++) { const d = i === 1 ? dir : `${dir} ${i}`; if (!fs.existsSync(d) || !fs.readdirSync(d).length) return d; if (fs.existsSync(path.join(d, mark))) { fs.rmSync(d, { recursive: true, force: true }); return d; } }
}
async function writeTree(dir, files) { const made = new Set(); let n = 0; for (const [r, f] of Object.entries(files)) { const p = path.join(dir, r), d = path.dirname(p); if (!made.has(d)) { fs.mkdirSync(d, { recursive: true }); made.add(d); } fs.writeFileSync(p, f.data || f, f.mode ? { mode: f.mode } : undefined); if (++n % 40 === 0) await new Promise(setImmediate); } }

/**
 * ctx : { root, ui, three, pyodide, cache, platform, execPath, fetch } ; files : le projet ; game : réglages ; icon : { size, rgba } ; keys : signature Android.
 * target : windows, msix, linux, steam, apk, aab, ios. Renvoie { folder, main, files, note }.
 */
async function exportTo(ctx, target, { files, game, icon, keys, out, send = () => {} }) {
  const bad = check(target, game); if (bad.length) throw new Error(bad.join(' '));
  const I = iconSet(icon), safe = game.exe, pub = { name: game.name, type: game.type, version: game.version, madeWith: game.madeWith, plein: game.plein !== false, tactile: game.tactile || 'auto', fullscreen: !!game.fullscreen };
  send('Préparation du jeu…', 3);
  if (target === 'apk' || target === 'aab' || target === 'ios') {
    const www = buildWww(ctx, files, { ...pub, mobile: true });
    if (target === 'ios') {
      const dir = freshDir(path.join(out, `${safe} (Xcode)`), 'Jeu.xcodeproj'); send('Écriture du projet Xcode…', 50);
      await writeTree(dir, xcodeProject(game, www, I.apple())); return { folder: dir, main: path.join(dir, 'Jeu.xcodeproj') };
    }
    send(`Fabrication de l'${target === 'apk' ? '.apk' : '.aab'}…`, 40); await new Promise(setImmediate);
    const b = buildAndroid(target, game, www, I.android(), keys), f = path.join(out, `${safe} ${game.version}.${target}`);
    fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(f, b);
    return { folder: out, main: f, taille: b.length, note: target === 'aab' && b.length > 200e6 ? 'Google Play limite le téléchargement à 200 Mo : allège les modèles, les images ou les sons.' : '' };
  }
  const www = buildWww(ctx, files, { ...pub, tactile: game.tactile === 'oui' ? 'oui' : 'non', steam: target === 'steam' ? String(game.steam) : undefined }), ic = I.bureau(), exeL = asciiName(game.name);
  if (target === 'windows') {
    const F = await desktopFiles(ctx, 'win32', game, www, ic, send), dir = freshDir(path.join(out, `${safe} (Windows)`), 'resources/app/www/game.json');
    send('Écriture du jeu…', 60); await writeTree(dir, F); return { folder: dir, main: path.join(dir, safe + '.exe') };
  }
  if (target === 'msix') {
    const F = await desktopFiles(ctx, 'win32', game, www, ic, send); send('Fabrication du paquet Microsoft Store…', 55);
    const b = await buildMsix(Object.fromEntries(Object.entries(F).map(([n, f]) => [n, f.data])), game, safe + '.exe', I.ms()), f = path.join(out, `${safe} ${game.version}.msix`);
    fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(f, b); return { folder: out, main: f, taille: b.length };
  }
  if (target === 'linux') {
    const F = await desktopFiles(ctx, 'linux', game, www, ic, send), L = Object.entries(F).map(([name, f]) => ({ name, ...f }));
    send('Fabrication des paquets Linux…', 50); fs.mkdirSync(out, { recursive: true });
    const a = path.join(out, `${exeL}-${game.version}-linux-x64.tar.gz`), d = path.join(out, `${exeL}_${game.version}_amd64.deb`);
    const [t, p] = await Promise.all([tgz(L.map(f => ({ ...f, name: `${exeL}/${f.name}` }))), deb(L, game, exeL, I.png(512))]);
    fs.writeFileSync(a, t); fs.writeFileSync(d, p); return { folder: out, main: d, files: [a, d] };
  }
  if (target === 'steam') {
    const dir = freshDir(path.join(out, `${safe} (Steam)`), 'scripts/app_build.vdf'), id = +game.steam, dep = [];
    const sys = game.steamSys && game.steamSys.length ? game.steamSys : ['windows', 'linux'];
    for (const [os, plat, k] of [['windows', 'win32', 1], ['linux', 'linux', 2]]) {
      if (!sys.includes(os)) continue;
      const F = await desktopFiles(ctx, plat, game, www, ic, send); send(`Écriture du jeu pour ${os === 'windows' ? 'Windows' : 'Linux'}…`, 30 + k * 25);
      await writeTree(path.join(dir, 'contenu', os), F); dep.push({ os, id: id + k, exe: os === 'windows' ? safe + '.exe' : exeL });
    }
    if (ctx.macApp && sys.includes('macos')) { await ctx.macApp(path.join(dir, 'contenu', 'macos')); dep.push({ os: 'macos', id: id + 3, exe: `${safe}.app` }); }
    await writeTree(dir, Object.fromEntries(Object.entries(steamFiles(game, id, dep, langue.code === 'fr')).map(([n, d]) => [n, { data: Buffer.from(d), mode: n.endsWith('.sh') ? 0o755 : 0o644 }])));
    return { folder: dir, main: path.join(dir, langue.code === 'fr' ? 'LISEZ-MOI.txt' : 'README.txt') };
  }
  throw new Error('Plateforme inconnue.');
}
module.exports = { exportTo, check, newKey, certDer, iconSet, asciiName, buildSteps, writeZip, buildWww, freshDir, writeTree };

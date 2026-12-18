// Archives Linux : .tar.gz (droits d'exécution gardés, même depuis Windows) et paquet .deb (Debian, Ubuntu, Mint, SteamOS en mode bureau).
'use strict';
const zlib = require('zlib'), { promisify } = require('util'), gzip = promisify(zlib.gzip);
/** files : [{ name, data, mode, link }] */
function tar(files) {
  const out = [], dirs = new Set();
  const head = (name, size, mode, type, link = '') => {
    const nb = Buffer.from(name);
    if (nb.length > 100 && type !== 'L') { const d = Buffer.concat([nb, Buffer.from([0])]); head('././@LongLink', d.length, 0o644, 'L'); body(d); }
    const h = Buffer.alloc(512); nb.copy(h, 0, 0, 100);
    h.write((mode & 0o7777).toString(8).padStart(7, '0'), 100); h.write('0000000', 108); h.write('0000000', 116); h.write(size.toString(8).padStart(11, '0'), 124); h.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0'), 136);
    h.write('        ', 148); h.write(type, 156); h.write(link, 157); h.write('ustar  ', 257, 'latin1'); h.write('root', 265); h.write('root', 297);
    let c = 0; for (const b of h) c += b; h.write(c.toString(8).padStart(6, '0') + '\0 ', 148, 'latin1'); out.push(h);
  };
  const body = d => { out.push(d); if (d.length % 512) out.push(Buffer.alloc(512 - d.length % 512)); };
  for (const f of files) {
    const p = f.name.split('/'); for (let i = 1; i < p.length; i++) { const d = p.slice(0, i).join('/') + '/'; if (d !== './' && !dirs.has(d)) { dirs.add(d); head(d, 0, 0o755, '5'); } }
    if (f.link) head(f.name, 0, 0o777, '2', f.link); else { head(f.name, f.data.length, f.mode || 0o644, '0'); body(f.data); }
  }
  out.push(Buffer.alloc(1024)); return Buffer.concat(out);
}
const tgz = files => gzip(tar(files), { level: 6 });
const ar = files => { const out = [Buffer.from('!<arch>\n')]; for (const [n, d] of files) { out.push(Buffer.from(n.padEnd(16) + String(Math.floor(Date.now() / 1000)).padEnd(12) + '0     0     100644  ' + String(d.length).padEnd(10) + '`\n'), d); if (d.length % 2) out.push(Buffer.from('\n')); } return Buffer.concat(out); };

// Lanceur : le bac à sable de Chromium demande des droits que certains Linux refusent à un dossier décompressé ; dans ce cas seulement, on s'en passe
const LANCEUR = `#!/bin/sh
D=$(dirname "$(readlink -f "$0")")
[ -x "$D/moteur" ] || chmod +x "$D/moteur" "$D/chrome_crashpad_handler" 2>/dev/null
if [ -u "$D/chrome-sandbox" ] || unshare -Ur true 2>/dev/null; then exec "$D/moteur" "$@"; fi
exec "$D/moteur" --no-sandbox "$@"
`;
const desktop = (g, exe, exec, icon) => Buffer.from(`[Desktop Entry]\nType=Application\nName=${g.name.replace(/[\r\n]/g, ' ')}\nExec=${exec}\nIcon=${icon}\nTerminal=false\nCategories=Game;\nStartupWMClass=${exe}\n`);

/** app : fichiers du dossier du jeu [{ name, data, mode }] ; exe : nom court (minuscules). */
async function deb(app, game, exe, icon512) {
  const root = `./opt/${exe}/`, size = Math.ceil(app.reduce((s, f) => s + f.data.length, 0) / 1024);
  const data = [...app.map(f => ({ ...f, name: root + f.name })), { name: `./usr/share/applications/${exe}.desktop`, data: desktop(game, exe, `/opt/${exe}/${exe}`, exe) },
    { name: `./usr/share/icons/hicolor/512x512/apps/${exe}.png`, data: icon512 }, { name: `./usr/bin/${exe}`, link: `/opt/${exe}/${exe}` }];
  const control = `Package: ${exe}\nVersion: ${game.version}\nSection: games\nPriority: optional\nArchitecture: amd64\nMaintainer: ${game.author || game.name} <noreply@example.com>\nInstalled-Size: ${size}\nDepends: libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libxtst6, libgbm1, libasound2 | libasound2t64, xdg-utils\nDescription: ${game.name.replace(/[\r\n]/g, ' ')}\n Jeu fait avec MaxyStudio.\n`;
  const post = `#!/bin/sh\nset -e\nchown root:root /opt/${exe}/chrome-sandbox || true\nchmod 4755 /opt/${exe}/chrome-sandbox || true\nupdate-desktop-database -q /usr/share/applications 2>/dev/null || true\nexit 0\n`;
  return ar([['debian-binary', Buffer.from('2.0\n')], ['control.tar.gz', await tgz([{ name: './control', data: Buffer.from(control) }, { name: './postinst', data: Buffer.from(post), mode: 0o755 }])], ['data.tar.gz', await tgz(data)]]);
}
module.exports = { tar, tgz, deb, desktop, LANCEUR };

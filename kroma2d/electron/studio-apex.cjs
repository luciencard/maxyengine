/** Kroma2D Studio — sortie en direct (OBS, WebSocket, OSC), intégrité des ressources, réparation. */
const { app, ipcMain } = require('electron');
const http = require('node:http');
const https = require('node:https');
const dgram = require('node:dgram');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { modelsDir } = require('./ai-models.cjs');

const wsHead = (len, op) => { if (len < 126) return Buffer.from([0x80 | op, len]); if (len < 65536) { const b = Buffer.alloc(4); b[0] = 0x80 | op; b[1] = 126; b.writeUInt16BE(len, 2); return b; } const b = Buffer.alloc(10); b[0] = 0x80 | op; b[1] = 127; b.writeUInt32BE(0, 2); b.writeUInt32BE(len, 6); return b; };
const oscStr = (s) => { const b = Buffer.from(`${s}\0`); return Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]); };
/** Message OSC 1.0 à arguments flottants. */
const oscMessage = (addr, vals) => { const f = Buffer.alloc(vals.length * 4); vals.forEach((v, i) => f.writeFloatBE(v, i * 4)); return Buffer.concat([oscStr(addr), oscStr(`,${'f'.repeat(vals.length)}`), f]); };
const PAGE = `<!doctype html><meta charset=utf-8><title>Kroma2D — sortie OBS</title><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}canvas{width:100vw;height:100vh;object-fit:contain}</style><canvas id=c></canvas><script>const c=document.getElementById('c'),x=c.getContext('2d');let busy=0;(function go(){const w=new WebSocket('ws://'+location.host+'/flux');w.binaryType='blob';w.onmessage=async e=>{if(typeof e.data==='string'||busy)return;busy=1;try{const i=await createImageBitmap(e.data);if(c.width!==i.width||c.height!==i.height){c.width=i.width;c.height=i.height}x.clearRect(0,0,c.width,c.height);x.drawImage(i,0,0);i.close()}finally{busy=0}};w.onclose=()=>setTimeout(go,1000)})()</script>`;

function createLiveServer() {
  let server = null, port = 0, udp = null, sent = 0; const socks = new Map();
  const send = (data, op) => { const h = wsHead(data.length, op); for (const [s, o] of socks) { if (s.destroyed || (op === 2 && (!o.video || s.writableLength > 4e6))) continue; s.write(h); s.write(data); } };
  const stop = () => new Promise((r) => { for (const s of socks.keys()) s.destroy(); socks.clear(); if (udp) { udp.close(); udp = null; } if (!server) { r(); return; } server.close(() => r()); server = null; });
  return {
    state: () => ({ running: Boolean(server), port, clients: socks.size, frames: sent, url: server ? `http://127.0.0.1:${port}/` : null, ws: server ? `ws://127.0.0.1:${port}/flux` : null }),
    stop,
    async start(p = 39620) {
      await stop(); sent = 0;
      const s = http.createServer((q, r) => { r.writeHead(q.url === '/' ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); r.end(q.url === '/' ? PAGE : ''); });
      s.on('upgrade', (q, sock) => {
        const o = q.headers.origin; // seules les pages locales (et les clients sans navigateur) peuvent lire le flux
        if (o && !/^(https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?|file:\/\/)$/.test(o)) { sock.destroy(); return; }
        const a = crypto.createHash('sha1').update(`${q.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
        sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${a}\r\n\r\n`); socks.set(sock, { video: !/donnees/.test(q.url) });
        sock.on('data', (d) => { if ((d[0] & 15) === 8) sock.end(wsHead(0, 8)); }); sock.on('close', () => socks.delete(sock)); sock.on('error', () => socks.delete(sock));
      });
      await new Promise((ok, no) => { s.once('error', no); s.listen(p, '127.0.0.1', ok); }); server = s; port = s.address().port; udp = dgram.createSocket('udp4'); udp.on('error', () => {});
      return this.state();
    },
    frame(b) { if (!server) return; sent++; send(Buffer.from(b), 2); },
    params(v, osc) { if (!server) return; send(Buffer.from(JSON.stringify({ type: 'params', values: v })), 1); if (osc && udp) for (const [k, x] of Object.entries(v)) if (Number.isFinite(x)) udp.send(oscMessage(`/kroma/param/${k}`, [x]), osc, '127.0.0.1'); },
  };
}

const roots = () => (app.isPackaged ? { base: (globalThis.kromaRessources || process.resourcesPath), man: path.join((globalThis.kromaRessources || process.resourcesPath), 'licenses') } : { base: path.join(__dirname, '../vendor'), man: path.join(__dirname, '../vendor') });
const locate = (base, f) => (f.startsWith('ai-models/') ? path.join(modelsDir(), f.slice(10)) : path.join(base, f));
const sha = (file, onBytes) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(file, { highWaterMark: 1 << 20 }).on('data', (d) => { h.update(d); onBytes(d.length); }).on('end', () => ok(h.digest('hex'))).on('error', no); });
async function manifestRows() { const { man } = roots(), out = []; for (const f of await fsp.readdir(man).catch(() => [])) if (/^manifest-.*\.json$/.test(f)) out.push(...JSON.parse(await fsp.readFile(path.join(man, f), 'utf8'))); return out; }
/** Vérifie taille puis empreinte SHA-256 de chaque ressource, quatre fichiers à la fois. */
async function verifyVault({ deep = true, onProgress = () => {} } = {}) {
  const { base } = roots(), rows = await manifestRows(), total = rows.reduce((a, r) => a + r.bytes, 0), bad = [], folders = {}; let done = 0, last = 0, i = 0;
  const work = async () => { while (i < rows.length) { const r = rows[i++], p = locate(base, r.file), k = r.file.split('/')[0]; folders[k] ??= { files: 0, bytes: 0 }; let why = '', seen = 0;
    try { const s = await fsp.stat(p); if (s.size !== r.bytes) why = `taille ${s.size} au lieu de ${r.bytes}`; else { folders[k].files++; folders[k].bytes += s.size; if (deep && (await sha(p, (n) => { seen += n; done += n; if (Date.now() - last > 120) { last = Date.now(); onProgress(done / total); } })) !== r.sha256) why = 'empreinte différente'; } } catch { why = 'absent'; }
    done += r.bytes - seen; if (why) bad.push({ file: r.file, why, repairable: /^https:\/\//.test(r.source) && r.source.split('?')[0].split('/').pop().includes('.') && !/\.(zip|7z|rar)$/i.test(r.source) }); } };
  await Promise.all([work(), work(), work(), work()]); return { files: rows.length, bytes: Object.values(folders).reduce((a, b) => a + b.bytes, 0), folders, bad, deep };
}
const download = (url, to, hops = 0) => new Promise((ok, no) => { https.get(url, { headers: { 'User-Agent': 'Kroma2D-Studio' } }, (r) => { if ([301, 302, 303, 307, 308].includes(r.statusCode) && hops < 6) { r.resume(); download(new URL(r.headers.location, url).href, to, hops + 1).then(ok, no); return; } if (r.statusCode !== 200) { r.resume(); no(new Error(`HTTP ${r.statusCode}`)); return; } const w = fs.createWriteStream(to); r.pipe(w); w.on('finish', () => w.close(ok)); w.on('error', no); r.on('error', no); }).on('error', no); });
/** Télécharge de nouveau un fichier abîmé depuis sa source et ne le garde que si l'empreinte est exacte. */
async function repair(files) { const { base } = roots(), rows = await manifestRows(), out = []; for (const f of files) { const r = rows.find((q) => q.file === f); if (!r) continue; const p = locate(base, f), tmp = `${p}.part`; try { if (!/^https:\/\//.test(r.source)) throw new Error('sans source en ligne : réinstallez l’application'); await fsp.mkdir(path.dirname(p), { recursive: true }); await download(r.source, tmp); if ((await sha(tmp, () => {})) !== r.sha256) throw new Error('empreinte du téléchargement incorrecte'); await fsp.rename(tmp, p); out.push({ file: f, ok: true }); } catch (e) { await fsp.rm(tmp, { force: true }); out.push({ file: f, ok: false, error: e.message }); } } return out; }

function registerApex({ getWindow }) {
  const live = createLiveServer();
  ipcMain.handle('live:start', async (_e, p) => { try { return { ok: true, ...(await live.start(p)) }; } catch (e) { return { ok: false, error: e.code === 'EADDRINUSE' ? `Le port ${p} est déjà pris` : e.message }; } });
  ipcMain.handle('live:stop', async () => { await live.stop(); return live.state(); }); ipcMain.handle('live:state', () => live.state());
  ipcMain.on('live:frame', (_e, b) => live.frame(b)); ipcMain.on('live:params', (_e, v, osc) => live.params(v, osc));
  ipcMain.handle('health:vault', (_e, o) => verifyVault({ ...o, onProgress: (p) => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('health:progress', p); } }));
  ipcMain.handle('health:repair', (_e, f) => repair(f));
  ipcMain.handle('health:gpu', async () => { const i = await app.getGPUInfo('complete').catch(() => null); return { features: app.getGPUFeatureStatus(), devices: i?.gpuDevice || [], renderer: i?.auxAttributes?.glRenderer || '', versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node }, cores: require('node:os').cpus().length, ramGb: Math.round(require('node:os').totalmem() / 2 ** 30) }; });
  app.on('will-quit', () => { void live.stop(); });
}
module.exports = { registerApex, createLiveServer, oscMessage, verifyVault };

/** Kroma2D Studio v6 — IPC des ressources hors-ligne, de l'IA locale et des codecs FFmpeg. */
const { app, ipcMain, utilityProcess, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
/** Vu par le module fs d'Electron, app.asar est un dossier : original-fs donne sa taille réelle. */
const rawFs = require('original-fs').promises;
const os = require('node:os');
const { spawn, execFile } = require('node:child_process');
const { registerModels, modelsDir } = require('./ai-models.cjs');

const FOLDERS = ['ai-models', 'audio-vault', 'studio-vault', 'sdk-docs', 'bin'];
/** Dossier complet de l'application (le paquet .app entier sous macOS). */
const appRoot = () => (process.platform === 'darwin' ? path.resolve((globalThis.kromaRessources || process.resourcesPath), '..') : path.dirname(process.execPath));
const vaultRoot = () => (app.isPackaged ? (globalThis.kromaRessources || process.resourcesPath) : path.join(__dirname, '../vendor'));

/** Chemin relatif → absolu, en refusant toute sortie des dossiers de ressources. */
function resolveVault(rel) {
  const root = vaultRoot(), abs = path.resolve(root, String(rel));
  const inside = path.relative(root, abs).split(path.sep);
  if (!FOLDERS.includes(inside[0])) throw new Error(`Ressource hors du coffre : ${rel}`);
  if (inside[0] === 'ai-models') return path.join(modelsDir(), ...inside.slice(1));
  return abs;
}
async function walk(dir, base = dir) {
  const out = [];
  let list; try { list = await rawFs.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p, base)));
    else if (!e.name.endsWith('.part')) out.push({ path: path.relative(base, p).replaceAll('\\', '/'), bytes: (await rawFs.stat(p)).size });
  }
  return out;
}

function registerV6({ getWindow, ffmpegPath }) {
  // ── IA ────────────────────────────────────────────────────────────────
  let worker = null, seq = 0;
  const jobs = new Map();
  const send = (ch, d) => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send(ch, d); };
  function getWorker() {
    if (worker) return worker;
    worker = utilityProcess.fork(path.join(__dirname, 'ai-worker.cjs'), [modelsDir(), path.join(app.getPath('userData'), 'gpu-choice.json')], { serviceName: 'Kroma2D IA locale' });
    worker.on('message', (m) => {
      if (m.log) { send('ai:log', m.log); return; }
      const j = jobs.get(m.id);
      if (!j) return;
      if (m.progress !== undefined) { send('ai:progress', { job: j.tag, progress: m.progress }); return; }
      jobs.delete(m.id);
      if (m.error) j.reject(new Error(m.error)); else j.resolve(m.result);
    });
    worker.on('exit', (code) => { worker = null; for (const j of jobs.values()) j.reject(new Error(`Le moteur IA s'est arrêté (code ${code}). Relancez l'action.`)); jobs.clear(); });
    return worker;
  }
  // Un moteur déjà lancé garde l'ancien dossier : on le redémarre après l'installation des modèles.
  registerModels({ send, onChanged: () => { if (worker) worker.kill(); } });
  const aiRun = (task, args, tag) => new Promise((resolve, reject) => { const id = ++seq; jobs.set(id, { resolve, reject, tag }); getWorker().postMessage({ id, task, args }); });
  ipcMain.handle('ai:run', async (_e, { task, args, tag }) => { try { return { ok: true, result: await aiRun(task, args || {}, tag) }; } catch (e) { return { ok: false, error: String(e.message || e) }; } });
  ipcMain.handle('ai:cancel', () => { if (worker) worker.postMessage({ task: 'cancel' }); return { ok: true }; });
  ipcMain.handle('ai:gpus', async () => {
    try {
      const info = await app.getGPUInfo('complete');
      return { names: [info.auxAttributes?.glRenderer].filter(Boolean), devices: (info.gpuDevice || []).map((d) => ({ vendorId: d.vendorId, active: d.active, name: d.deviceString || ({ 0x10de: 'NVIDIA', 0x8086: 'Intel', 0x1002: 'AMD', 0x1414: 'Microsoft (logiciel)' }[d.vendorId] || 'GPU') })) };
    } catch { return { names: [], devices: [] }; }
  });
  app.on('will-quit', () => { if (worker) worker.kill(); });

  // ── Coffre de ressources ─────────────────────────────────────────────
  ipcMain.handle('vault:list', async (_e, rel) => walk(resolveVault(rel)));
  ipcMain.handle('vault:read', async (_e, rel) => fsp.readFile(resolveVault(rel)));
  ipcMain.handle('vault:size', async (_e, rel) => (await fsp.stat(resolveVault(rel))).size);
  ipcMain.handle('vault:readRange', async (_e, rel, start, end) => {
    const len = end - start;
    if (!(start >= 0 && len >= 0 && len <= 256 * 1048576)) throw new Error('Plage de lecture invalide');
    const fh = await fsp.open(resolveVault(rel));
    try { const b = Buffer.alloc(len), { bytesRead } = await fh.read(b, 0, len, start); return b.subarray(0, bytesRead); } finally { await fh.close(); }
  });
  ipcMain.handle('vault:summary', async () => {
    const out = {};
    for (const f of FOLDERS) { const l = await walk(f === 'ai-models' ? modelsDir() : path.join(vaultRoot(), f)); out[f] = { files: l.length, bytes: l.reduce((a, b) => a + b.bytes, 0) }; }
    if (app.isPackaged) {
      const all = (await walk(appRoot())).reduce((a, b) => a + b.bytes, 0);
      const inside = Object.entries(out).filter(([k]) => k !== 'ai-models' || modelsDir().startsWith((globalThis.kromaRessources || process.resourcesPath)));
      out.app = { files: 0, bytes: all - inside.reduce((a, [, b]) => a + b.bytes, 0) };
    }
    return { root: vaultRoot(), folders: out, total: Object.values(out).reduce((a, b) => a + b.bytes, 0) };
  });
  ipcMain.handle('vault:credits', async () => {
    const dir = app.isPackaged ? path.join((globalThis.kromaRessources || process.resourcesPath), 'licenses') : vaultRoot(), rows = [];
    for (const f of await fsp.readdir(dir).catch(() => [])) if (/^manifest-.*\.json$/.test(f)) rows.push(...JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8')));
    return rows;
  });

  // ── FFmpeg ───────────────────────────────────────────────────────────
  const ff = (args, input) => new Promise((resolve, reject) => {
    if (!ffmpegPath) { reject(new Error('FFmpeg introuvable.')); return; }
    const p = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', ...args], { windowsHide: true }), out = []; let err = '';
    p.stdout.on('data', (d) => out.push(d)); p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject); p.on('close', (c) => (c === 0 ? resolve(Buffer.concat(out)) : reject(new Error(err.slice(-400) || `FFmpeg code ${c}`))));
    p.stdin.on('error', () => {}); p.stdin.end(input || undefined);
  });
  const AUDIO = { ogg: ['-c:a', 'libvorbis', '-q:a', '7', '-f', 'ogg'], mp3: ['-c:a', 'libmp3lame', '-b:a', '320k', '-f', 'mp3'], flac: ['-c:a', 'flac', '-f', 'flac'] };
  ipcMain.handle('audio:encode', async (_e, { wav, format }) => {
    if (!AUDIO[format]) throw new Error(`Format audio inconnu : ${format}`);
    return ff(['-f', 'wav', '-i', 'pipe:0', ...AUDIO[format], 'pipe:1'], Buffer.from(wav));
  });
  ipcMain.handle('audio:decode', async (_e, { data, rel }) => {
    const b = await ff(['-i', rel ? resolveVault(rel) : 'pipe:0', '-f', 'f32le', '-ac', '2', '-ar', '48000', 'pipe:1'], data ? Buffer.from(data) : null);
    return { sampleRate: 48000, channels: 2, interleaved: b };
  });

  const probe = (file) => new Promise((resolve, reject) => {
    const exe = ffmpegPath && path.join(path.dirname(ffmpegPath), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    execFile(exe && fs.existsSync(exe) ? exe : 'ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate,nb_frames,duration:format=duration', '-of', 'json', file], { windowsHide: true }, (e, so) => {
      if (e) { reject(e); return; }
      const j = JSON.parse(so), s = j.streams?.[0]; if (!s) { reject(new Error('Aucune piste vidéo dans ce fichier.')); return; }
      const [n, d] = s.avg_frame_rate.split('/').map(Number);
      resolve({ width: s.width, height: s.height, fps: d ? n / d : 24, duration: Number(s.duration || j.format?.duration || 0) });
    });
  });
  /** Décode une vidéo en images RGBA prêtes pour l'IA (rotoscopie, RIFE, mocap). */
  ipcMain.handle('video:pickFrames', async (_e, { maxSize = 512, maxFrames = 240, fps = 0, filePath = null } = {}) => {
    if (!filePath) {
      const r = await dialog.showOpenDialog(getWindow(), { title: 'Choisir une vidéo', properties: ['openFile'], filters: [{ name: 'Vidéos', extensions: ['mp4', 'mov', 'webm', 'mkv', 'avi', 'gif'] }] });
      if (r.canceled) return { canceled: true };
      filePath = r.filePaths[0];
    }
    const i = await probe(filePath), k = Math.min(1, maxSize / Math.max(i.width, i.height));
    const width = Math.max(2, Math.round((i.width * k) / 2) * 2), height = Math.max(2, Math.round((i.height * k) / 2) * 2), rate = fps || Math.min(30, i.fps);
    const raw = await ff(['-i', filePath, '-vf', `fps=${rate},scale=${width}:${height}:flags=area`, '-frames:v', String(maxFrames), '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
    const size = width * height * 4, frames = [];
    for (let o = 0; o + size <= raw.length; o += size) frames.push(new Uint8Array(raw.subarray(o, o + size)));
    return { canceled: false, name: path.basename(filePath), width, height, fps: rate, source: i, truncated: i.duration * rate > maxFrames + 1, frames };
  });

  let hw = null;
  /** Teste réellement chaque encodeur matériel (la liste de FFmpeg ne dit pas si la carte est présente). */
  ipcMain.handle('video:encoders', async () => {
    if (hw) return hw;
    const names = ['h264_nvenc', 'hevc_nvenc', 'av1_nvenc', 'h264_qsv', 'hevc_qsv', 'av1_qsv', 'h264_amf', 'hevc_amf', 'av1_amf'];
    const ok = await Promise.all(names.map((n) => ff(['-f', 'lavfi', '-i', 'color=black:s=320x240:r=10:d=0.3', '-c:v', n, '-f', 'null', '-']).then(() => true, () => false)));
    return (hw = names.filter((_, i) => ok[i]));
  });
  return { aiRun, resolveVault, vaultRoot };
}

/** Arguments d'encodage vidéo de l'export, y compris canal alpha et GPU. */
function videoArgs(session, crf) {
  const pad = ['-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=black'], fast = ['-movflags', '+faststart'], c = session.codec;
  if (session.format === 'mov') return ['-c:v', 'prores_ks', '-profile:v', c === 'prores422' ? '3' : '4444', '-pix_fmt', c === 'prores422' ? 'yuv422p10le' : 'yuva444p10le', '-vendor', 'apl0'];
  if (session.format === 'webm') return c === 'av1' ? ['-c:v', 'libsvtav1', '-preset', '6', '-crf', String(+crf + 10), '-pix_fmt', 'yuv420p', ...pad] : ['-c:v', 'libvpx-vp9', '-crf', crf, '-b:v', '0', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0'];
  if (/_(nvenc|qsv|amf)$/.test(c)) {
    const q = c.endsWith('nvenc') ? ['-preset', 'p5', '-rc', 'vbr', '-cq', crf, '-b:v', '0'] : c.endsWith('qsv') ? ['-global_quality', crf] : ['-rc', 'cqp', '-qp_i', crf, '-qp_p', crf];
    return [...pad, '-c:v', c, ...q, '-pix_fmt', c.endsWith('qsv') ? 'nv12' : 'yuv420p', ...(c.startsWith('hevc') ? ['-tag:v', 'hvc1'] : []), ...fast];
  }
  if (c === 'av1') return [...pad, '-c:v', 'libsvtav1', '-preset', '6', '-crf', String(+crf + 10), '-pix_fmt', 'yuv420p', ...fast];
  if (c === 'h265') return [...pad, '-c:v', 'libx265', '-preset', 'medium', '-crf', crf, '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', ...fast];
  return [...pad, '-c:v', 'libx264', '-preset', 'medium', '-crf', crf, '-pix_fmt', 'yuv420p', ...fast];
}

module.exports = { registerV6, videoArgs };

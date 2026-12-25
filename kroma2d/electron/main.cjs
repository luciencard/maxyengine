const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { createMcpServer } = require('./mcp-server.cjs');
const mcpCfg = require('./mcp-configurator.cjs');
const { runCliBatch } = require('./cli-batch.cjs');
const { createCollabServer } = require('./collab-server.cjs');
const { registerV6, videoArgs: encoderArgs } = require('./studio-v6.cjs');

const collabServer = createCollabServer();

let mainWindow = null;
const videoSessions = new Map();
const pendingMcpCalls = new Map();
const MCP_TIMEOUT_MS = 180000; // l'IA et les simulations peuvent durer plusieurs dizaines de secondes

function getBridgePath() {
  const unpacked = path.join(__dirname, 'mcp-stdio-bridge.cjs').replace('app.asar', 'app.asar.unpacked');
  if (fs.existsSync(unpacked)) return unpacked;
  return path.join(__dirname, 'mcp-stdio-bridge.cjs');
}

const mcpServer = createMcpServer({
  onToolCall: (name, args) =>
    new Promise((resolve, reject) => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        reject(new Error('Interface Kroma2D Studio non disponible.'));
        return;
      }
      const callId = crypto.randomUUID();
      const timer = setTimeout(() => {
        pendingMcpCalls.delete(callId);
        reject(new Error(`Timeout MCP (${MCP_TIMEOUT_MS / 1000}s) pour l'outil ${name}`));
      }, MCP_TIMEOUT_MS);
      pendingMcpCalls.set(callId, { resolve, reject, timer });
      mainWindow.webContents.send('mcp:tool-call', { callId, name, args });
    }),
  onLog: (entry) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mcp:log', entry);
    }
  },
});

function findFfmpeg() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates = [
    path.join((globalThis.kromaRessources || process.resourcesPath) || '', 'bin', exe),
    path.join(__dirname, '../vendor/bin', exe),
    path.join((globalThis.kromaRessources || process.resourcesPath) || '', 'ffmpeg.exe'),
    path.join(__dirname, '../build/ffmpeg.exe'),
    'ffmpeg',
  ];
  try {
    const wingetPkgs = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkgs)) {
      for (const d of fs.readdirSync(wingetPkgs)) {
        if (d.toLowerCase().includes('ffmpeg')) {
          const pkgPath = path.join(wingetPkgs, d);
          for (const sd of fs.readdirSync(pkgPath)) {
            const binCandidate = path.join(pkgPath, sd, 'bin', 'ffmpeg.exe');
            if (fs.existsSync(binCandidate)) candidates.push(binCandidate);
          }
        }
      }
    }
  } catch { /* ignore */ }

  for (const bin of candidates) {
    if (!bin) continue;
    try {
      if (bin !== 'ffmpeg' && !fs.existsSync(bin)) continue;
      execFileSync(bin, ['-version'], { stdio: 'ignore', timeout: 4000 });
      return bin;
    } catch { /* next */ }
  }
  return null;
}

const FFMPEG_PATH = findFfmpeg();
registerV6({ getWindow: () => mainWindow, ffmpegPath: FFMPEG_PATH });
require('./studio-apex.cjs').registerApex({ getWindow: () => mainWindow });
require('./studio-omega.cjs').registerOmega({ getWindow: () => mainWindow, ffmpegPath: FFMPEG_PATH });
require('./studio-cut.cjs').registerCut({ getWindow: () => mainWindow, ffmpegPath: FFMPEG_PATH });
require('./render-queue.cjs').registerRenderQueue({ getWindow: () => mainWindow, finishVideo: (...a) => finishVideo(...a) });

// Headless CLI Batch Mode detection
const hasCliFlag = process.argv.some((a) => a === '--batch' || a === '--help');

function createWindow() {
  const iconPath = process.platform === 'win32' ? path.join(__dirname, '../build/icon.ico') : path.join((globalThis.kromaRessources || process.resourcesPath) || '', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#18181a',
    autoHideMenuBar: true,
    show: false,
    title: 'Kroma2D Studio — OMEGA Edition',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false, // un panneau détaché ou une sortie OBS continue quand la fenêtre est masquée
    },
  });
  // Seuls les panneaux détachés (page vide de la même origine) ouvrent une fenêtre ; les liens vont au navigateur.
  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url === 'about:blank' && /^kroma-/.test(frameName)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#18181a', minWidth: 420, minHeight: 320, parent: undefined, icon: fs.existsSync(iconPath) ? iconPath : undefined, webPreferences: { backgroundThrottling: false } } };
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) mainWindow.loadURL(devUrl);
  else mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  // Une toile géante non enregistrée n'est pas dans la sauvegarde automatique : on demande avant de fermer.
  let mayClose = false, quitting = false;
  app.on('before-quit', () => { quitting = true; });
  mainWindow.on('close', (e) => {
    if (mayClose || !mainWindow) return;
    e.preventDefault();
    const win = mainWindow, ask = win.webContents.executeJavaScript('window.__kromaUnsaved ? window.__kromaUnsaved() : ""').catch(() => '');
    Promise.race([ask, new Promise((r) => setTimeout(() => r(''), 1500))]).then(async (what) => {
      if (what && (await dialog.showMessageBox(win, { type: 'warning', title: 'Kroma2D Studio', message: String(what), detail: 'Enregistrez-la depuis Toile 8K, ou fermez sans la garder.', buttons: ['Revenir', 'Fermer sans enregistrer'], defaultId: 0, cancelId: 0, noLink: true })).response !== 1) { quitting = false; return; }
      mayClose = true;
      if (!win.isDestroyed()) win.close();
      if (quitting) app.quit(); // Cmd+Q sur Mac : la confirmation avait suspendu la fermeture de l'application
    });
  });

  mainWindow.on('closed', () => {
    for (const w of BrowserWindow.getAllWindows()) w.destroy(); // les panneaux détachés vivent avec la fenêtre principale
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  if (hasCliFlag) {
    let code = 1;
    try {
      const cliArgs = process.argv.slice(app.isPackaged ? 1 : 2);
      const res = runCliBatch(cliArgs, { ffmpegPath: FFMPEG_PATH });
      code = res === null ? 0 : res;
    } catch (err) {
      try { fs.writeSync(2, `[Kroma2D CLI] ${err.message || err}\n`); } catch { /* ignore */ }
      code = 1;
    }
    app.exit(code);
    return;
  }
  createWindow();
  await mcpServer.start(Number(process.env.KROMA_MCP_PORT) || 43210);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', async () => {
  await mcpServer.stop();
  await collabServer.stop();
});

app.on('window-all-closed', () => {
  for (const [id, session] of videoSessions.entries()) {
    try { fs.rmSync(session.dir, { recursive: true, force: true }); } catch { /* ignore */ }
    videoSessions.delete(id);
  }
  if (process.platform !== 'darwin') app.quit();
});

function mimeFromExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.bmp') return 'image/bmp';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

function getUserAssetsDir() {
  const dir = path.join(app.getPath('userData'), 'my-assets');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getAutosavePath() {
  const dir = path.join(app.getPath('userData'), 'autosave');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'recovery.k2d');
}

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'preferences.json');
}

// App Info
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  isElectron: true,
  ffmpegAvailable: Boolean(FFMPEG_PATH),
  ffmpegPath: FFMPEG_PATH,
  userDataPath: app.getPath('userData'),
}));

// Dialogs
ipcMain.handle('dialog:openImage', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Importer une image ou sprite sheet',
    properties: ['openFile'],
    filters: [
      { name: 'Images 2D', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  const filePath = res.filePaths[0];
  const buf = fs.readFileSync(filePath);
  return {
    canceled: false,
    filePath,
    name: path.basename(filePath),
    base64: buf.toString('base64'),
    mimeType: mimeFromExt(filePath),
  };
});

ipcMain.handle('dialog:openAudio', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Importer une piste audio (Voix, Musique, SFX)',
    properties: ['openFile'],
    filters: [
      { name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  const filePath = res.filePaths[0];
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.mp3' ? 'audio/mpeg' : ext === '.ogg' ? 'audio/ogg' : ext === '.wav' ? 'audio/wav' : 'application/octet-stream';
  const buf = fs.readFileSync(filePath);
  return {
    canceled: false,
    filePath,
    name: path.basename(filePath),
    base64: buf.toString('base64'),
    mimeType: mime,
  };
});

ipcMain.handle('dialog:openModel3D', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Importer un modèle 3D (.glb, .gltf, .obj)',
    properties: ['openFile'],
    filters: [
      { name: 'Modèles 3D', extensions: ['glb', 'gltf', 'obj'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  const filePath = res.filePaths[0];
  return {
    canceled: false,
    filePath,
    name: path.basename(filePath),
    base64: fs.readFileSync(filePath).toString('base64'),
  };
});

ipcMain.handle('dialog:openVideo', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Importer une vidéo pour Mocap / Rotoscopie',
    properties: ['openFile'],
    filters: [
      { name: 'Vidéos', extensions: ['mp4', 'webm', 'mov', 'mkv'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  const filePath = res.filePaths[0];
  const ext = path.extname(filePath).toLowerCase();
  return {
    canceled: false,
    filePath,
    name: path.basename(filePath),
    base64: fs.readFileSync(filePath).toString('base64'),
    mimeType: ext === '.webm' ? 'video/webm' : 'video/mp4',
  };
});

ipcMain.handle('dialog:openProject', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Ouvrir un projet Kroma2D Studio',
    properties: ['openFile'],
    filters: [
      { name: 'Projet Kroma2D Studio', extensions: ['k2d', 'p2d', 'json'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  const filePath = res.filePaths[0];
  return {
    canceled: false,
    filePath,
    name: path.basename(filePath),
    content: fs.readFileSync(filePath, 'utf8'),
  };
});

ipcMain.handle('dialog:saveFile', async (_event, opts = {}) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: opts.title || 'Exporter le fichier',
    defaultPath: opts.defaultPath || 'asset.png',
    filters: opts.filters || [{ name: 'Tous les fichiers', extensions: ['*'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  return { canceled: false, filePath: res.filePath };
});

ipcMain.handle('dialog:selectFolder', async (_event, opts = {}) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: opts.title || 'Choisir le dossier de destination',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  return { canceled: false, folderPath: res.filePaths[0] };
});

// File IO
ipcMain.handle('fs:writeFile', async (_event, payload) => {
  const { filePath, data, encoding } = payload;
  const buffer = typeof data === 'string'
    ? Buffer.from(data, encoding === 'base64' ? 'base64' : 'utf8')
    : Buffer.from(data);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
  return { ok: true, filePath, size: buffer.length };
});

ipcMain.handle('fs:writeMultipleFiles', async (_event, payload) => {
  const { folderPath, files } = payload;
  fs.mkdirSync(folderPath, { recursive: true });
  let count = 0;
  for (const f of files) {
    const outPath = path.join(folderPath, path.basename(f.name));
    const buf = typeof f.data === 'string'
      ? Buffer.from(f.data, f.encoding === 'base64' ? 'base64' : 'utf8')
      : Buffer.from(f.data);
    fs.writeFileSync(outPath, buf);
    count++;
  }
  return { ok: true, count, folderPath };
});

ipcMain.handle('fs:openInExplorer', async (_event, targetPath) => {
  if (targetPath && fs.existsSync(targetPath)) {
    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) await shell.openPath(targetPath);
    else shell.showItemInFolder(targetPath);
    return { ok: true };
  }
  return { ok: false };
});

// Auto-Save & Recovery
ipcMain.handle('autosave:write', async (_event, content) => {
  try {
    const file = getAutosavePath();
    fs.writeFileSync(file, content, 'utf8');
    return { ok: true, timestamp: Date.now() };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('autosave:read', async () => {
  try {
    const file = getAutosavePath();
    if (!fs.existsSync(file)) return { exists: false };
    const stat = fs.statSync(file);
    return { exists: true, timestamp: stat.mtimeMs, content: fs.readFileSync(file, 'utf8') };
  } catch {
    return { exists: false };
  }
});

ipcMain.handle('autosave:clear', async () => {
  try {
    const file = getAutosavePath();
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

// Preferences & Cache
ipcMain.handle('prefs:read', async () => {
  try {
    const p = getPrefsPath();
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
});

ipcMain.handle('prefs:write', async (_event, prefs) => {
  try {
    fs.writeFileSync(getPrefsPath(), JSON.stringify(prefs, null, 2), 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('cache:clear', async () => {
  let freedBytes = 0;
  try {
    const autoFile = getAutosavePath();
    if (fs.existsSync(autoFile)) {
      freedBytes += fs.statSync(autoFile).size;
      fs.unlinkSync(autoFile);
    }
    const tmp = os.tmpdir();
    for (const name of fs.readdirSync(tmp)) {
      if (name.startsWith('kroma2d-vid-') || name.startsWith('pixelforge-vid-')) {
        const dir = path.join(tmp, name);
        try {
          fs.rmSync(dir, { recursive: true, force: true });
          freedBytes += 1024;
        } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
  return { ok: true, freedBytes };
});

// Video Encoding (FFmpeg)
ipcMain.handle('video:start', async (_event, config) => {
  if (!FFMPEG_PATH) return { ok: false, error: 'FFmpeg introuvable sur le système.' };
  const sessionId = crypto.randomUUID();
  const dir = path.join(os.tmpdir(), `kroma2d-vid-${sessionId}`);
  fs.mkdirSync(dir, { recursive: true });
  videoSessions.set(sessionId, {
    dir,
    fps: Math.max(1, Math.min(120, Math.round(config.fps || 24))),
    format: config.format || 'mp4',
    codec: config.codec || (config.format === 'webm' ? 'vp9' : 'h264'),
    quality: config.quality || 'high',
    outputPath: config.outputPath,
    frameCount: 0,
  });
  return { ok: true, sessionId };
});

ipcMain.handle('video:pushFrame', async (_event, payload) => {
  const { sessionId, frameIndex, pngBytes } = payload;
  const session = videoSessions.get(sessionId);
  if (!session) return { ok: false, error: 'Session vidéo invalide.' };
  const idx = String(frameIndex).padStart(6, '0');
  const buf = typeof pngBytes === 'string' ? Buffer.from(pngBytes, 'base64') : Buffer.from(pngBytes);
  fs.writeFileSync(path.join(session.dir, `frame_${idx}.png`), buf);
  session.frameCount = Math.max(session.frameCount, frameIndex);
  return { ok: true };
});

function runFfmpeg(args, onProc) {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG_PATH, args, { windowsHide: true });
    if (onProc && proc.pid) onProc(proc.pid);
    let stderr = '';
    proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve({ ok: true, stderr });
      else reject(new Error(`FFmpeg code ${code}: ${stderr.slice(-600)}`));
    });
  });
}

/** Assemble des images numérotées (et le son) en un fichier. Partagé par les exports directs et la file de rendu. */
async function finishVideo(session, targetPath, audioTracks = [], onProc) {
  const inputPattern = path.join(session.dir, 'frame_%06d.png');
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const crfMap = { low: '28', medium: '22', high: '17', lossless: '12' };
  const crf = crfMap[session.quality] || '18';

  // Prepare audio input files if any non-muted tracks are provided
  const validAudio = [];
  if (['mp4', 'webm', 'mov'].includes(session.format) && Array.isArray(audioTracks)) {
    audioTracks.forEach((tr, idx) => {
      if (tr.muted) return;
      let audioPath = tr.filePath;
      if ((!audioPath || !fs.existsSync(audioPath)) && tr.base64) {
        audioPath = path.join(session.dir, `audio_${idx}${tr.ext || '.wav'}`);
        fs.writeFileSync(audioPath, Buffer.from(tr.base64, 'base64'));
      }
      if (audioPath && fs.existsSync(audioPath)) {
        validAudio.push({ ...tr, resolvedPath: audioPath });
      }
    });
  }

  let args;
  if (['mp4', 'webm', 'mov'].includes(session.format)) {
    const inputs = ['-y', '-framerate', String(session.fps), '-start_number', '1', '-i', inputPattern];
    validAudio.forEach((a) => inputs.push('-i', a.resolvedPath));

    const videoArgs = encoderArgs(session, crf);

    if (validAudio.length > 0) {
      const filterParts = [];
      const labels = [];
      validAudio.forEach((a, i) => {
        const inpIdx = i + 1;
        const chain = [];
        const tStart = Math.max(0, Number(a.trimStartSec || 0));
        const tEnd = Number(a.trimEndSec || 0);
        if (tStart > 0 || tEnd > tStart) {
          chain.push(tEnd > tStart ? `atrim=start=${tStart}:end=${tEnd}` : `atrim=start=${tStart}`);
          chain.push('asetpts=PTS-STARTPTS');
        }
        const vol = Math.max(0, Math.min(2, Number(a.volume ?? 1)));
        chain.push(`volume=${vol.toFixed(2)}`);
        if (a.fadeInSec > 0) chain.push(`afade=t=in:st=0:d=${Number(a.fadeInSec).toFixed(2)}`);
        if (a.fadeOutSec > 0 && tEnd > tStart) {
          const st = Math.max(0, (tEnd - tStart) - Number(a.fadeOutSec));
          chain.push(`afade=t=out:st=${st.toFixed(2)}:d=${Number(a.fadeOutSec).toFixed(2)}`);
        }
        const delayMs = Math.max(0, Math.round(Number(a.startSec || 0) * 1000));
        if (delayMs > 0) chain.push(`adelay=${delayMs}|${delayMs}`);
        const lbl = `a${i}`;
        filterParts.push(`[${inpIdx}:a]${chain.join(',')}[${lbl}]`);
        labels.push(`[${lbl}]`);
      });
      const mixFilter = validAudio.length === 1
        ? `${filterParts[0].replace('[a0]', '[aout]')}`
        : `${filterParts.join(';')};${labels.join('')}amix=inputs=${validAudio.length}:duration=longest:normalize=0[aout]`;

      const audioCodec = session.format === 'webm' ? ['-c:a', 'libopus', '-b:a', '160k'] : session.format === 'mov' ? ['-c:a', 'pcm_s24le'] : ['-c:a', 'aac', '-b:a', '192k'];
      args = [...inputs, '-filter_complex', mixFilter, '-map', '0:v', '-map', '[aout]', ...videoArgs, ...audioCodec, '-shortest', targetPath];
    } else {
      args = [...inputs, ...videoArgs, targetPath];
    }
  } else if (session.format === 'webp') {
    args = ['-y', '-framerate', String(session.fps), '-start_number', '1', '-i', inputPattern, '-vcodec', 'libwebp', '-lossless', session.quality === 'lossless' ? '1' : '0', '-q:v', session.quality === 'low' ? '70' : '92', '-loop', '0', targetPath];
  } else {
    const palettePath = path.join(session.dir, 'palette.png');
    await runFfmpeg(['-y', '-framerate', String(session.fps), '-start_number', '1', '-i', inputPattern, '-vf', 'palettegen=stats_mode=diff:reserve_transparent=1', palettePath], onProc);
    args = ['-y', '-framerate', String(session.fps), '-start_number', '1', '-i', inputPattern, '-i', palettePath, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle', targetPath];
  }
  await runFfmpeg(args, onProc);
}

ipcMain.handle('video:finish', async (_event, payload) => {
  const { sessionId, outputPath, audioTracks = [] } = payload;
  const session = videoSessions.get(sessionId);
  if (!session) return { ok: false, error: 'Session vidéo introuvable.' };
  const targetPath = outputPath || session.outputPath;

  try {
    await finishVideo(session, targetPath, audioTracks);
    const stat = fs.statSync(targetPath);
    return { ok: true, outputPath: targetPath, size: stat.size };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  } finally {
    try { fs.rmSync(session.dir, { recursive: true, force: true }); } catch { /* ignore */ }
    videoSessions.delete(sessionId);
  }
});

ipcMain.handle('video:cancel', async (_event, sessionId) => {
  const session = videoSessions.get(sessionId);
  if (session) {
    try { fs.rmSync(session.dir, { recursive: true, force: true }); } catch { /* ignore */ }
    videoSessions.delete(sessionId);
  }
  return { ok: true };
});

// User Assets
ipcMain.handle('userAssets:list', async () => {
  const dir = getUserAssetsDir();
  const items = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    try { items.push(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); } catch { /* ignore */ }
  }
  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return items;
});

ipcMain.handle('userAssets:save', async (_event, asset) => {
  const dir = getUserAssetsDir();
  const safeId = String(asset.id || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '');
  const entry = { ...asset, id: safeId, createdAt: asset.createdAt || Date.now() };
  fs.writeFileSync(path.join(dir, `${safeId}.json`), JSON.stringify(entry), 'utf8');
  return { ok: true, id: safeId };
});

ipcMain.handle('userAssets:delete', async (_event, id) => {
  const dir = getUserAssetsDir();
  const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, '');
  const target = path.join(dir, `${safeId}.json`);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  return { ok: true };
});

// Local Plugins (Script Studio)
function getPluginsDir() {
  const dir = path.join(app.getPath('userData'), 'plugins');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

ipcMain.handle('plugins:list', async () => {
  const dir = getPluginsDir();
  const items = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    try { items.push(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); } catch { /* ignore */ }
  }
  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return items;
});

ipcMain.handle('plugins:save', async (_event, plugin) => {
  const dir = getPluginsDir();
  const safeId = String(plugin.id || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '');
  const entry = { ...plugin, id: safeId, createdAt: plugin.createdAt || Date.now() };
  fs.writeFileSync(path.join(dir, `${safeId}.json`), JSON.stringify(entry, null, 2), 'utf8');
  return { ok: true, id: safeId };
});

ipcMain.handle('plugins:delete', async (_event, id) => {
  const dir = getPluginsDir();
  const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, '');
  const target = path.join(dir, `${safeId}.json`);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  return { ok: true };
});

// Batch Folder Helpers
ipcMain.handle('batch:listImages', async (_event, folderPath) => {
  try {
    if (!folderPath || !fs.existsSync(folderPath)) return { ok: false, files: [], error: 'Dossier introuvable' };
    const exts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']);
    const files = fs.readdirSync(folderPath)
      .filter((f) => exts.has(path.extname(f).toLowerCase()))
      .sort()
      .map((f) => ({ name: f, filePath: path.join(folderPath, f) }));
    return { ok: true, files };
  } catch (err) {
    return { ok: false, files: [], error: String(err.message || err) };
  }
});

ipcMain.handle('batch:readImage', async (_event, filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: 'Fichier introuvable' };
    return { ok: true, base64: fs.readFileSync(filePath).toString('base64'), mimeType: mimeFromExt(filePath) };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// v5.0 LAN Collaboration Server & System Memory Telemetry
ipcMain.handle('collab:host', async (_event, port) => collabServer.start(port || 43211));
ipcMain.handle('collab:stop', async () => collabServer.stop());
ipcMain.handle('collab:status', () => collabServer.getState());
ipcMain.handle('system:memory', () => {
  const mem = process.memoryUsage();
  return {
    rssMb: Math.round(mem.rss / (1024 * 1024)),
    heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
  };
});

// MCP Server & 1-Click Client Configurator
ipcMain.handle('mcp:status', () => ({ ...mcpServer.getState(), bridgePath: getBridgePath() }));
ipcMain.handle('mcp:start', async (_event, port) => ({ ...(await mcpServer.start(port || 43210)), bridgePath: getBridgePath() }));
ipcMain.handle('mcp:stop', async () => ({ ...(await mcpServer.stop()), ok: true, bridgePath: getBridgePath() }));
ipcMain.handle('mcp:clients', () => mcpCfg.listClients({ port: mcpServer.getState().port }));
ipcMain.handle('mcp:connect', async (_event, clientId) => {
  if (!mcpServer.getState().running) await mcpServer.start(43210);
  return mcpCfg.connectClient(clientId, { port: mcpServer.getState().port });
});
ipcMain.handle('mcp:disconnect', (_event, clientId) => mcpCfg.disconnectClient(clientId, { port: mcpServer.getState().port }));
ipcMain.handle('mcp:genericConfigs', () => mcpCfg.getGenericConfigs({ port: mcpServer.getState().port, bridgePath: getBridgePath() }));
ipcMain.on('mcp:tool-result', (_event, payload) => {
  const { callId, result } = payload || {};
  const pending = pendingMcpCalls.get(callId);
  if (!pending) return;
  clearTimeout(pending.timer);
  pendingMcpCalls.delete(callId);
  pending.resolve(result);
});

/** Ouvre n'importe quel document reconnu par les importeurs. */
/** Lecture d'un fichier nommé par un agent MCP : uniquement les formats que l'application sait importer. */
ipcMain.handle('file:readImport', async (_event, filePath) => {
  if (!/\.(ase|aseprite|psd|svg|json|tmj|gif|apng|png|webp|jpe?g|bmp|k2d|p2d|wav|mp3|ogg|flac|m4a|k2dplugin)$/i.test(filePath)) throw new Error('Type de fichier non pris en charge');
  return { name: path.basename(filePath), data: new Uint8Array(await fs.promises.readFile(filePath)) };
});

ipcMain.handle('dialog:openAny', async (_event, { title, name, extensions, multiple } = {}) => {
  const res = await dialog.showOpenDialog(mainWindow, { title: title || 'Importer', properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'], filters: [{ name: name || 'Fichiers', extensions: extensions || ['*'] }] });
  if (res.canceled) return { canceled: true, files: [] };
  return { canceled: false, files: res.filePaths.map((p) => ({ name: path.basename(p), path: p, data: new Uint8Array(fs.readFileSync(p)) })) };
});

/** File de rendu : chaque tâche est calculée par une fenêtre cachée séparée puis encodée par FFmpeg en priorité basse. Les images déjà faites sont gardées sur disque : une tâche interrompue reprend où elle en était. */
const { app, BrowserWindow, ipcMain, Notification, powerSaveBlocker } = require('electron');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), crypto = require('node:crypto'), fsp = fs.promises;
const pad = (i) => `frame_${String(i + 1).padStart(6, '0')}.png`, now = () => Date.now();
const autoWorkers = () => Math.max(1, Math.min(3, Math.floor(os.totalmem() / 5e9), Math.floor(os.cpus().length / 4)));

function registerRenderQueue({ getWindow, finishVideo, root = path.join(app.getPath('userData'), 'file-de-rendu') }) {
  const jobs = [], crew = new Map(); let max = autoWorkers(), keep = null, sayT = 0;
  const dir = (j) => path.join(root, j.id), pub = (j) => { const { times, ...q } = j; const left = j.total - j.done, d = times && times.length > 1 ? (times[times.length - 1] - times[0]) / (times.length - 1) : 0; return { ...q, eta: j.status === 'run' && d ? Math.round((left * d) / 1000) : null }; };
  const state = () => ({ jobs: jobs.map(pub), workers: max, active: crew.size });
  const say = (force) => { const t = now(); if (!force && t - sayT < 150) return; sayT = t; const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('rq:state', state()); };
  const save = (j) => { try { fs.writeFileSync(path.join(dir(j), 'tache.json'), JSON.stringify({ ...j, times: undefined })); } catch { /* le dossier vient d'être retiré */ } };
  const have = (j) => { try { return new Set(fs.readdirSync(path.join(dir(j), 'images')).filter((f) => f.endsWith('.png')).map((f) => Number(f.slice(6, 12)) - 1)); } catch { return new Set(); } };
  // Tâches d'une session précédente : elles attendent un « Reprendre », rien ne démarre tout seul.
  try { for (const d of fs.readdirSync(root)) { try { const j = JSON.parse(fs.readFileSync(path.join(root, d, 'tache.json'), 'utf8')); if (j.id !== d) continue; if (['run', 'wait', 'encode'].includes(j.status)) j.status = 'pause'; if (j.status !== 'ok') j.done = have(j).size; jobs.push(j); } catch { /* dossier incomplet */ } } jobs.sort((a, b) => a.at - b.at); } catch { /* aucune file */ }
  const low = (pid) => { try { os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* droits insuffisants : sans gravité */ } };
  const notify = (title, body) => { try { if (Notification.isSupported()) new Notification({ title, body, silent: false }).show(); } catch { /* pas de notifications */ } };
  const close = (id) => { const c = crew.get(id); crew.delete(id); if (c) { clearInterval(c.watch); if (!c.win.isDestroyed()) c.win.destroy(); } };
  const fail = (j, error) => { close(j.id); if (j.status === 'ok' || j.status === 'pause' || !jobs.includes(j)) return; j.attempts++; j.error = String(error).slice(0, 400); j.status = j.attempts < 3 ? 'wait' : 'error'; j.done = have(j).size; j.times = []; save(j); if (j.status === 'error') notify('Rendu interrompu', `${j.name} : ${j.error.slice(0, 120)}`); say(true); pump(); };
  function pump() {
    while (crew.size < max) { const j = jobs.find((q) => q.status === 'wait' && !crew.has(q.id)); if (!j) break; start(j); }
    if (crew.size && keep === null) keep = powerSaveBlocker.start('prevent-app-suspension'); if (!crew.size && keep !== null) { powerSaveBlocker.stop(keep); keep = null; }
  }
  function start(j) {
    j.status = 'run'; j.times = []; j.started = now(); const win = new BrowserWindow({ show: false, width: 640, height: 360, skipTaskbar: true, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false } });
    const c = { win, beat: now(), watch: setInterval(() => { if (now() - c.beat > 120000) fail(j, 'Le rendu ne répond plus depuis 2 minutes'); }, 5000) }; crew.set(j.id, c); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('render-process-gone', (_e, d) => fail(j, `Le processus de rendu s'est arrêté (${d.reason})`)); win.webContents.once('did-finish-load', () => low(win.webContents.getOSProcessId()));
    win.loadFile(path.join(__dirname, '../dist/index.html'), { query: { rendu: j.id } }).catch((e) => { if (crew.get(j.id) === c) fail(j, e.message); }); say(true);
  }
  const mine = (e, id) => { const c = crew.get(id), j = jobs.find((q) => q.id === id); if (!c || !j || c.win.webContents !== e.sender) throw new Error('Tâche arrêtée'); c.beat = now(); return j; };
  const add = async (p) => { const j = { id: crypto.randomUUID(), name: String(p.name || 'Rendu').slice(0, 120), kind: p.kind, params: p.params || {}, fmt: p.fmt, fps: Math.max(1, Math.min(120, p.fps || 24)), w: Math.round(p.w || 0), h: Math.round(p.h || 0), total: Math.max(1, Math.round(p.total || 1)), done: 0, status: p.paused ? 'pause' : 'wait', attempts: 0, error: '', output: p.output, audio: p.audio || [], at: now(), ms: 0 };
    if (!['anim', 'scene', 'sheet', 'look', 'game'].includes(j.kind)) throw new Error('Type de rendu inconnu'); if (!j.output || !path.isAbsolute(j.output)) throw new Error('Emplacement de sortie manquant'); if (j.w > 8192 || j.h > 8192 || j.total > 100000) throw new Error('Rendu trop grand (8192 px et 100 000 images au plus)');
    await fsp.mkdir(path.join(dir(j), 'images'), { recursive: true }); await fsp.writeFile(path.join(dir(j), 'projet.k2d'), p.project); jobs.push(j); save(j); say(true); pump(); return j.id; };
  const drop = async (id) => { const i = jobs.findIndex((q) => q.id === id); if (i < 0) return; const [j] = jobs.splice(i, 1); close(j.id); await fsp.rm(dir(j), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); say(true); pump(); };
  const act = async (id, what) => { if (what === 'clear') { for (const j of jobs.filter((q) => q.status === 'ok')) await drop(j.id); return; } if (what === 'pause-all' || what === 'resume-all') { for (const j of [...jobs]) await act(j.id, what.slice(0, -4)); return; } const j = jobs.find((q) => q.id === id); if (!j) throw new Error('Tâche introuvable');
    if (what === 'pause' && (j.status === 'run' || j.status === 'wait')) { j.status = 'pause'; close(j.id); j.done = have(j).size; } else if (what === 'resume' && (j.status === 'pause' || j.status === 'error')) { j.status = 'wait'; j.attempts = 0; j.error = ''; } else if (what === 'remove') return drop(id); else if (what === 'first') { jobs.splice(jobs.indexOf(j), 1); jobs.unshift(j); } save(j); say(true); pump(); };
  const wrap = (fn) => async (...a) => { try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { ok: false, error: String(e.message || e) }; } };
  ipcMain.handle('rq:add', wrap(async (_e, p) => ({ id: await add(p) }))); ipcMain.handle('rq:state', () => state()); ipcMain.handle('rq:act', wrap(async (_e, p) => { await act(p.id, p.what); return state(); }));
  ipcMain.handle('rq:workers', wrap(async (_e, n) => { max = Math.max(1, Math.min(4, Math.round(n) || autoWorkers())); pump(); say(true); return state(); }));
  ipcMain.handle('rq:job', wrap(async (e, id) => { const j = mine(e, id); return { job: pub(j), have: [...have(j)], project: await fsp.readFile(path.join(dir(j), 'projet.k2d'), 'utf8') }; }));
  ipcMain.handle('rq:frame', wrap(async (e, p) => { const j = mine(e, p.id), f = path.join(dir(j), 'images', pad(p.i)); await fsp.writeFile(`${f}.tmp`, Buffer.from(p.png)); await fsp.rename(`${f}.tmp`, f); j.done++; j.times.push(now()); if (j.times.length > 40) j.times.shift(); say(); return {}; }));
  ipcMain.handle('rq:file', wrap(async (e, p) => { const j = mine(e, p.id); if (!/^\.[a-z0-9.]{1,20}$/.test(p.suffix)) throw new Error('Nom refusé'); await fsp.mkdir(path.dirname(j.output), { recursive: true }); await fsp.writeFile(j.output.replace(/\.[^.\\/]+$/, '') + p.suffix, typeof p.data === 'string' ? p.data : Buffer.from(p.data)); return {}; }));
  ipcMain.handle('rq:fail', wrap(async (e, p) => { const j = mine(e, p.id); fail(j, p.error); return {}; }));
  ipcMain.handle('rq:done', wrap(async (e, id) => { const j = mine(e, id); setImmediate(() => void finish(j)); return {}; }));
  async function finish(j) {
    try { if (j.kind !== 'sheet') { const got = have(j); for (let i = 0; i < j.total; i++) if (!got.has(i)) throw new Error(`Image ${i + 1} manquante`); j.status = 'encode'; const c = crew.get(j.id); if (c) { clearInterval(c.watch); if (!c.win.isDestroyed()) c.win.destroy(); } say(true); const images = path.join(dir(j), 'images');
        if (j.fmt === 'png-seq') { await fsp.mkdir(j.output, { recursive: true }); for (let i = 0; i < j.total; i++) await fsp.copyFile(path.join(images, pad(i)), path.join(j.output, pad(i))); } else { const part = path.join(dir(j), `sortie.${j.fmt === 'apng' ? 'png' : j.fmt}`); await finishVideo({ dir: images, fps: j.fps, format: j.fmt, codec: j.fmt === 'webm' ? 'vp9' : j.fmt === 'mov' ? 'prores4444' : 'h264', quality: 'high' }, part, j.audio, low); if (!jobs.includes(j)) return; await fsp.mkdir(path.dirname(j.output), { recursive: true }); await fsp.copyFile(part, j.output); } }
      if (!jobs.includes(j)) return; j.status = 'ok'; j.done = j.total; j.ms = now() - j.started; j.error = ''; const st = await fsp.stat(j.output).catch(() => null); j.bytes = st && st.isFile() ? st.size : 0; close(j.id); save(j); await fsp.rm(path.join(dir(j), 'images'), { recursive: true, force: true }).catch(() => {}); await fsp.rm(path.join(dir(j), 'projet.k2d'), { force: true }).catch(() => {});
      const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('rq:end', pub(j)); if (!jobs.some((q) => ['run', 'wait', 'encode'].includes(q.status))) notify('File de rendu terminée', `${jobs.filter((q) => q.status === 'ok').length} rendu(s) prêts. Dernier : ${j.name}`); say(true); pump();
    } catch (e) { fail(j, e.message); }
  }
  app.on('before-quit', () => { for (const j of jobs) if (j.status === 'run') save({ ...j, status: 'pause' }); });
  return { state, add, act, workerWindows: () => new Set([...crew.values()].map((c) => c.win)) };
}
module.exports = { registerRenderQueue, autoWorkers };

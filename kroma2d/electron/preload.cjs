const { contextBridge, ipcRenderer } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Cache disque synchrone des tuiles de la toile géante : un dossier par session, vidé à la fermeture.
const tileRoot = path.join(os.tmpdir(), 'kroma2d-tuiles'), tileDir = path.join(tileRoot, String(process.pid)), tileFile = (k) => path.join(tileDir, String(k).replace(/[^\w-]/g, '_'));
let tilesReady = false;
const tileStart = () => { if (tilesReady) return; tilesReady = true; try { for (const d of fs.readdirSync(tileRoot)) { try { process.kill(Number(d), 0); } catch (e) { if (e.code === 'ESRCH') fs.rmSync(path.join(tileRoot, d), { recursive: true, force: true }); } } } catch { /* premier lancement */ } fs.mkdirSync(tileDir, { recursive: true }); };
window.addEventListener('beforeunload', () => { try { fs.rmSync(tileDir, { recursive: true, force: true }); tilesReady = false; } catch { /* nettoyé au prochain lancement */ } });

contextBridge.exposeInMainWorld('kromaAPI', {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  openImage: () => ipcRenderer.invoke('dialog:openImage'),
  openAudio: () => ipcRenderer.invoke('dialog:openAudio'),
  openModel3D: () => ipcRenderer.invoke('dialog:openModel3D'),
  openVideo: () => ipcRenderer.invoke('dialog:openVideo'),
  openProject: () => ipcRenderer.invoke('dialog:openProject'),
  saveFile: (opts) => ipcRenderer.invoke('dialog:saveFile', opts),
  selectFolder: (opts) => ipcRenderer.invoke('dialog:selectFolder', opts),
  writeFile: (payload) => ipcRenderer.invoke('fs:writeFile', payload),
  writeMultipleFiles: (payload) => ipcRenderer.invoke('fs:writeMultipleFiles', payload),
  openInExplorer: (targetPath) => ipcRenderer.invoke('fs:openInExplorer', targetPath),

  // Auto-save & prefs & cache
  autosaveWrite: (content) => ipcRenderer.invoke('autosave:write', content),
  autosaveRead: () => ipcRenderer.invoke('autosave:read'),
  autosaveClear: () => ipcRenderer.invoke('autosave:clear'),
  prefsRead: () => ipcRenderer.invoke('prefs:read'),
  prefsWrite: (prefs) => ipcRenderer.invoke('prefs:write', prefs),
  cacheClear: () => ipcRenderer.invoke('cache:clear'),

  // Video
  videoStart: (config) => ipcRenderer.invoke('video:start', config),
  videoPushFrame: (payload) => ipcRenderer.invoke('video:pushFrame', payload),
  videoFinish: (payload) => ipcRenderer.invoke('video:finish', payload),
  videoCancel: (sessionId) => ipcRenderer.invoke('video:cancel', sessionId),

  // User Assets & Local Plugins & Batch Folder Helpers
  listUserAssets: () => ipcRenderer.invoke('userAssets:list'),
  saveUserAsset: (asset) => ipcRenderer.invoke('userAssets:save', asset),
  deleteUserAsset: (id) => ipcRenderer.invoke('userAssets:delete', id),
  listPlugins: () => ipcRenderer.invoke('plugins:list'),
  savePlugin: (plugin) => ipcRenderer.invoke('plugins:save', plugin),
  deletePlugin: (id) => ipcRenderer.invoke('plugins:delete', id),
  listImagesInFolder: (folderPath) => ipcRenderer.invoke('batch:listImages', folderPath),
  readImageBase64: (filePath) => ipcRenderer.invoke('batch:readImage', filePath),

  // v6 : IA locale, coffre de ressources, codecs
  aiRun: (task, args, tag) => ipcRenderer.invoke('ai:run', { task, args, tag }),
  aiCancel: () => ipcRenderer.invoke('ai:cancel'),
  aiGpus: () => ipcRenderer.invoke('ai:gpus'),
  onAiProgress: (cb) => { const l = (_e, p) => cb(p); ipcRenderer.on('ai:progress', l); return () => ipcRenderer.removeListener('ai:progress', l); },
  onAiLog: (cb) => { const l = (_e, m) => cb(m); ipcRenderer.on('ai:log', l); return () => ipcRenderer.removeListener('ai:log', l); },
  modelsStatus: () => ipcRenderer.invoke('models:status'),
  modelsDownload: () => ipcRenderer.invoke('models:download'),
  modelsCancel: () => ipcRenderer.invoke('models:cancel'),
  modelsImport: (folder) => ipcRenderer.invoke('models:import', folder),
  onModelsProgress: (cb) => { const l = (_e, p) => cb(p); ipcRenderer.on('models:progress', l); return () => ipcRenderer.removeListener('models:progress', l); },
  vaultList: (rel) => ipcRenderer.invoke('vault:list', rel),
  vaultRead: (rel) => ipcRenderer.invoke('vault:read', rel),
  vaultSize: (rel) => ipcRenderer.invoke('vault:size', rel),
  vaultReadRange: (rel, start, end) => ipcRenderer.invoke('vault:readRange', rel, start, end),
  vaultSummary: () => ipcRenderer.invoke('vault:summary'),
  vaultCredits: () => ipcRenderer.invoke('vault:credits'),
  ttsPhonemes: (p) => ipcRenderer.invoke('tts:phonemes', p),
  rqAdd: (p) => ipcRenderer.invoke('rq:add', p),
  rqState: () => ipcRenderer.invoke('rq:state'),
  rqAct: (p) => ipcRenderer.invoke('rq:act', p),
  rqWorkers: (n) => ipcRenderer.invoke('rq:workers', n),
  rqJob: (id) => ipcRenderer.invoke('rq:job', id),
  rqFrame: (p) => ipcRenderer.invoke('rq:frame', p),
  rqFile: (p) => ipcRenderer.invoke('rq:file', p),
  rqDone: (id) => ipcRenderer.invoke('rq:done', id),
  rqFail: (p) => ipcRenderer.invoke('rq:fail', p),
  onRqState: (cb) => { const l = (_e, s) => cb(s); ipcRenderer.on('rq:state', l); return () => ipcRenderer.removeListener('rq:state', l); },
  onRqEnd: (cb) => { const l = (_e, j) => cb(j); ipcRenderer.on('rq:end', l); return () => ipcRenderer.removeListener('rq:end', l); },
  gameDesktop: (p) => ipcRenderer.invoke('game:desktop', p),
  onGameProgress: (cb) => { const l = (_e, p) => cb(p); ipcRenderer.on('game:progress', l); return () => ipcRenderer.removeListener('game:progress', l); },
  audioEncode: (p) => ipcRenderer.invoke('audio:encode', p),
  audioDecode: (p) => ipcRenderer.invoke('audio:decode', p),
  videoPickFrames: (p) => ipcRenderer.invoke('video:pickFrames', p),
  videoEncoders: () => ipcRenderer.invoke('video:encoders'),

  // Apex : import universel, cache de tuiles, sortie en direct, diagnostic
  readImport: (p) => ipcRenderer.invoke('file:readImport', p),
  openAny: (o) => ipcRenderer.invoke('dialog:openAny', o),
  tilePut: (k, d) => { tileStart(); fs.writeFileSync(tileFile(k), d); },
  tileGet: (k) => { try { return new Uint8Array(fs.readFileSync(tileFile(k))); } catch { return undefined; } },
  tileDelete: (k) => { try { fs.unlinkSync(tileFile(k)); } catch { /* déjà absent */ } },
  liveStart: (p) => ipcRenderer.invoke('live:start', p),
  liveStop: () => ipcRenderer.invoke('live:stop'),
  liveState: () => ipcRenderer.invoke('live:state'),
  liveFrame: (b) => ipcRenderer.send('live:frame', b),
  liveParams: (v, osc) => ipcRenderer.send('live:params', v, osc),
  healthVault: (o) => ipcRenderer.invoke('health:vault', o),
  healthRepair: (f) => ipcRenderer.invoke('health:repair', f),
  healthGpu: () => ipcRenderer.invoke('health:gpu'),
  onHealthProgress: (cb) => { const l = (_e, p) => cb(p); ipcRenderer.on('health:progress', l); return () => ipcRenderer.removeListener('health:progress', l); },

  // Montage vidéo
  cut: (what, p) => (/^(pick|open|strip|peaks|silences|keep|render|cancel)$/.test(what) ? ipcRenderer.invoke(`cut:${what}`, p) : Promise.resolve({ ok: false, error: 'Action inconnue' })),
  onCutProgress: (cb) => { const l = (_e, p) => cb(p); ipcRenderer.on('cut:progress', l); return () => ipcRenderer.removeListener('cut:progress', l); },

  // MCP
  mcpStatus: () => ipcRenderer.invoke('mcp:status'),
  mcpStart: (port) => ipcRenderer.invoke('mcp:start', port),
  mcpStop: () => ipcRenderer.invoke('mcp:stop'),
  mcpListClients: () => ipcRenderer.invoke('mcp:clients'),
  mcpConnectClient: (clientId) => ipcRenderer.invoke('mcp:connect', clientId),
  mcpDisconnectClient: (clientId) => ipcRenderer.invoke('mcp:disconnect', clientId),
  mcpGetGenericConfigs: () => ipcRenderer.invoke('mcp:genericConfigs'),
  onMcpToolCall: (cb) => {
    const listener = (_event, req) => cb(req);
    ipcRenderer.on('mcp:tool-call', listener);
    return () => ipcRenderer.removeListener('mcp:tool-call', listener);
  },
  sendMcpToolResult: (payload) => ipcRenderer.send('mcp:tool-result', payload),
  onMcpLog: (cb) => {
    const listener = (_event, entry) => cb(entry);
    ipcRenderer.on('mcp:log', listener);
    return () => ipcRenderer.removeListener('mcp:log', listener);
  },

  // v5.0 Collab LAN & Telemetry
  collabHost: (port) => ipcRenderer.invoke('collab:host', port),
  collabStop: () => ipcRenderer.invoke('collab:stop'),
  collabStatus: () => ipcRenderer.invoke('collab:status'),
  getSystemMemory: () => ipcRenderer.invoke('system:memory'),
});

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('studio', {
  platform: process.platform,
  version: () => ipcRenderer.invoke('app:version'),
  langue: (code) => ipcRenderer.send('app:langue', code),
  memory: async () => { const m = await process.getProcessMemoryInfo(); return { process: m.residentSet || m.private }; },
  recent: () => ipcRenderer.invoke('recent:list'),
  removeRecent: (dir) => ipcRenderer.invoke('recent:remove', dir),
  pickFolder: (title) => ipcRenderer.invoke('dialog:pickFolder', title),
  defaultLocation: () => ipcRenderer.invoke('app:defaultLocation'),
  createProject: (opts) => ipcRenderer.invoke('project:create', opts),
  openProject: (dir) => ipcRenderer.invoke('project:open', dir),
  openAny: () => ipcRenderer.invoke('project:openAny'),
  readProject: (dir) => ipcRenderer.invoke('project:read', dir),
  exportProject: (dir, name) => ipcRenderer.invoke('project:export', dir, name),
  exportGame: (dir) => ipcRenderer.invoke('export:game', dir),
  exporter: {
    defaults: (dir) => ipcRenderer.invoke('export:defaults', dir),
    check: (dir, target, opts) => ipcRenderer.invoke('export:check', dir, target, opts),
    run: (dir, target, opts, icon, out) => ipcRenderer.invoke('export:run', dir, target, opts, icon, out),
    pickDir: (from) => ipcRenderer.invoke('export:pickDir', from),
    open: (file) => ipcRenderer.invoke('export:open', file),
    keyInfo: (id) => ipcRenderer.invoke('export:keyInfo', id),
    keySave: (id, pass) => ipcRenderer.invoke('export:keySave', id, pass),
    keyLoad: (id, pass) => ipcRenderer.invoke('export:keyLoad', id, pass),
    xcode: () => ipcRenderer.invoke('xcode:status'),
    xcodeRun: (dir, action) => ipcRenderer.invoke('xcode:run', dir, action)
  },
  onExportProgress: (cb) => ipcRenderer.on('export:progress', (_e, text, pct) => cb(text, pct)),
  cpp: {
    status: () => ipcRenderer.invoke('cpp:status'),
    install: () => ipcRenderer.invoke('cpp:install'),
    onProgress: (cb) => ipcRenderer.on('cpp:progress', (_e, p) => cb(p)),
    warm: () => ipcRenderer.invoke('cpp:warm'),
    template: (type, name) => ipcRenderer.invoke('cpp:template', type, name),
    check: (dir, rel, source) => ipcRenderer.invoke('cpp:check', dir, rel, source),
    compile: (dir, rel) => ipcRenderer.invoke('cpp:compile', dir, rel)
  },
  cs: {
    status: () => ipcRenderer.invoke('cs:status'),
    install: () => ipcRenderer.invoke('cs:install'),
    onProgress: (cb) => ipcRenderer.on('cs:progress', (_e, p) => cb(p)),
    warm: () => ipcRenderer.invoke('cs:warm'),
    template: (type, name) => ipcRenderer.invoke('cs:template', type, name),
    check: (dir, rel, source) => ipcRenderer.invoke('cs:check', dir, rel, source),
    compile: (dir, rel) => ipcRenderer.invoke('cs:compile', dir, rel)
  },
  playArchive: (dir, spec) => ipcRenderer.invoke('play:archive', dir, spec),
  importAssets: (dir, folder) => ipcRenderer.invoke('assets:import', dir, folder),
  importPaths: (dir, folder, paths) => ipcRenderer.invoke('assets:importPaths', dir, folder, paths),
  pathForFile: (file) => webUtils.getPathForFile(file),
  readFile: (dir, rel) => ipcRenderer.invoke('file:read', dir, rel),
  writeFile: (dir, rel, content) => ipcRenderer.invoke('file:write', dir, rel, content),
  writeBinary: (dir, rel, base64) => ipcRenderer.invoke('file:writeBinary', dir, rel, base64),
  mkdir: (dir, rel) => ipcRenderer.invoke('file:mkdir', dir, rel),
  deleteFile: (dir, rel) => ipcRenderer.invoke('file:delete', dir, rel),
  renameFile: (dir, from, to) => ipcRenderer.invoke('file:rename', dir, from, to),
  reveal: (dir, rel) => ipcRenderer.invoke('shell:reveal', dir, rel),
  showHub: () => ipcRenderer.invoke('hub:show'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  editors: {
    list: () => ipcRenderer.invoke('editors:list'),
    open: (id, dir, rel, line) => ipcRenderer.invoke('editors:open', id, dir, rel, line)
  },
  library: {
    index: () => ipcRenderer.invoke('library:index'),
    import: (dir, file) => ipcRenderer.invoke('library:import', dir, file)
  },
  packs: {
    catalog: () => ipcRenderer.invoke('packs:catalog'),
    install: (id) => ipcRenderer.invoke('packs:install', id),
    pause: (id) => ipcRenderer.invoke('packs:pause', id),
    remove: (id) => ipcRenderer.invoke('packs:remove', id),
    openFolder: () => ipcRenderer.invoke('packs:openFolder'),
    newProject: (rel) => ipcRenderer.invoke('packs:newProject', rel),
    onProgress: (fn) => ipcRenderer.on('packs:progress', (_e, p) => fn(p))
  },
  plugins: {
    list: () => ipcRenderer.invoke('plugins:list'),
    catalog: () => ipcRenderer.invoke('plugins:catalog'),
    installCatalog: (id) => ipcRenderer.invoke('plugins:installCatalog', id),
    installFrom: (kind) => ipcRenderer.invoke('plugins:installFrom', kind),
    remove: (id) => ipcRenderer.invoke('plugins:remove', id),
    setEnabled: (id, on) => ipcRenderer.invoke('plugins:setEnabled', id, on),
    openFolder: () => ipcRenderer.invoke('plugins:openFolder')
  },
  ai: {
    list: () => ipcRenderer.invoke('ai:list'),
    connect: (id) => ipcRenderer.invoke('ai:connect', id),
    disconnect: (id) => ipcRenderer.invoke('ai:disconnect', id),
    config: () => ipcRenderer.invoke('ai:config'),
    onRequest: (cb) => ipcRenderer.on('mcp:req', (_e, id, method, params) => cb(id, method, params)),
    reply: (id, ok, value) => ipcRenderer.invoke('mcp:res', id, ok, value)
  },
  ia3d: {
    etat: () => ipcRenderer.invoke('ia:etat'),
    regle: (id, r) => ipcRenderer.invoke('ia:regle', id, r),
    cle: (id, k, v) => ipcRenderer.invoke('ia:cle', id, k, v),
    depense: (on) => ipcRenderer.invoke('ia:depense', on),
    page: (id) => ipcRenderer.invoke('ia:page', id),
    solde: (id) => ipcRenderer.invoke('ia:solde', id),
    cherche: (id, q) => ipcRenderer.invoke('ia:cherche', id, q),
    importe: (id, modele, o) => ipcRenderer.invoke('ia:importe', id, modele, o),
    genere: (o) => ipcRenderer.invoke('ia:genere', o),
    annule: (id) => ipcRenderer.invoke('ia:annule', id),
    place: (id, objet) => ipcRenderer.invoke('ia:place', id, objet),
    taches: () => ipcRenderer.invoke('ia:taches'),
    onTache: (cb) => ipcRenderer.on('ia:tache', (_e, t) => cb(t))
  },
  net: { ticket: (dir) => ipcRenderer.invoke('net:ticket', dir) },
  publish: {
    account: () => ipcRenderer.invoke('publish:account'),
    login: () => ipcRenderer.invoke('publish:login'),
    loginUrl: () => ipcRenderer.invoke('publish:loginUrl'),
    logout: () => ipcRenderer.invoke('publish:logout'),
    mine: () => ipcRenderer.invoke('publish:mine'),
    capture: (rect) => ipcRenderer.invoke('publish:capture', rect),
    game: (dir, fiche) => ipcRenderer.invoke('publish:game', dir, fiche),
    open: (url) => ipcRenderer.invoke('publish:open', url),
    onProgress: (cb) => ipcRenderer.on('publish:progress', (_e, text, pct) => cb(text, pct))
  },
  kroma: {
    state: () => ipcRenderer.invoke('kroma:etat'),
    save: () => ipcRenderer.invoke('kroma:enregistre'),
    edit: (rel) => ipcRenderer.invoke('kroma:modifie', rel),
    sheet: (o) => ipcRenderer.invoke('kroma:planche', o),
    site: () => ipcRenderer.invoke('kroma:site'),
    onSaved: (cb) => ipcRenderer.on('kroma:ecrit', (_e, rel) => cb(rel))
  },
  onChanged: (cb) => ipcRenderer.on('project:changed', (_e, files) => cb(files))
});

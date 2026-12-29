/* Magasin de MaxyEngine : packs de contenus (matières, ciels, modèles, projets) et plugins, installés sans quitter l'éditeur.
   Le téléchargement se fait dans le processus principal : il continue quand la fenêtre est fermée. */

const KINDS = [['tout', 'Tout', 'layers'], ['matieres', 'Matières', 'palette'], ['ciels', 'Ciels', 'sun'], ['modeles', 'Modèles 3D', 'box'], ['projets', 'Projets', 'gamepad'], ['plugins', 'Plugins', 'plug'], ['installes', 'Installés', 'check']];
const STEPS = { wait: 'Connexion perdue, nouvel essai', check: 'Vérification', unpack: 'Installation' };

const L = () => window.maxyLangue, unit = u => L() ? L().tr(u) : u, num = (v, d) => v.toLocaleString((L() ? L().code : 'fr') + '-u-nu-latn', { minimumFractionDigits: d, maximumFractionDigits: d });
export function size(n) { return n >= 1e9 ? num(n / 1e9, n >= 1e10 ? 0 : 1) + ' ' + unit('Go') : Math.max(1, Math.round(n / 1e6)) + ' ' + unit('Mo'); }

export function initStore(host) {
  const { $, esc, icon } = host;
  const jobs = new Map(), speed = new Map();
  let data = { online: true, packs: [] }, plugins = [], kind = 'tout', open = false, needReload = false;

  studio.packs.onProgress(p => {
    const pack = data.packs.find(x => x.id === p.id), name = pack ? pack.name : p.id;
    if (p.step === 'done' || p.step === 'stopped') {
      jobs.delete(p.id); speed.delete(p.id);
      if (p.step === 'done') { host.toast(`Pack installé : ${name}`); host.log('ok', `Pack installé : ${name}`); host.onInstalled(); }
      else if (p.error && !/pause/.test(p.error)) host.log('error', `Pack « ${name} » : ${p.error}`);
      if (open) refresh();
      return;
    }
    if (p.step === 'download') {
      const s = speed.get(p.id) || { t: performance.now(), b: p.bytes, v: 0 }, dt = (performance.now() - s.t) / 1000;
      if (dt > 1.5) { const v = (p.bytes - s.b) / dt; speed.set(p.id, { t: performance.now(), b: p.bytes, v: s.v ? s.v * 0.6 + v * 0.4 : v }); } else speed.set(p.id, s);
    }
    const isNew = !jobs.has(p.id); jobs.set(p.id, p);
    if (!open) return;
    if (isNew) return render();
    const row = document.querySelector(`.st-row[data-id="${p.id}"]`);
    if (row) { const bar = row.querySelector('.st-bar i'), txt = row.querySelector('.st-state'); if (bar) bar.style.width = (p.ratio * 100).toFixed(1) + '%'; if (txt) txt.textContent = state(p, pack); }
  });

  function state(j, pack) {
    if (STEPS[j.step]) return STEPS[j.step] + (j.step === 'wait' ? '…' : ` ${Math.floor(j.ratio * 100)} %`);
    const v = (speed.get(j.id) || {}).v || 0, left = pack && v > 1000 ? (pack.size - j.bytes) / v : 0;
    const time = !left ? '' : left > 5400 ? ` · encore ${(left / 3600).toFixed(1).replace('.', ',')} h` : left > 90 ? ` · encore ${Math.round(left / 60)} min` : ' · presque fini';
    return `${size(j.bytes || 0)} sur ${size(pack ? pack.size : 0)}${v > 1000 ? ` · ${num(v / 1e6, 1)} ${unit('Mo')}/s` : ''}${time}`;
  }

  let loading = false;
  async function refresh() {
    loading = true;
    const online = studio.packs.catalog();
    online.catch(() => {});
    // Les plugins sont sur l'ordinateur : affichés tout de suite. Les packs aussi, avec la dernière liste connue, sans attendre le réseau
    const [p, mine, ici] = await Promise.all([studio.plugins.catalog(), studio.plugins.list(), studio.packs.catalog(true).catch(() => null)]);
    plugins = [...p, ...mine.filter(m => !p.some(x => x.id === m.id)).map(m => ({ ...m, own: true, installed: m.version || '1' }))].map(x => ({ ...x, enabled: (mine.find(m => m.id === x.id) || {}).enabled }));
    if (ici && !data.packs.length) data = ici;
    if (open) render();
    let c;
    try { c = data = await online; } finally { loading = false; }
    for (const x of c.packs) if (x.job && !jobs.has(x.id)) jobs.set(x.id, { id: x.id, ...x.job });
    if (open) render();
  }

  function rowPack(p) {
    const j = jobs.get(p.id), old = p.installed && (p.version || 1) > p.installed;
    const btn = j ? `<button class="un-btn sm" data-do="pause">${j.step === 'download' || j.step === 'wait' ? 'Pause' : 'Annuler'}</button>`
      : p.installed && !old ? `${(p.projects || []).length ? `<button class="un-btn sm primary" data-do="project">Créer un projet…</button>` : ''}<button class="un-btn sm" data-do="remove">Retirer</button>`
      : `<button class="un-btn sm primary" data-do="install">${old ? 'Mettre à jour' : p.partial ? 'Reprendre' : 'Installer'}</button>${p.partial ? '<button class="un-btn sm" data-do="remove">Abandonner</button>' : ''}`;
    return `<div class="st-row" data-id="${esc(p.id)}">
      <div class="st-cover">${p.cover && /^data:image\//.test(p.cover) ? `<img src="${esc(p.cover)}" alt="">` : icon('box', 22)}</div>
      <div class="st-txt"><b>${esc(p.name)}</b><p>${esc(p.description || '')}</p>
        ${j ? `<div class="st-bar"><i style="width:${(j.ratio * 100).toFixed(1)}%"></i></div><span class="st-state">${esc(state(j, p))}</span>` : `<span class="st-meta">${p.count ? `${p.count} éléments · ` : ''}${esc(p.source || '')}${p.licence ? ` · ${esc(p.licence)}` : ''}${!p.installed && p.partial ? ` <span>· ${size(p.partial)} déjà reçus</span>` : ''}</span>`}</div>
      <span class="st-size">${size(p.size)}</span><div class="st-act">${btn}</div></div>`;
  }
  function rowPlugin(p) {
    return `<div class="st-row plug" data-plug="${esc(p.id)}">
      <div class="st-cover sm">${icon(p.icon || 'plug', 18)}</div>
      <div class="st-txt"><b>${esc(p.name)}</b><p>${esc(p.broken ? 'Plugin invalide : ' + p.broken : p.description || '')}</p><span class="st-meta">Plugin · version ${esc(p.version || '')}${p.author ? ` · ${esc(p.author)}` : ''}</span></div>
      <span class="st-size">${p.installed && !p.broken ? `<label class="in-check"><input type="checkbox" data-do="toggle"${p.enabled ? ' checked' : ''}>Actif</label>` : ''}</span>
      <div class="st-act">${p.installed ? '<button class="un-btn sm" data-do="unplug">Retirer</button>' : '<button class="un-btn sm primary" data-do="plug">Installer</button>'}</div></div>`;
  }

  function render() {
    const body = $('#modalBody'); if (!body || !body.querySelector('.st')) return;
    const list = $('#stList'), top = list.scrollTop;
    const packs = data.packs.filter(p => kind === 'tout' || kind === p.kind || (kind === 'installes' && (p.installed || jobs.has(p.id) || p.partial)));
    const plugs = kind === 'tout' || kind === 'plugins' ? plugins : kind === 'installes' ? plugins.filter(p => p.installed) : [];
    body.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', b.dataset.kind === kind));
    const total = data.packs.filter(p => p.installed).reduce((a, p) => a + (p.unpacked || p.size), 0);
    $('#stInfo').textContent = (data.online || loading ? '' : 'Pas de connexion : liste enregistrée. ') + (total ? `Packs installés : ${size(total)}` : 'Aucun pack installé');
    list.innerHTML = (kind === 'plugins' ? `<div class="st-note">Un plugin est un programme : il peut lire et modifier tes projets. N'installe que ceux de personnes de confiance.<span class="grow"></span><button class="un-btn sm" data-from="file">Fichier .maxyplugin…</button><button class="un-btn sm" data-from="folder">Dossier…</button></div>` : '') +
      (packs.map(rowPack).join('') + plugs.map(rowPlugin).join('') || `<div class="st-empty">${loading ? 'Lecture du magasin…' : kind === 'installes' ? 'Rien d\'installé pour le moment.' : 'Rien à afficher ici. Vérifie ta connexion puis clique sur Actualiser.'}</div>`);
    list.scrollTop = top;
    if (needReload) $('#modalOk').textContent = 'Recharger l\'éditeur';
  }

  const fail = e => host.toast(host.cleanErr(e), true);
  async function act(btn) {
    const row = btn.closest('.st-row'), d = btn.dataset.do;
    if (btn.dataset.from) { const m = await studio.plugins.installFrom(btn.dataset.from); if (m) { needReload = true; host.toast(`Plugin installé : ${m.name}`); await refresh(); } return; }
    const id = row && row.dataset.id, plug = row && row.dataset.plug, p = data.packs.find(x => x.id === id);
    if (d === 'install') { jobs.set(id, { id, step: 'download', ratio: p.partial / p.size || 0, bytes: p.partial || 0 }); render(); studio.packs.install(id).catch(e => { jobs.delete(id); if (!/pause/.test(e.message)) fail(e); refresh(); }); }
    else if (d === 'pause') await studio.packs.pause(id);
    else if (d === 'remove') { await studio.packs.remove(id); host.onInstalled(); await refresh(); host.toast(`« ${p.name} » retiré. Les fichiers déjà copiés dans tes projets restent en place.`); }
    else if (d === 'project') await chooseProject(p, btn);
    else if (d === 'plug') { const m = await studio.plugins.installCatalog(plug); needReload = true; host.toast(`Plugin installé : ${m.name}`); await refresh(); }
    else if (d === 'unplug') { await studio.plugins.remove(plug); needReload = true; await refresh(); }
    else if (d === 'toggle') { await studio.plugins.setEnabled(plug, btn.checked); needReload = true; render(); }
  }
  async function chooseProject(p, btn) {
    const start = rel => studio.packs.newProject(`packs/${p.id}/${rel}`).catch(fail);
    if (p.projects.length === 1) return start(p.projects[0].file);
    const r = btn.getBoundingClientRect(), m = document.createElement('div');
    m.className = 'st-menu'; m.style.cssText = `right:${innerWidth - r.right}px;top:${r.bottom + 3}px`;
    m.innerHTML = p.projects.map((x, i) => `<button data-i="${i}"><b>${esc(x.name)}</b><span>${esc(x.description || '')}</span></button>`).join('');
    document.body.appendChild(m);
    const out = e => { const b = e.target.closest('.st-menu button'); if (e.type === 'mousedown' && m.contains(e.target)) return; removeEventListener('mousedown', out, true); m.remove(); if (b) start(p.projects[+b.dataset.i].file); };
    m.onclick = out; setTimeout(() => addEventListener('mousedown', out, true));
  }

  async function show(tab = 'tout') {
    kind = tab; open = true; needReload = false;
    const done = host.modal('Magasin', `<div class="st"><nav class="st-nav">${KINDS.map(([k, l, ic]) => `<button data-kind="${k}">${icon(ic, 14)}${l}</button>`).join('')}</nav>
      <div class="st-main"><div class="st-list" id="stList"><div class="st-empty">Lecture du magasin…</div></div>
      <div class="st-foot"><span id="stInfo"></span><span class="grow"></span><button class="un-btn sm" id="stFolder">Ouvrir le dossier</button><button class="un-btn sm" id="stRefresh">Actualiser</button></div></div></div>`, { ok: 'Fermer', cancel: '' });
    const box = $('#modalBack .un-modal'), body = $('#modalBody');
    box.classList.add('store');
    body.querySelectorAll('[data-kind]').forEach(b => { b.onclick = () => { kind = b.dataset.kind; $('#stList').scrollTop = 0; render(); }; b.classList.toggle('on', b.dataset.kind === kind); });
    $('#stFolder').onclick = () => (kind === 'plugins' ? studio.plugins : studio.packs).openFolder();
    $('#stRefresh').onclick = () => refresh().catch(fail);
    $('#stList').addEventListener('click', e => { const b = e.target.closest('button[data-do], button[data-from]'); if (b) act(b).catch(fail); });
    $('#stList').addEventListener('change', e => { if (e.target.dataset.do) act(e.target).catch(fail); });
    refresh().catch(fail);
    await done;
    open = false; box.classList.remove('store');
    if (needReload) location.reload();
  }
  return { show };
}

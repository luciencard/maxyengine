// Écran d'accueil de MaxyEngine : projets, installations, magasin, leçons, réglages et fenêtre « Nouveau projet ».
import { initStore, size } from './store.js';

hydrateIcons();
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sep = studio.platform === 'win32' ? '\\' : '/';
document.body.classList.add(studio.platform === 'darwin' ? 'mac' : 'win');
const cleanErr = e => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// cat : base (point de départ), exemple (jeu à modifier), lecon (pour apprendre)
const MODELES = [
  { type: '2d', id: 'vide', cat: 'base', name: 'Projet 2D vide', desc: 'Une scène blanche, sans lutin ni code : tu pars de zéro.', ic: 'image', file: 'MonJeu' },
  { type: '3d', id: 'vide', cat: 'base', name: 'Projet 3D vide', desc: 'Une caméra et un sol, sans code : tu pars de zéro.', ic: 'box', file: 'MonJeu3D' },
  { type: '3d', id: 'qualite', cat: 'base', name: '3D haute qualité', desc: 'Ciel, eau, reflets, lumière et effets d\'image déjà réglés pour un rendu réaliste. Pour un ordinateur avec une bonne carte graphique.', ic: 'sparkles', file: 'HauteQualite' },
  { type: '3d', id: 'aventure', cat: 'base', name: 'Troisième personne', desc: 'Un personnage animé qui marche, court et saute de bloc en bloc au-dessus de la mer, et 5 pièces à ramasser.', ic: 'gamepad', file: 'TroisiemePersonne' },
  { type: '3d', id: 'fps', cat: 'base', name: 'Première personne', desc: 'Vue à la souris, déplacement, saut et pistolet dans un terrain d\'essai avec 6 cibles.', ic: 'eye', file: 'PremierePersonne' },
  { type: '3d', id: 'mobile', cat: 'base', name: 'Jeu mobile', desc: 'Joystick et bouton Saut à l\'écran, vibrations : jouable sur téléphone et tablette.', ic: 'hand', file: 'JeuMobile' },
  { type: '3d', id: 'vr', cat: 'base', name: 'Réalité virtuelle', desc: 'Casque VR (WebXR) : marcher au joystick, tourner par crans, toucher des cubes à la gâchette.', ic: 'eye', file: 'SalleVR' },
  { type: 'app', id: 'vide', cat: 'base', name: 'Application vide', desc: 'Un fond blanc, sans code : tu pars de zéro.', ic: 'app', file: 'MonApp' },
  { type: '3d', id: 'karts', cat: 'exemple', name: 'Course de karts', desc: 'Un circuit complet, trois adversaires, le chrono et trois tours. La voiture a de vraies suspensions.', ic: 'flag', file: 'CourseDeKarts' },
  { type: '2d', id: 'donjon', cat: 'exemple', name: 'Donjon 2D', desc: 'Vue de dessus : murs en tuiles, torches qui font de vraies ombres, coffres à trouver et un fantôme qui te suit.', ic: 'light', file: 'Donjon' },
  { type: '3d', id: 'ile', cat: 'exemple', name: 'Grande île', desc: 'Une île réaliste de 1,2 km à survoler : montagne enneigée, forêts, lacs, rivière et cascade, plages, océan.', ic: 'mountain', file: 'GrandeIle' },
  { type: '3d', id: 'plage', cat: 'exemple', name: 'Plage réaliste', desc: 'Coucher de soleil, vagues sur le sable, rochers à pousser et à casser, sable à creuser.', ic: 'sun', file: 'Plage' },
  { type: '3d', id: 'monde', cat: 'exemple', name: 'Monde ouvert', desc: 'Vallée érodée, forêt et cycle jour-nuit, en première personne.', ic: 'tree', file: 'MondeOuvert' },
  { type: '2d', id: 'plateforme', cat: 'lecon', name: 'Jeu de plateforme', desc: 'Un héros qui court et saute sur une carte de tuiles, 5 pièces, des pics et un drapeau.', ic: 'layers', file: 'Plateforme' },
  { type: '2d', id: 'arcade', cat: 'lecon', name: 'Arcade', desc: 'Un vaisseau qui suit la souris et tire des lasers.', ic: 'rocket', file: 'Arcade' },
  { type: 'app', id: 'quiz', cat: 'lecon', name: 'Quiz', desc: 'Une question, trois réponses et un score.', ic: 'list', file: 'Quiz' },
  { type: '3d', id: 'langages', cat: 'lecon', name: 'Six langages', desc: 'Six cubes, un script par langage, qui se passent le relais. C++ et C# demandent un téléchargement (27 et 47 Mo).', ic: 'code', file: 'SixLangages' }
].map(m => ({ ...m, key: m.type + '-' + m.id, img: m.id === 'vide' && m.type !== '3d' ? '' : `modeles/${m.type}-${m.id}.jpg` }));
const CATS = [['', 'Tous les modèles'], ['base', 'De base'], ['exemple', 'Exemples'], ['lecon', 'Apprentissage']];
const TYPE = { '2d': '2D', '3d': '3D', app: 'Application' };

function toast(msg, err) {
  const t = $('#toast');
  t.className = 'toast show' + (err ? ' err' : '');
  t.innerHTML = icon(err ? 'alert' : 'check') + '<span></span>';
  t.querySelector('span').textContent = maxyLangue.message(msg);
  clearTimeout(t._h); t._h = setTimeout(() => t.className = 'toast', 4500);
}
const fail = e => toast(cleanErr(e), true);

// ---------- Navigation ----------
const store = initStore({
  $, esc, icon, toast, cleanErr, log() {}, onInstalled: () => chargePacks(),
  modal: (_title, html) => { $('#modalBody').innerHTML = html; return new Promise(() => {}); }
});
let storeOpen = false;
function go(panel) {
  $$('.hb-side [data-panel]').forEach(b => b.classList.toggle('on', b.dataset.panel === panel));
  $$('.hb-panel').forEach(p => p.classList.toggle('on', p.id === 'panel-' + panel));
  if (panel === 'store' && !storeOpen) { storeOpen = true; store.show('tout'); }
  if (panel === 'installs') renderInstalls();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-panel],[data-url],[data-dossier]'); if (!b) return;
  if (b.dataset.panel) go(b.dataset.panel);
  else if (b.dataset.url) studio.openExternal(b.dataset.url);
  else studio.accueilDossier(b.dataset.dossier);
});
/** Menu près d'un point ou d'un bouton : [[icône, texte, action, danger?] ou null pour un trait]. */
function menu(items, x, y, right) {
  $$('.hb-menu').forEach(m => m.remove());
  const m = document.createElement('div'); m.className = 'hb-menu';
  m.innerHTML = items.map((it, i) => it ? `<button data-i="${i}"${it[3] ? ' class="danger"' : ''}>${icon(it[0], 15)}<span>${it[1]}</span></button>` : '<hr>').join('');
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(innerWidth - r.width - 6, right ? x - r.width : x)) + 'px'; m.style.top = Math.max(6, Math.min(innerHeight - r.height - 6, y)) + 'px';
  const close = () => { m.remove(); removeEventListener('mousedown', out, true); removeEventListener('keydown', esc2, true); removeEventListener('blur', close); };
  const out = e => { if (!m.contains(e.target)) close(); }, esc2 = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  setTimeout(() => { addEventListener('mousedown', out, true); addEventListener('keydown', esc2, true); addEventListener('blur', close); });
  m.onclick = e => { const b = e.target.closest('button'); if (b) { close(); Promise.resolve(items[+b.dataset.i][2]()).catch(fail); } };
}
function ask(title, text, yes) {
  $('#askTitle').textContent = title; $('#askText').textContent = text; $('#askYes').textContent = yes;
  $('#askBack').classList.add('show'); $('#askNo').focus();
  return new Promise(res => { const end = v => { $('#askBack').classList.remove('show'); res(v); }; $('#askYes').onclick = () => end(true); $('#askNo').onclick = () => end(false); $('#askBack').onmousedown = e => { if (e.target === $('#askBack')) end(false); }; });
}

// ---------- Projets ----------
let projets = [], filtre = '', tri = { k: 'modifie', d: -1 }, vue = localStorage.getItem('maxy.vue') || 'liste';
const infos = new Map();
const quand = p => (infos.get(p.path) || {}).modifie || p.openedAt || 0;
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'à l\'instant'; if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `il y a ${h} h`;
  const j = Math.round(h / 24); return j < 60 ? `il y a ${j} j` : new Date(t).toLocaleDateString(maxyLangue.code);
}
const image = p => p.vignette ? `<img src="${esc(p.vignette)}" alt="">` : icon(p.type === '3d' ? 'box' : p.type === 'app' ? 'app' : 'image', 22);
function visibles() {
  const q = $('#projSearch').value.trim().toLowerCase();
  const v = { nom: p => p.name.toLowerCase(), type: p => p.type, modifie: quand, taille: p => (infos.get(p.path) || {}).size || 0, version: p => p.moteur || '' }[tri.k];
  return projets.filter(p => (!filtre || (filtre === 'fav' ? p.favori : p.type === filtre)) && (!q || p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q)))
    .sort((a, b) => (v(a) > v(b) ? 1 : v(a) < v(b) ? -1 : 0) * tri.d);
}
function renderProjets() {
  const box = $('#recent'), list = visibles();
  $$('#filtre button').forEach(b => b.classList.toggle('on', b.dataset.f === filtre)); $$('#vue button').forEach(b => b.classList.toggle('on', b.dataset.v === vue));
  if (!projets.length) {
    box.innerHTML = `<div class="hb-empty">${icon('folderPlus', 40)}<b>Aucun projet pour le moment</b><p>Crée ton premier jeu à partir d'un modèle, ou ouvre un projet existant.</p><button class="hb-btn primary" data-do="new">Nouveau projet</button></div>`;
  } else if (!list.length) box.innerHTML = '<div class="hb-empty"><p>Aucun projet ne correspond à cette recherche.</p></div>';
  else if (vue === 'grille') {
    box.innerHTML = `<div class="hb-cards">${list.map(p => `<div class="hb-card" data-path="${esc(p.path)}" tabindex="0"><div class="im">${image(p)}<button class="star${p.favori ? ' on' : ''}" data-do="fav" title="Favori">${icon('star', 15)}</button></div>
      <div class="tx"><b data-brut>${esc(p.name)}</b><button class="hb-x" data-do="more" title="Plus d'actions">${icon('dots', 16)}</button></div><div class="mt"><span>${TYPE[p.type] || '2D'}</span><span>${ago(quand(p))}</span></div></div>`).join('')}</div>`;
  } else {
    const th = (k, t) => `<button data-tri="${k}"${tri.k === k ? ' class="on"' : ''}>${t}${tri.k === k ? icon(tri.d > 0 ? 'chevronDown' : 'chevronDown', 13) : ''}</button>`;
    box.innerHTML = `<div class="hb-tr th${tri.d > 0 ? ' up' : ''}"><span></span>${th('nom', 'Nom')}${th('type', 'Type')}${th('modifie', 'Modifié')}${th('taille', 'Taille')}${th('version', 'Version')}<span></span></div>` + list.map(p => {
      const i = infos.get(p.path);
      return `<div class="hb-tr" data-path="${esc(p.path)}" tabindex="0"><button class="star${p.favori ? ' on' : ''}" data-do="fav" title="Favori">${icon('star', 15)}</button>
        <div class="nm"><div class="im">${image(p)}</div><div><b data-brut>${esc(p.name)}</b><span data-brut title="${esc(p.path)}">${esc(p.path)}</span></div></div>
        <span>${TYPE[p.type] || '2D'}</span><span>${ago(quand(p))}</span><span data-taille data-brut>${i ? esc(size(i.size)) : ''}</span><span data-brut>${esc(p.moteur || '–')}</span>
        <button class="hb-x" data-do="more" title="Plus d'actions">${icon('dots', 16)}</button></div>`;
    }).join('');
  }
}
async function chargeProjets() {
  projets = await studio.recent(); renderProjets();
  // Taille et date de chaque dossier : lues une par une, sans bloquer l'écran
  let neuf = false;
  for (const p of projets) if (!infos.has(p.path)) { const i = await studio.recentInfos(p.path).catch(() => null); if (i) { infos.set(p.path, i); neuf = true; } }
  if (neuf) renderProjets();
}
const ouvre = p => studio.openProject(p).catch(fail);
const favori = async p => { p.favori = !p.favori; renderProjets(); await studio.favori(p.path, p.favori); };
const actions = p => [
  ['folderOpen', 'Ouvrir', () => ouvre(p.path)],
  ['star', p.favori ? 'Retirer des favoris' : 'Ajouter aux favoris', () => favori(p)],
  ['folder', 'Ouvrir le dossier du projet', () => studio.reveal(p.path)], null,
  ['copy', 'Dupliquer', async () => { await studio.duplicateProject(p.path); await chargeProjets(); toast('Projet dupliqué.'); }],
  ['share', 'Exporter le projet (.maxycode)…', async () => { const f = await studio.exportProject(p.path, p.name); if (f) toast(`Exporté : ${f}`); }], null,
  ['x', 'Retirer de la liste', async () => { await studio.removeRecent(p.path); projets = projets.filter(x => x !== p); renderProjets(); }],
  ['trash', 'Mettre à la corbeille…', async () => {
    if (!await ask(maxyLangue.tr('Mettre « {0} » à la corbeille ?').replace('{0}', p.name), maxyLangue.tr('Tout le dossier du projet va dans la corbeille de l\'ordinateur. Tu peux encore le récupérer là-bas.'), maxyLangue.tr('Mettre à la corbeille'))) return;
    await studio.trashProject(p.path); projets = projets.filter(x => x !== p); renderProjets();
  }, true]
];
const projetDe = el => { const r = el.closest('[data-path]'); return r && projets.find(p => p.path === r.dataset.path); };
$('#recent').onclick = e => {
  const b = e.target.closest('[data-do],[data-tri]'), p = projetDe(e.target);
  if (b && b.dataset.tri) { tri = { k: b.dataset.tri, d: tri.k === b.dataset.tri ? -tri.d : ['nom', 'type'].includes(b.dataset.tri) ? 1 : -1 }; return renderProjets(); }
  if (b && b.dataset.do === 'new') return nouveau();
  if (!p) return;
  if (b && b.dataset.do === 'fav') return favori(p);
  if (b) { const r = b.getBoundingClientRect(); return menu(actions(p), r.right, r.bottom + 4, true); }
  ouvre(p.path);
};
$('#recent').oncontextmenu = e => { const p = projetDe(e.target); if (p) { e.preventDefault(); menu(actions(p), e.clientX, e.clientY); } };
$('#recent').onkeydown = e => { if (e.key === 'Enter' && e.target.dataset.path) ouvre(e.target.dataset.path); };
$('#filtre').onclick = e => { const b = e.target.closest('button'); if (b) { filtre = b.dataset.f; renderProjets(); } };
$('#vue').onclick = e => { const b = e.target.closest('button'); if (b) { vue = b.dataset.v; localStorage.setItem('maxy.vue', vue); renderProjets(); } };
$('#projSearch').oninput = renderProjets;
$('#openBtn').onclick = () => {
  const r = $('#openBtn').getBoundingClientRect();
  menu([['folderOpen', 'Ouvrir un dossier de projet…', async () => { const d = await studio.pickFolder('Ouvrir un projet MaxyEngine'); if (d) await studio.openProject(d); }],
    ['box', 'Ouvrir un fichier .maxycode…', () => studio.openAny()]], r.right, r.bottom + 4, true);
};

// ---------- Installations ----------
let version = '', derniere = '', recherche = false;
const compilo = { cpp: { nom: 'C++', dl: 27e6, txt: 'Compilateur Clang' }, cs: { nom: 'C#', dl: 47e6, txt: '.NET et le compilateur de Microsoft' } };
for (const k of ['cpp', 'cs']) studio[k].onProgress(p => { compilo[k].p = p; const b = $(`[data-lang="${k}"] .st-bar i`); if (b) b.style.width = p * 100 + '%'; else renderInstalls(); });
const plusRecent = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
async function renderInstalls() {
  for (const k of ['cpp', 'cs']) if (compilo[k].ok === undefined) compilo[k].ok = (await studio[k].status().catch(() => ({}))).installed || false;
  const neuve = derniere && plusRecent(derniere, version);
  const etat = recherche ? 'Recherche…' : neuve ? `La version ${derniere} est disponible` : derniere ? 'À jour' : 'Installé';
  const ligne = (n, t, s, x = '') => `<div class="hb-mod"${x}><b data-brut>${n}</b><span>${t}</span>${s}</div>`, inclus = `<em>${icon('check', 14)}Inclus</em>`;
  $('#installs').innerHTML = `<div class="hb-inst"><img src="logo.svg" width="52" height="52" alt=""><div><b data-brut>MaxyEngine ${esc(version)}</b><span class="${neuve ? 'new' : ''}">${etat}</span><p class="path" data-brut>${esc(dossiers.moteur || '')}</p></div>
      ${neuve ? '<button class="hb-btn primary" data-url="https://maxyengine.web.app/telecharger/">Télécharger</button>' : ''}<button class="hb-btn" data-dossier="moteur">Ouvrir le dossier</button></div>
    <h2>Langages de script</h2><div class="hb-mods">
      ${ligne('MaxyCode', 'Les blocs de Scratch, écrits en texte', inclus)}${ligne('JavaScript', 'Le langage du web, avec l\'aide à la saisie', inclus)}${ligne('Python 3', 'Le langage des écoles et de la science', inclus)}${ligne('Rattle', 'Proche de Rust, erreurs trouvées avant le lancement', inclus)}
      ${['cpp', 'cs'].map(k => { const c = compilo[k]; return ligne(c.nom, c.txt, c.ok ? `<em>${icon('check', 14)}Installé</em>` : c.p != null ? `<div class="st-bar"><i style="width:${c.p * 100}%"></i></div>` : `<button class="hb-btn" data-inst="${k}" data-brut>${esc(maxyLangue.tr('Installer'))} (${esc(size(c.dl))})</button>`, ` data-lang="${k}"`); }).join('')}</div>
    <h2>Exporter un jeu vers</h2><div class="hb-plats">${[['Windows', '.exe, .msix'], ['Linux', '.deb, .tar.gz'], ['macOS', '.app'], ['Android', '.apk, .aab'], ['iPhone', 'Projet Xcode'], ['Web', '.html']].map(([n, t]) => `<div><b data-brut>${n}</b><span>${t}</span></div>`).join('')}</div>`;
}
$('#installs').onclick = async e => {
  const b = e.target.closest('[data-inst]'); if (!b) return;
  const k = b.dataset.inst, c = compilo[k]; c.p = 0; renderInstalls();
  try { await studio[k].install(); c.ok = true; toast(`Le ${c.nom} est installé.`); } catch (x) { fail(x); }
  delete c.p; renderInstalls();
};
async function cherche(manuel) {
  recherche = manuel; if (manuel) renderInstalls();
  try { derniere = await studio.derniereVersion(); } catch (e) { if (manuel) toast('Impossible de vérifier : pas de connexion.', true); }
  recherche = false;
  const neuve = derniere && plusRecent(derniere, version), m = $('#maj'); m.hidden = !neuve;
  if (neuve) { m.innerHTML = `${icon('download', 15)}<span>La version ${esc(derniere)} est disponible</span>`; m.onclick = () => go('installs'); }
  if (manuel) renderInstalls();
}
$('#check').onclick = () => cherche(true);

// ---------- Téléchargements du Magasin : résumé en bas de la barre de gauche ----------
let packs = [];
const jobs = new Map();
async function chargePacks() { packs = (await studio.packs.catalog(true).catch(() => ({ packs: [] }))).packs; renderModeles(); }      // la liste déjà sur le disque : pas d'attente
studio.packs.onProgress(p => {
  if (p.step === 'done' || p.step === 'stopped') { jobs.delete(p.id); if (p.step === 'done') toast(`Pack installé : ${(packs.find(x => x.id === p.id) || { name: p.id }).name}`); chargePacks(); } else jobs.set(p.id, p);
  const b = $('#job'), j = [...jobs.values()][0]; b.hidden = !j;
  if (j) { b.innerHTML = `<span data-brut>${esc((packs.find(x => x.id === j.id) || { name: j.id }).name)}</span><i><u style="width:${(j.ratio * 100).toFixed(1)}%"></u></i>`; b.onclick = () => go('store'); }
  if ($('#newBack').classList.contains('show')) renderCreer();
});

// ---------- Nouveau projet ----------
let cat = '', choisi = MODELES[0], nomTouche = false;
/** Modèles fournis + projets des packs du Magasin (à télécharger). */
const tous = () => [...MODELES, ...packs.filter(p => p.kind === 'projets').flatMap(p => (p.projects || []).map((x, i) => ({ type: '3d', id: x.file, key: `pack-${p.id}-${i}`, cat: 'exemple', name: x.name, desc: x.description || '', ic: 'image', file: x.name, pack: p, img: `modeles/pack-${x.file.split('/').pop().replace(/\.\w+$/, '')}.jpg` })))];
const vignette = m => !m.img ? '' : `<img src="${esc(m.img)}" alt="" onerror="this.remove()">`;
function renderModeles() {
  const q = $('#tplSearch').value.trim().toLowerCase(), l = tous(), t = s => (maxyLangue.tr(s) || s).toLowerCase();
  $('#cats').innerHTML = CATS.map(([k, n]) => `<button data-c="${k}"${k === cat ? ' class="on"' : ''}>${n}<span data-brut>${l.filter(m => !k || m.cat === k).length}</span></button>`).join('');
  const vus = l.filter(m => (!cat || m.cat === cat) && (!q || t(m.name).includes(q) || t(m.desc).includes(q)));
  choisi = l.find(m => m.key === choisi.key) || l[0];
  $('#tpl').innerHTML = vus.map(m => `<button data-key="${esc(m.key)}"${m.key === choisi.key ? ' class="on"' : ''}><span class="im">${icon(m.ic, 20)}${vignette(m)}</span><span class="tx"><b>${esc(m.name)}</b><small>${TYPE[m.type]}</small></span>${m.pack && !m.pack.installed ? icon('download', 16) : ''}</button>`).join('') || '<div class="hb-empty"><p>Aucun modèle ne correspond à cette recherche.</p></div>';
  $('#npImg').innerHTML = icon(choisi.ic, 44) + vignette(choisi); $('#npName').textContent = choisi.name; $('#npDesc').textContent = choisi.desc;
  $('#npTags').innerHTML = [TYPE[choisi.type], (CATS.find(c => c[0] === choisi.cat) || [])[1]].map(x => `<span>${x}</span>`).join('');
  if (!nomTouche) $('#pName').value = choisi.file;
  renderCreer();
}
function renderCreer() {
  const p = choisi.pack, j = p && jobs.get(p.id), b = $('#createBtn'), aTelecharger = p && !p.installed;
  $('.np-form').classList.toggle('off', !!p);
  b.disabled = !!j; b.textContent = j ? `Téléchargement ${Math.floor(j.ratio * 100)} %` : aTelecharger ? `${maxyLangue.tr('Télécharger le modèle')} (${size(p.size)})` : 'Créer le projet';
  chemin();
}
function chemin() {
  $('#pathPreview').textContent = $('#pLoc').value.replace(/[\\/]$/, '') + sep + ($('#pName').value.trim() || 'MonProjet');
  $('#npErr').textContent = '';
}
function nouveau(key) {
  nomTouche = false; cat = ''; $('#tplSearch').value = ''; choisi = MODELES.find(m => m.key === key) || choisi; renderModeles();
  $('#newBack').classList.add('show'); $('#pName').focus(); $('#pName').select();
  const on = $('#tpl .on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
const ferme = () => $('#newBack').classList.remove('show');
async function cree() {
  const b = $('#createBtn'); if (b.disabled) return;
  if (choisi.pack && !choisi.pack.installed) { jobs.set(choisi.pack.id, { id: choisi.pack.id, step: 'download', ratio: 0 }); renderCreer(); return studio.packs.install(choisi.pack.id).catch(e => { jobs.delete(choisi.pack.id); if (!/pause/.test(cleanErr(e))) fail(e); renderCreer(); }); }
  b.disabled = true;
  try {
    if (choisi.pack) await studio.packs.newProject(`packs/${choisi.pack.id}/${choisi.id}`);
    else await studio.createProject({ parentDir: $('#pLoc').value, name: $('#pName').value, type: choisi.type, template: choisi.id });
  } catch (e) { $('#npErr').textContent = maxyLangue.message(cleanErr(e)); b.disabled = false; }
}
$('#cats').onclick = e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.c; $('#tpl').scrollTop = 0; renderModeles(); } };
$('#tpl').onclick = e => { const b = e.target.closest('button'); if (b) { choisi = tous().find(m => m.key === b.dataset.key); const y = $('#tpl').scrollTop; renderModeles(); $('#tpl').scrollTop = y; } };
$('#tpl').ondblclick = e => { if (e.target.closest('button')) cree(); };
$('#tplSearch').oninput = renderModeles;
$('#goNew').onclick = () => nouveau(); $('#cancelNew').onclick = $('#closeNew').onclick = ferme; $('#createBtn').onclick = cree;
$('#pName').oninput = () => { nomTouche = true; chemin(); }; $('#pLoc').oninput = chemin;
$('#pickLoc').onclick = async () => { const d = await studio.pickFolder('Choisir l\'emplacement du projet'); if (d) { $('#pLoc').value = d; chemin(); } };
document.addEventListener('keydown', e => {
  if ($('#askBack').classList.contains('show')) { if (e.key === 'Escape') $('#askNo').click(); return; }
  const open = $('#newBack').classList.contains('show');
  if (e.key === 'Escape' && open) ferme();
  else if (e.key === 'Enter' && open && e.target.tagName !== 'BUTTON') cree();
  else if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !/^(pLoc)$/.test(e.target.id)) {
    const l = $$('#tpl button'), i = l.findIndex(b => b.classList.contains('on')), n = l[Math.max(0, Math.min(l.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { e.preventDefault(); n.click(); $('#tpl .on').scrollIntoView({ block: 'nearest' }); }
  } else if (!open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') nouveau();
  else if (!open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); go('projects'); $('#projSearch').focus(); }
});

// ---------- Apprendre et réglages ----------
$('#learnCards').innerHTML = MODELES.filter(m => m.cat === 'lecon').map(m => `<div class="hb-card" data-key="${m.key}" tabindex="0"><div class="im">${icon(m.ic, 30)}${vignette(m)}</div><div class="tx"><b>${m.name}</b></div><p>${m.desc}</p></div>`).join('');
$('#learnCards').onclick = e => { const c = e.target.closest('[data-key]'); if (c) nouveau(c.dataset.key); };
let dossiers = {};
function montreDossiers(d) { dossiers = d; $('#setDir').textContent = d.projets; $('#setData').textContent = d.donnees; $('#setExe').textContent = d.moteur; $('#pLoc').value = d.projets; chemin(); }
$('#setPick').onclick = async () => { const d = await studio.pickFolder('Choisir un dossier'); if (d) montreDossiers(await studio.accueil({ projets: d })); };

maxyLangue.ready.then(() => {
  const s = $('#lang'); s.innerHTML = maxyLangue.list.map(l => `<option value="${esc(l.code)}">${esc(l.nom)}</option>`).join('') + `<option value="+">${esc(maxyLangue.tr('Ajouter une langue…'))}</option>`;
  s.value = maxyLangue.code; s.onchange = () => { if (s.value !== '+') return maxyLangue.set(s.value); s.value = maxyLangue.code; maxyLangue.add().catch(e => toast(e.message, true)); };
});
renderModeles();
studio.version().then(v => { version = v; $('#ver').textContent = v; $('#npVer').textContent = v; cherche(false); });
studio.accueil().then(montreDossiers);
chargeProjets().catch(fail); chargePacks();

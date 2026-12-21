// Fenêtre « Exporter le jeu » : une plateforme à gauche, ses réglages à droite.
// Les réglages sont gardés dans project.maxycode (clé « export »), jamais les mots de passe.
const CIBLES = [
  { id: 'windows', ic: 'app', nom: 'Windows', fmt: '.exe', groupe: 'Ordinateur' },
  { id: 'linux', ic: 'terminal', nom: 'Linux', fmt: '.deb .tar.gz', groupe: 'Ordinateur' },
  { id: 'macos', ic: 'box', nom: 'macOS', fmt: '.app', groupe: 'Ordinateur', vu: g => g.mac },
  { id: 'apk', ic: 'play', nom: 'Android', fmt: '.apk', groupe: 'Téléphone' },
  { id: 'ios', ic: 'hammer', nom: 'Xcode (iPhone, iPad)', fmt: '.ipa', groupe: 'Téléphone', vu: g => g.xcode },
  { id: 'aab', ic: 'rocket', nom: 'Google Play', fmt: '.aab', groupe: 'Magasins' },
  { id: 'msix', ic: 'grid', nom: 'Microsoft Store', fmt: '.msix', groupe: 'Magasins' },
  { id: 'steam', ic: 'gamepad', nom: 'Steam', fmt: 'SteamPipe', groupe: 'Magasins' }
];
const TEL = ['apk', 'aab', 'ios'];
const AIDE = {
  windows: 'Un dossier avec le jeu en .exe. Pour le partager, compresse le dossier en .zip.',
  linux: 'Un paquet .deb (Ubuntu, Debian, Mint) et une archive .tar.gz pour les autres. Le moteur Linux (110 Mo) est téléchargé la première fois.',
  macos: 'Une application .app pour ce type de Mac. Pour la distribuer sans avertissement, il faut la signer avec un compte développeur Apple.',
  apk: 'Le fichier à installer directement sur un téléphone ou une tablette, avec Android 8 ou plus récent.',
  aab: 'Le fichier demandé par la Play Console. Le numéro de compilation augmente tout seul après chaque export.',
  msix: 'Le paquet à envoyer dans le Partner Center : Microsoft le signe lui-même. Recopie les trois noms depuis la page « Identité du produit ».',
  steam: 'Un dossier prêt pour SteamPipe : le jeu, les scripts d\'envoi et le mode d\'emploi. Seul SteamCMD te demande ton mot de passe Steam.',
  ios: 'Crée le projet Xcode de ton jeu, l\'essaie dans le simulateur et fabrique le .ipa pour l\'App Store.'
};

export function initExport({ esc, icon, studio, S, DIR, cleanErr, saveAll, saveConfig, stop, log, askSecret, filesBy, resolveUrl }) {
  let W = null, g = null, busy = false, xc = { ok: false }, projet = '', fait = null;
  let cible = localStorage.getItem('maxy.export.cible') || { darwin: 'macos', linux: 'linux' }[studio.platform] || 'windows';
  const $ = q => W.querySelector(q), E = () => (S.config.export = S.config.export || {});

  // ---------- Champs ----------
  const champ = (l, k, d = '', o = {}) => `<label class="in-l" for="xp-${k}" title="${esc(o.aide || l)}">${esc(l)}</label><input class="f" id="xp-${k}" data-k="${k}" value="${esc(E()[k] ?? d)}" placeholder="${esc(o.ex || '')}" spellcheck="false"${o.num ? ' inputmode="numeric"' : ''}>`;
  const choix = (l, k, d, L) => `<label class="in-l" for="xp-${k}">${esc(l)}</label><select class="f" id="xp-${k}" data-k="${k}">${L.map(([v, t]) => `<option value="${v}"${(E()[k] ?? d) === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const coche = (l, k, d, t) => `<span class="in-l">${esc(l)}</span><label class="in-check"><input type="checkbox" data-c="${k}"${(E()[k] ?? d) ? ' checked' : ''}>${esc(t)}</label>`;
  function form() {
    const tel = TEL.includes(cible), and = cible === 'apk' || cible === 'aab';
    let h = champ('Nom du jeu', 'nom', S.config.name) + champ('Version', 'version', '1.0.0');
    if (tel) {
      h += champ('Identifiant', 'id', g.id, { ex: 'com.tonnom.tonjeu', aide: 'Unique au monde. Ne le change plus après la première publication.' })
        + champ('Compilation n°', 'code', 1, { num: 1, aide: 'Un nombre plus grand à chaque envoi vers un magasin' })
        + choix('Écran', 'orientation', 'paysage', [['paysage', 'Paysage'], ['portrait', 'Portrait'], ['libre', 'Les deux']])
        + choix('Joystick tactile', 'tactile', 'auto', [['auto', 'Automatique (si le jeu lit le clavier)'], ['oui', 'Toujours'], ['non', 'Jamais']]);
    } else h += champ('Auteur', 'auteur');
    if (S.type === '3d') h += coche('Image', 'plein', true, 'Remplir tout l\'écran');
    if (!tel) h += coche('Démarrage', 'fullscreen', false, 'En plein écran (F11 pour changer)');
    h += `<label class="in-l" for="xp-icone">Icône</label><div class="in-row2"><canvas class="xp-ic" width="64" height="64"></canvas><select class="f" id="xp-icone" data-k="icone"><option value="">Initiale du jeu</option>${filesBy(['png', 'jpg', 'jpeg', 'webp', 'svg']).map(f => `<option${E().icone === f ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></div>`;
    h = `<p class="xp-aide">${esc(AIDE[cible])}</p><div class="in-cb">${h}</div>`;
    const bloc = (t, c) => `<div class="xp-h">${t}</div><div class="in-cb">${c}</div>`;
    if (and) h += bloc('Signature', '<div class="full xp-cle in-note"></div><div class="full in-row2"><button class="un-btn sm" data-a="keySave">Enregistrer une copie…</button><button class="un-btn sm" data-a="keyLoad">Utiliser une clé existante…</button></div>');
    if (cible === 'msix') h += bloc('Partner Center', champ('Identity Name', 'msIdentite', '', { ex: '12345Nom.Jeu' }) + champ('Publisher', 'msEditeur', '', { ex: 'CN=XXXXXXXX-XXXX-…' }) + champ('Nom d\'éditeur', 'msNom'));
    if (cible === 'steam') {
      const sy = E().steamSys || ['windows', 'linux'], L = [['windows', 'Windows'], ['linux', 'Linux, Steam Deck'], ...(g.mac ? [['macos', 'macOS']] : [])];
      h += bloc('Steamworks', `${champ('App ID', 'steam', '', { ex: '1234560', num: 1 })}<span class="in-l">Systèmes</span><div class="in-row2 xp-wrap">${L.map(([v, t]) => `<label class="in-check"><input type="checkbox" data-s="${v}"${sy.includes(v) ? ' checked' : ''}>${t}</label>`).join('')}</div>`);
    }
    if (cible === 'ios') h += bloc('Xcode', `<span class="in-l">Version</span><span>${xc.ok ? esc(xc.version) : 'Introuvable : installe Xcode depuis l\'App Store et ouvre-le une fois.'}</span>${champ('Équipe Apple', 'equipe', '', { ex: 'AB12CD34EF', aide: 'Team ID, sur developer.apple.com, page Membership' })}<div class="full in-row2 xp-wrap"><button class="un-btn sm" data-x="ouvrir">Ouvrir dans Xcode</button><button class="un-btn sm" data-x="simulateur">Essayer dans le simulateur</button><button class="un-btn sm" data-x="archive">Fabriquer le .ipa</button></div>`);
    return h;
  }

  // ---------- Affichage ----------
  const liste = () => CIBLES.filter(c => !c.vu || c.vu(g));
  const dossier = () => localStorage.getItem('maxy.export.dossier') || g.dossier;
  function render() {
    let gr = '';
    $('.xp-l').innerHTML = liste().map(c => `${c.groupe !== gr ? `<div class="xp-g">${gr = c.groupe}</div>` : ''}<button class="xp-i${c.id === cible ? ' on' : ''}" data-t="${c.id}">${icon(c.ic, 14)}<span>${esc(c.nom)}</span><em>${esc(c.fmt)}</em></button>`).join('');
    $('.xp-f').innerHTML = form(); $('.xp-dir').value = dossier(); $('.xp-go').textContent = cible === 'ios' ? 'Créer le projet Xcode' : 'Exporter';
    etat(''); apercu(); cle();
  }
  function etat(t, cls = '', pct = null) {
    t = window.maxyLangue.message(t); const s = $('.xp-st'); s.className = 'xp-st ' + cls; s.textContent = t; s.title = t;
    $('.xp-bar').style.visibility = pct == null ? 'hidden' : ''; if (pct != null) $('.xp-bar i').style.width = pct + '%';
    $('.xp-open').hidden = !(fait && (cls === 'ok' || cls === 'warn'));
  }
  async function cle() {
    const el = W.querySelector('.xp-cle'); if (!el) return;
    const k = await studio.exporter.keyInfo(E().id || g.id); if (!el.isConnected) return;
    el.textContent = k ? `Clé prête, gardée chiffrée sur cet ordinateur (SHA-256 ${k.empreinte.slice(0, 23)}…). Garde une copie ailleurs : sans elle, impossible de mettre le jeu à jour.` : 'La clé est créée au premier export. Garde ensuite une copie ailleurs : sans elle, impossible de mettre le jeu à jour.';
  }

  // ---------- Icône : l'image choisie recadrée en carré, sinon l'initiale du jeu ----------
  async function dessine(n) {
    const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    if (E().icone) try {
      const i = new Image(); i.crossOrigin = 'anonymous'; i.src = resolveUrl(E().icone); await i.decode();
      const w = i.naturalWidth || 512, h = i.naturalHeight || 512, k = n / Math.min(w, h); x.drawImage(i, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); return c;
    } catch { log('warn', `Export : l'image ${E().icone} ne se lit pas, l'icône garde l'initiale du jeu.`); }
    const nom = (E().nom || S.config.name || 'Jeu').trim(); let t = 0; for (const ch of nom) t = (t * 31 + ch.charCodeAt(0)) % 360;
    x.fillStyle = `hsl(${t} 46% 34%)`; x.fillRect(0, 0, n, n); x.fillStyle = '#fff'; x.font = `700 ${n * 0.56}px "Segoe UI", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText([...nom][0].toUpperCase(), n / 2, n * 0.54); return c;
  }
  async function apercu() { const c = W.querySelector('.xp-ic'); if (!c) return; const d = await dessine(64), x = c.getContext('2d'); x.clearRect(0, 0, 64, 64); x.drawImage(d, 0, 0); }
  const iconePng = async () => { const c = await dessine(1024); const b = await new Promise(r => c.toBlob(r, 'image/png')); return new Uint8Array(await b.arrayBuffer()); };

  // ---------- Actions ----------
  async function lance(fn) {
    if (busy) return; busy = true; fait = null; W.classList.add('busy');
    try { await fn(); } catch (e) { etat(cleanErr(e), 'err'); log('error', 'Export : ' + cleanErr(e)); } finally { busy = false; W.classList.remove('busy'); }
  }
  const exporte = () => lance(async () => {
    const bad = await studio.exporter.check(DIR, cible, E()); if (bad.length) return etat(bad[0], 'err');
    if (S.mode !== 'edit') await stop();
    etat('Préparation…', '', 2); await saveAll(); await saveConfig();
    const r = await studio.exporter.run(DIR, cible, E(), await iconePng(), dossier());
    fait = r.main; if (cible === 'ios') { projet = r.folder; localStorage.setItem('maxy.export.xcode.' + DIR, projet); }
    const t = `Exporté : ${r.main}${r.taille ? ` (${(r.taille / 1e6).toFixed(1).replace('.', ',')} Mo)` : ''}`;
    if (cible === 'aab') { E().code = (+E().code || 1) + 1; await saveConfig(); const c = W.querySelector('[data-k="code"]'); if (c) c.value = E().code; }
    etat(r.note || t, r.note ? 'warn' : 'ok'); log('ok', t); if (r.note) log('warn', r.note);
    cle();
  });
  const xcode = action => lance(async () => {
    projet = projet || localStorage.getItem('maxy.export.xcode.' + DIR) || ''; if (!projet) throw new Error('Crée d\'abord le projet Xcode.');
    if (action === 'archive' && !/^[A-Z0-9]{10}$/.test(E().equipe || '')) throw new Error('Mets ton équipe Apple (Team ID, 10 caractères), puis recrée le projet Xcode.');
    etat('Xcode travaille…', '', 30); const r = await studio.exporter.xcodeRun(projet, action);
    if (action === 'archive') fait = r;
    etat(action === 'archive' ? 'Prêt : ' + r : action === 'simulateur' ? `Jeu lancé sur ${r}.` : 'Projet ouvert dans Xcode.', 'ok');
  });
  const secret = async (titre, fn) => { const p = await askSecret(titre); if (p) await lance(() => fn(p)); };

  function ferme() { if (busy) return; W.remove(); W = null; document.removeEventListener('keydown', touche, true); }
  const touche = e => { if (e.key === 'Escape' && !document.querySelector('#modalBack.show')) { e.preventDefault(); e.stopPropagation(); ferme(); } };
  async function ouvre() {
    if (W) return;
    g = await studio.exporter.defaults(DIR); if (g.xcode) xc = await studio.exporter.xcode();
    if (!liste().some(c => c.id === cible)) cible = 'windows';
    W = document.createElement('div'); W.className = 'xp-back';
    W.innerHTML = `<div class="xp" role="dialog" aria-modal="true" aria-label="Exporter le jeu"><div class="xp-t"><span>Exporter le jeu</span><button class="xp-x" title="Fermer (Échap)" aria-label="Fermer">${icon('x', 14)}</button></div>
      <div class="xp-b"><div class="xp-l"></div><div class="xp-f"></div></div>
      <div class="xp-p"><span class="in-l">Dossier</span><input class="f xp-dir" readonly aria-label="Dossier des exports"><button class="un-btn sm" data-a="dir">Parcourir…</button></div>
      <div class="xp-bar"><i></i></div><div class="xp-s"><span class="xp-st" role="status"></span><button class="un-btn sm xp-open" hidden>Montrer dans le dossier</button><button class="un-btn sm primary xp-go"></button></div></div>`;
    document.body.appendChild(W); document.addEventListener('keydown', touche, true); render();
    W.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || busy) return; const a = b.dataset.a;
      if (b.classList.contains('xp-x')) ferme();
      else if (b.dataset.t) { cible = b.dataset.t; localStorage.setItem('maxy.export.cible', cible); fait = null; render(); }
      else if (b.classList.contains('xp-go')) exporte();
      else if (b.classList.contains('xp-open')) studio.exporter.open(fait);
      else if (b.dataset.x) xcode(b.dataset.x);
      else if (a === 'dir') { const d = await studio.exporter.pickDir(dossier()); if (d) { localStorage.setItem('maxy.export.dossier', d); $('.xp-dir').value = d; } }
      else if (a === 'keySave') secret('Mot de passe de la copie (8 caractères au moins)', async p => { const f = await studio.exporter.keySave(E().id || g.id, p); if (f) etat('Copie enregistrée : ' + f, 'ok'); cle(); });
      else if (a === 'keyLoad') secret('Mot de passe de la clé', async p => { if (await studio.exporter.keyLoad(E().id || g.id, p)) etat('Clé remplacée.', 'ok'); cle(); });
    });
    W.addEventListener('change', e => {
      const t = e.target, d = t.dataset;
      if (d.k) {
        const v = t.value.trim(); if (v) E()[d.k] = d.k === 'code' ? Math.max(1, parseInt(v, 10) || 1) : v; else delete E()[d.k];
        if (d.k === 'code') t.value = E().code || 1; if (d.k === 'id') cle(); if (d.k === 'nom' || d.k === 'icone') apercu();
      } else if (d.c) E()[d.c] = t.checked; else if (d.s) E().steamSys = [...W.querySelectorAll('[data-s]:checked')].map(x => x.dataset.s); else return;
      etat(''); saveConfig();
    });
  }
  studio.onExportProgress((t, p) => { if (W && busy) etat(t, '', p ?? 60); });
  return { open: ouvre };
}

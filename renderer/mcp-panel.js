// Onglet « MCP » de l'éditeur : assistants IA, bibliothèques de modèles 3D et création de modèles 3D par IA.
// Les clés tapées ici partent tout de suite dans l'application, qui les chiffre : la fenêtre ne peut plus les relire.
export function mcpPanel({ hote, api, ai, icon, esc, toast, cleanErr, images, trois, assistants, pose }) {
  const E = { services: [], taches: [], bib: 'polyhaven', q: '', res: null, occupe: false, ouvert: {}, texte: '', image: '', texture: true, faces: 0, taille: 1.5, ia: '', soldes: {}, lies: 0 };
  try { Object.assign(E.ouvert, JSON.parse(localStorage.getItem('maxy.mcp') || '{}')); } catch { /* premier passage */ }
  const s = id => E.services.find(x => x.id === id), $ = q => hote.querySelector(q), $$ = q => [...hote.querySelectorAll(q)];
  const etat = r => { E.services = r.services; E.depense = r.depense; E.pont = r.pont; };
  const nomCle = { cle: 'Clé API', id: 'SecretId', secret: 'SecretKey' };
  const section = (k, titre, ic, corps) => `<div class="in-comp${E.ouvert[k] === false ? ' closed' : ''}"><div class="in-ch" data-sec="${k}"><span class="tw">${icon(E.ouvert[k] === false ? 'chevronRight' : 'chevronDown', 12)}</span><span class="cic">${icon(ic, 14)}</span>${titre}</div><div class="in-cb mc">${corps}</div></div>`;
  function service(x) {
    const so = E.soldes[x.id];
    return `<div class="mc-s"><label class="in-check"><input type="checkbox" data-actif="${x.id}"${x.actif ? ' checked' : ''}><b>${esc(x.nom)}</b></label>${x.cles.length ? `<span class="mc-e ${x.pret ? 'ok' : ''}">${x.pret ? 'Clé enregistrée' : 'Clé à ajouter'}</span>` : '<span class="mc-e ok">Gratuit, sans clé</span>'}
      ${x.actif && (x.cles.length || x.modeles.length) ? `<div class="mc-r">${x.modeles.length > 1 ? `<span>Modèle</span><select class="f" data-modele="${x.id}">${x.modeles.map(([v, n]) => `<option value="${esc(v)}"${v === x.modele ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
        ${x.cles.map(c => `<span>${nomCle[c.k]}</span><input class="f" type="password" autocomplete="off" spellcheck="false" data-cle="${x.id}|${c.k}" placeholder="${c.ok ? '••••••••••••••••' : 'Colle ta clé ici'}">`).join('')}
        <span></span><div class="mc-b"><button class="un-btn sm" data-page="${x.id}">${icon('external', 12)}Obtenir une clé</button>${x.pret && !['hunyuan', 'atlas'].includes(x.id) ? `<button class="un-btn sm" data-solde="${x.id}">Vérifier</button>` : ''}${x.cles.some(c => c.ok) ? `<button class="un-btn sm" data-oublie="${x.id}">Effacer</button>` : ''}</div>${so ? `<span></span><span class="mc-e ${so.ok ? 'ok' : 'non'}">${esc(so.txt)}</span>` : ''}</div>` : ''}</div>`;
  }
  const barre = t => `<div class="mc-t"><b>${esc(t.nom)}</b><span class="mc-e ${t.etat === 'fini' ? 'ok' : t.etat === 'erreur' ? 'non' : ''}">${t.etat === 'encours' ? `${t.pct} %` : t.etat === 'fini' ? 'Prêt' : t.etat === 'annule' ? 'Annulé' : 'Raté'}</span>${t.etat === 'encours' ? `<button class="un-ibtn" data-stop="${t.id}" title="Annuler">${icon('x', 12)}</button><i><u style="width:${Math.max(3, t.pct)}%"></u></i>` : ''}${t.erreur && t.etat === 'erreur' ? `<p>${esc(t.erreur)}</p>` : ''}${t.etat === 'fini' && trois() ? `<button class="un-btn sm" data-pose="${t.id}">Poser encore</button>` : ''}</div>`;
  function dessine() {
    if (hote.hidden) return; const haut = hote.scrollTop;
    const bibs = E.services.filter(x => x.genre === 'biblio'), ias = E.services.filter(x => x.genre === 'ia'), mondes = E.services.filter(x => x.genre === 'monde'), dispo = [...ias, ...mondes].filter(x => x.actif && x.pret);
    if (!dispo.some(x => x.id === E.ia)) E.ia = dispo.length ? dispo[0].id : ''; const b = s(E.bib) && s(E.bib).actif ? E.bib : (bibs.find(x => x.actif) || {}).id; E.bib = b || '';
    hote.innerHTML = section('lien', 'Assistants IA', 'plug', `<div class="mc-l"><i class="${E.pont ? 'on' : ''}"></i><span>${E.pont ? `Serveur MCP actif, port ${E.pont}` : 'Serveur MCP arrêté'}</span></div>
        <p class="in-note">${E.lies ? `${E.lies > 1 ? 'Assistants connectés' : 'Assistant connecté'} : ${esc(E.noms)}.` : 'Claude, ChatGPT ou Gemini peuvent construire ton jeu avec toi, dans MaxyEngine.'}</p><button class="un-btn primary" data-lier>${icon('plug', 13)}Connecter un assistant IA</button>
        <label class="in-check"><input type="checkbox" data-depense${E.depense ? ' checked' : ''}>Les assistants IA peuvent utiliser mes crédits</label>`)
      + section('biblio', 'Bibliothèques de modèles', 'box', bibs.map(service).join('') + (E.bib ? `<form class="mc-q" data-cherche><select class="f" data-bib>${bibs.filter(x => x.actif).map(x => `<option value="${x.id}"${x.id === E.bib ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}</select><input class="f" data-q placeholder="Chercher, en anglais : chair, tree…" value="${esc(E.q)}"><button class="un-btn sm">${icon('search', 12)}</button></form>
        ${E.occupe ? '<p class="in-note">Recherche…</p>' : E.res ? (E.res.length ? `<div class="mc-g">${E.res.map((m, i) => `<button data-m="${i}" title="${esc(m.nom)}${m.auteur ? ` · ${esc(m.auteur)}` : ''}${m.licence ? ` · ${esc(m.licence)}` : ''}">${m.image ? `<img src="${esc(m.image)}" loading="lazy" alt="" referrerpolicy="no-referrer">` : icon('box', 26)}<span>${esc(m.nom)}</span><small>${esc(m.licence || '')}</small></button>`).join('')}</div><p class="in-note"><span>${s(E.bib).id === 'sketchfab' ? 'Modèles fournis par Sketchfab.' : s(E.bib).id === 'polypizza' ? 'Modèles fournis par Poly Pizza.' : 'Modèles fournis par Poly Haven, libres (CC0).'}</span> <span>Les auteurs à citer sont notés dans assets/CREDITS.txt.</span></p>` : '<p class="in-note">Rien trouvé. Essaie un autre mot, en anglais.</p>') : ''}` : ''))
      + section('ia', 'Créer un modèle 3D par IA', 'sparkles', ias.map(service).join(''))
      + section('monde', 'Créer un lieu entier par IA', 'mountain', mondes.map(service).join('') + '<p class="in-note">Atlas invente un lieu à partir d\u2019un texte ou d\u2019une image, puis le donne en modèle 3D. Compte plusieurs minutes.</p>')
      + section('creer', 'Nouvelle création', 'plus', dispo.length ? `<div class="mc-r"><span>Avec</span><select class="f" data-ia>${dispo.map(x => `<option value="${x.id}"${x.id === E.ia ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}</select><span>Image</span><select class="f" data-image><option value="">Aucune, je décris</option>${images().map(f => `<option value="${esc(f)}"${f === E.image ? ' selected' : ''}>${esc(f.replace(/^assets\//, ''))}</option>`).join('')}</select><span>Taille</span><label class="mc-n"><input class="f" type="number" min="0.05" max="500" step="0.1" data-taille value="${E.taille}">m</label><span>Triangles</span><input class="f" type="number" min="0" max="300000" step="500" data-faces value="${E.faces || ''}" placeholder="Automatique"></div>
        <textarea class="f" rows="3" data-texte placeholder="Un coffre au trésor en bois avec des ferrures en or">${esc(E.texte)}</textarea>
        <label class="in-check"><input type="checkbox" data-texture${E.texture ? ' checked' : ''}>Avec ses textures</label>
        <button class="un-btn primary" data-creer>${icon('sparkles', 13)}Créer (utilise tes crédits ${esc(s(E.ia).nom)})</button>` : '<p class="in-note">Coche un service plus haut et colle ta clé pour créer des modèles.</p>')
      + (E.taches.length ? section('suivi', 'En cours', 'clock', E.taches.slice(-8).reverse().map(barre).join('')) : '');
    hote.scrollTop = haut; branche();
  }
  const fais = async f => { try { return await f(); } catch (e) { toast(cleanErr(e), true); } };
  function branche() {
    $$('[data-sec]').forEach(b => b.onclick = () => { const k = b.dataset.sec; E.ouvert[k] = E.ouvert[k] === false; localStorage.setItem('maxy.mcp', JSON.stringify(E.ouvert)); dessine(); });
    $('[data-lier]').onclick = assistants;
    $('[data-depense]').onchange = e => fais(async () => { etat(await api.depense(e.target.checked)); dessine(); });
    $$('[data-actif]').forEach(c => c.onchange = () => fais(async () => { etat(await api.regle(c.dataset.actif, { actif: c.checked })); E.res = null; dessine(); }));
    $$('[data-modele]').forEach(c => c.onchange = () => fais(async () => { etat(await api.regle(c.dataset.modele, { modele: c.value })); }));
    $$('[data-page]').forEach(b => b.onclick = () => api.page(b.dataset.page));
    $$('[data-cle]').forEach(c => { c.onkeydown = e => { if (e.key === 'Enter') c.blur(); }; c.onchange = () => { const v = c.value.trim(), [id, k] = c.dataset.cle.split('|'); c.value = ''; if (v) fais(async () => { etat(await api.cle(id, k, v)); delete E.soldes[id]; toast(`Clé ${s(id).nom} enregistrée et chiffrée sur cet ordinateur.`); dessine(); }); }; });
    $$('[data-oublie]').forEach(b => b.onclick = () => fais(async () => { for (const c of s(b.dataset.oublie).cles) etat(await api.cle(b.dataset.oublie, c.k, '')); delete E.soldes[b.dataset.oublie]; dessine(); }));
    $$('[data-solde]').forEach(b => b.onclick = async () => { const id = b.dataset.solde; b.disabled = true; try { const r = await api.solde(id); E.soldes[id] = { ok: true, txt: r.credits !== undefined ? `Clé valide, ${Number(r.credits).toLocaleString()} crédits` : r.compte ? `Clé valide, compte ${r.compte}` : 'Clé valide' }; } catch (e) { E.soldes[id] = { ok: false, txt: cleanErr(e) }; } dessine(); });
    const f = $('[data-cherche]');
    if (f) { $('[data-bib]').onchange = e => { E.bib = e.target.value; E.res = null; dessine(); }; f.onsubmit = async e => { e.preventDefault(); E.q = $('[data-q]').value.trim(); E.occupe = true; dessine(); const b = E.bib; const r = await fais(() => api.cherche(b, E.q)); E.occupe = false; E.res = r || null; dessine(); }; }
    $$('[data-m]').forEach(b => b.onclick = () => { const m = E.res[+b.dataset.m]; fais(async () => { await api.importe(E.bib, m.id, { nom: m.nom, placer: trois() ? { taille: E.bib === 'polyhaven' ? 0 : 1.5 } : null }); toast(`« ${m.nom} » arrive dans le projet…`); }); });
    const lis = (q, k, v = x => x.value) => { const x = $(q); if (x) x.onchange = x.oninput = () => { E[k] = v(x); }; };
    lis('[data-texte]', 'texte'); lis('[data-image]', 'image'); lis('[data-taille]', 'taille', x => Math.max(0.05, +x.value || 1.5)); lis('[data-faces]', 'faces', x => Math.max(0, +x.value || 0)); lis('[data-texture]', 'texture', x => x.checked);
    const ch = $('[data-ia]'); if (ch) ch.onchange = () => { E.ia = ch.value; dessine(); };
    const c = $('[data-creer]'); if (c) c.onclick = () => fais(async () => { c.disabled = true; try { await api.genere({ service: E.ia, texte: E.texte, image: E.image, texture: E.texture, faces: E.faces, placer: trois() ? { taille: E.taille } : null }); } finally { c.disabled = false; } });
    $$('[data-stop]').forEach(b => b.onclick = () => api.annule(b.dataset.stop));
    $$('[data-pose]').forEach(b => b.onclick = () => { const t = E.taches.find(x => x.id === b.dataset.pose); fais(() => pose(t, t.placer || { taille: 1.5 })); });
  }
  const faits = new Set();
  /** Une tâche avance : la barre bouge sans redessiner le reste (on est peut-être en train d'écrire). */
  async function tache(t) {
    const i = E.taches.findIndex(x => x.id === t.id), avant = i >= 0 ? E.taches[i] : null; if (i >= 0) E.taches[i] = t; else E.taches.push(t);
    if (avant && avant.etat === 'encours' && t.etat === 'encours') { const b = $(`[data-stop="${t.id}"]`); if (b) { b.parentElement.querySelector('u').style.width = Math.max(3, t.pct) + '%'; b.parentElement.querySelector('.mc-e').textContent = `${t.pct} %`; return; } }
    if (!hote.contains(document.activeElement) || !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) dessine();
    if (t.etat === 'erreur' && !faits.has(t.id)) { faits.add(t.id); toast(t.erreur, true); }
    if (t.etat === 'fini' && !faits.has(t.id)) { faits.add(t.id); await fais(async () => { const o = await pose(t, t.placer); if (o) await api.place(t.id, o); }); }
  }
  async function charge() {
    if (!api) { hote.innerHTML = '<p class="un-empty">Disponible dans l\u2019application MaxyEngine pour ordinateur.</p>'; return; }
    etat(await api.etat()); try { const l = (await ai.list()).filter(a => a.connected); E.lies = l.length; E.noms = l.map(a => a.label).join(', '); } catch { /* liste indisponible */ } dessine();
  }
  if (api) { api.onTache(tache); api.taches().then(l => { for (const t of l) { faits.add(t.id); E.taches.push(t); } }).catch(() => {}); }
  return { montre(oui) { hote.hidden = !oui; if (oui) charge(); }, recharge: () => { if (!hote.hidden) charge(); } };
}

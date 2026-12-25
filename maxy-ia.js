// Services en ligne de MaxyEngine (panneau MCP) : bibliothèques de modèles 3D et création de modèles 3D par IA.
// Chaque personne utilise ses propres clés. Elles sont chiffrées par le système (safeStorage), restent sur l'ordinateur,
// et ne sont envoyées qu'au service concerné : ni la fenêtre, ni les assistants IA ne peuvent les relire.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const SERVICES = {
  polyhaven: { nom: 'Poly Haven', genre: 'biblio', cles: [], site: 'https://polyhaven.com' },
  sketchfab: { nom: 'Sketchfab', genre: 'biblio', cles: ['cle'], page: 'https://sketchfab.com/settings/password', site: 'https://sketchfab.com' },
  polypizza: { nom: 'Poly Pizza', genre: 'biblio', cles: ['cle'], page: 'https://poly.pizza/settings/api', site: 'https://poly.pizza' },
  meshy: { nom: 'Meshy', genre: 'ia', cles: ['cle'], page: 'https://www.meshy.ai/developers/keys', site: 'https://www.meshy.ai', modeles: [['meshy-7.5', 'Meshy 7.5'], ['meshy-7.1', 'Meshy 7.1'], ['meshy-6-lite', 'Meshy 6 Lite'], ['meshy-t3-preview', 'Smart Topology T3'], ['meshy-t2.5', 'Smart Topology T2.5']] },
  tripo: { nom: 'Tripo', genre: 'ia', cles: ['cle'], page: 'https://developers.tripo3d.ai/en/keys', site: 'https://www.tripo3d.ai', modeles: [['v3.5-20261108', 'Tripo H3.5'], ['v3.1-20260211', 'Tripo H3.1'], ['v3.0-20250812', 'Tripo H3.0']] },
  rodin: { nom: 'Hyper3D Rodin', genre: 'ia', cles: ['cle'], page: 'https://hyper3d.ai/workspace/api-dashboard', site: 'https://hyper3d.ai', modeles: [['Gen-2.5-Low', 'Gen-2.5 Low'], ['Gen-2.5-Medium', 'Gen-2.5 Medium'], ['Gen-2.5-High', 'Gen-2.5 High'], ['Gen-2.5-Extreme-High', 'Gen-2.5 Extreme High']] },
  hunyuan: { nom: 'Tencent Hunyuan 3D', genre: 'ia', cles: ['id', 'secret'], page: 'https://console.tencentcloud.com/capi', site: 'https://www.tencentcloud.com/products/ai3d', modeles: [['3.1', 'HY 3D 3.1'], ['3.0', 'HY 3D 3.0']] },
  atlas: { nom: 'World Labs Atlas', genre: 'monde', cles: ['cle'], page: 'https://atlas.worldlabs.ai/developers', site: 'https://atlas.worldlabs.ai', modeles: [['atlas', 'Atlas']] }
};
const IMAGE = /\.(png|jpe?g|webp)$/i, MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const dors = ms => new Promise(r => setTimeout(r, ms));
const propre = s => String(s || 'modele').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w -]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 48) || 'modele';

module.exports = ({ userData, safeStorage, version, readZip, bases = {}, avis = () => {} }) => {
  const AGENT = `MaxyEngine/${version} (https://maxyengine.web.app)`;
  const B = { polyhaven: 'https://api.polyhaven.com', sketchfab: 'https://api.sketchfab.com/v3', polypizza: 'https://api.poly.pizza/v1.1', meshy: 'https://api.meshy.ai/openapi/v2', tripo: 'https://openapi.tripo3d.ai/v3', rodin: 'https://api.hyper3d.com/api/v2', hunyuan: 'https://hunyuan.intl.tencentcloudapi.com', atlas: 'https://api.atlas.worldlabs.ai/api/v2', ...bases };
  const fichier = () => path.join(userData(), 'services.json');
  let etat = null;
  const lis = () => { if (!etat) { try { etat = JSON.parse(fs.readFileSync(fichier(), 'utf8')); } catch { etat = {}; } } return etat; };
  const ecris = () => { fs.mkdirSync(userData(), { recursive: true }); fs.writeFileSync(fichier(), JSON.stringify(etat, null, 1), { mode: 0o600 }); };
  const S = id => { if (!SERVICES[id]) throw new Error('Service inconnu : ' + id); return lis()[id] || (lis()[id] = {}); };
  /** Une clé, déchiffrée au moment de s'en servir et jamais gardée en clair. */
  function cle(id, k = 'cle') {
    const c = (S(id).cles || {})[k]; if (!c) throw new Error(`${SERVICES[id].nom} : colle d'abord ta clé dans le panneau MCP.`);
    try { return safeStorage.decryptString(Buffer.from(c, 'base64')); } catch { throw new Error(`${SERVICES[id].nom} : la clé n'est plus lisible sur cet ordinateur. Colle-la de nouveau.`); }
  }
  function regle(id, { actif, modele } = {}) { const s = S(id); if (actif !== undefined) s.actif = !!actif; if (modele !== undefined && (SERVICES[id].modeles || []).some(m => m[0] === modele)) s.modele = modele; ecris(); return resume(); }
  function metCle(id, k, valeur) {
    const def = SERVICES[id]; if (!def || !def.cles.includes(k)) throw new Error('Clé inconnue.'); const s = S(id), v = String(valeur || '').trim(); s.cles = s.cles || {};
    if (!v) delete s.cles[k];
    else { if (/[^\x21-\x7e]/.test(v) || v.length > 400) throw new Error("Cette clé contient des caractères inattendus : copie-la en entier, sans espace."); if (!safeStorage.isEncryptionAvailable()) throw new Error("Le système ne peut pas chiffrer la clé : elle n'est pas enregistrée."); s.cles[k] = safeStorage.encryptString(v).toString('base64'); s.actif = true; }
    ecris(); return resume();
  }
  const pret = id => SERVICES[id].cles.every(k => (S(id).cles || {})[k]);
  const actif = id => (S(id).actif === undefined ? id === 'polyhaven' : !!S(id).actif);
  /** Ce que la fenêtre et les assistants peuvent savoir : quels services sont prêts, jamais les clés. */
  const resume = () => Object.entries(SERVICES).map(([id, d]) => ({ id, nom: d.nom, genre: d.genre, cles: d.cles.map(k => ({ k, ok: !!(S(id).cles || {})[k] })), page: d.page, site: d.site, modeles: d.modeles || [], modele: S(id).modele || (d.modeles ? d.modeles[0][0] : ''), actif: actif(id), pret: pret(id) }));
  const exige = id => { if (!SERVICES[id]) throw new Error('Service inconnu : ' + id); if (!actif(id)) throw new Error(`${SERVICES[id].nom} est décoché dans le panneau MCP.`); if (!pret(id)) cle(id, SERVICES[id].cles.find(k => !(S(id).cles || {})[k])); };

  // ---------- Requêtes ----------
  const CODES = { 401: 'clé refusée. Vérifie que tu as collé la clé entière.', 402: 'crédits insuffisants, ou abonnement nécessaire pour utiliser l\u2019API.', 403: 'accès refusé pour cette clé.', 429: 'trop de demandes en même temps. Réessaie dans une minute.' };
  function message(id, code, j) {
    const d = j && (j.message || (j.error && (j.error.message || j.error)) || j.detail || j.error_message); const base = CODES[code] || (code >= 500 ? 'le service est en panne pour le moment.' : 'demande refusée.');
    return `${SERVICES[id].nom} : ${base}${![401, 402].includes(code) && d && typeof d === 'string' ? ` (${d.slice(0, 200)})` : ''}`;
  }
  async function demande(id, url, { method = 'GET', headers = {}, json, body, signal } = {}) {
    let r; const h = { 'User-Agent': AGENT, ...headers }; if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    try { r = await fetch(url, { method, headers: h, body, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000) }); } catch (e) { if (signal && signal.aborted) throw new Error('Annulé.'); throw new Error(`${SERVICES[id].nom} ne répond pas : vérifie ta connexion internet.`); }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* pas du JSON */ }
    if (!r.ok) { const e = new Error(message(id, r.status, j)); e.code = r.status; e.attente = +r.headers.get('retry-after') || 0; throw e; }
    if (!j) throw new Error(`${SERVICES[id].nom} : réponse illisible.`); return j;
  }
  const HOTE = u => { const x = new URL(u); if (x.protocol !== 'https:' && !bases.essai) throw new Error('Adresse de fichier refusée.'); return x; };
  async function telecharge(url, signal, max = 400e6, headers = {}) {
    HOTE(url); let r; try { r = await fetch(url, { headers: { 'User-Agent': AGENT, ...headers }, signal }); } catch (e) { if (signal && signal.aborted) throw new Error('Annulé.'); throw new Error('Le téléchargement du modèle a échoué.'); }
    if (!r.ok) throw new Error(`Le téléchargement du modèle a échoué (${r.status}).`); if (+r.headers.get('content-length') > max) throw new Error('Ce modèle est trop lourd.');
    const L = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > max) throw new Error('Ce modèle est trop lourd.'); L.push(c); } return Buffer.concat(L);
  }

  // ---------- Fichiers du projet ----------
  const dansProjet = (dir, rel) => { const p = path.resolve(dir, rel); if (!p.startsWith(path.resolve(dir) + path.sep)) throw new Error('Chemin en dehors du projet refusé.'); return p; };
  function place(dir, dossier, nom, ext = '') { let rel = `assets/${dossier}/${nom}${ext}`, i = 2; while (fs.existsSync(dansProjet(dir, rel))) rel = `assets/${dossier}/${nom}-${i++}${ext}`; return rel; }
  function pose(dir, rel, data) { const p = dansProjet(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); return rel; }
  function poseGlb(dir, dossier, nom, data) { if (data.length < 20 || data.toString('latin1', 0, 4) !== 'glTF') throw new Error("Le fichier reçu n'est pas un modèle GLB."); return pose(dir, place(dir, dossier, propre(nom), '.glb'), data); }
  function credite(dir, ligne) { const p = dansProjet(dir, 'assets/CREDITS.txt'); fs.mkdirSync(path.dirname(p), { recursive: true }); const a = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : 'Auteurs des modèles utilisés dans ce projet (garde ce fichier, ou recopie ces lignes dans les crédits du jeu)\n\n'; if (!a.includes(ligne)) fs.writeFileSync(p, a + ligne + '\n'); }

  // ---------- Bibliothèques ----------
  let ph = null;
  const BIB = {
    polyhaven: {
      async cherche(q) {
        ph = ph || await demande('polyhaven', B.polyhaven + '/assets?type=models'); const mots = q.toLowerCase().split(/\s+/).filter(Boolean);
        return Object.entries(ph).filter(([k, a]) => { const t = `${k} ${a.name} ${(a.tags || []).join(' ')} ${a.category || ''} ${(a.categories || []).join(' ')}`.toLowerCase(); return mots.every(m => t.includes(m)); }).sort((a, b) => (b[1].download_count || 0) - (a[1].download_count || 0)).slice(0, 24)
          .map(([k, a]) => ({ id: k, nom: a.name, image: a.thumbnail_url, auteur: Object.keys(a.authors || {}).join(', '), licence: 'CC0', triangles: a.polycount }));
      },
      async importe(dir, id, signal) {
        if (!/^[\w-]+$/.test(id)) throw new Error('Modèle inconnu.'); const deja = `assets/modeles/${propre(id)}/${propre(id)}.gltf`; if (fs.existsSync(dansProjet(dir, deja))) return { rel: deja, credit: '' };      // déjà téléchargé : le même fichier resert
        const f = await demande('polyhaven', `${B.polyhaven}/files/${id}`), g = f.gltf && (f.gltf['1k'] || Object.values(f.gltf)[0]); if (!g || !g.gltf) throw new Error('Ce modèle n\u2019existe pas en glTF.');
        const base = place(dir, 'modeles', propre(id)), rel = `${base}/${propre(id)}.gltf`; const autres = Object.entries(g.gltf.include || {});
        for (const [nom, x] of autres) pose(dir, `${base}/${nom}`, await telecharge(x.url, signal)); pose(dir, rel, await telecharge(g.gltf.url, signal)); return { rel, credit: '' };
      }
    },
    sketchfab: {
      async cherche(q) {
        const r = await demande('sketchfab', `${B.sketchfab}/search?type=models&downloadable=true&count=24&q=${encodeURIComponent(q)}`);
        return (r.results || []).map(m => ({ id: m.uid, nom: m.name, image: ((m.thumbnails && m.thumbnails.images) || []).slice().sort((a, b) => Math.abs(a.width - 256) - Math.abs(b.width - 256)).map(i => i.url)[0], auteur: m.user && (m.user.displayName || m.user.username), licence: m.license && (m.license.label || m.license.slug) || '', triangles: m.faceCount, page: m.viewerUrl }));
      },
      async importe(dir, id, signal) {
        if (!/^[a-f0-9]{16,40}$/i.test(id)) throw new Error('Modèle inconnu.'); const h = { Authorization: 'Token ' + cle('sketchfab') };
        const m = await demande('sketchfab', `${B.sketchfab}/models/${id}`, { signal }), d = await demande('sketchfab', `${B.sketchfab}/models/${id}/download`, { headers: h, signal }), u = d.gltf && d.gltf.url; if (!u) throw new Error('Ce modèle ne se télécharge pas en glTF.');
        const z = readZip(await telecharge(u, signal)), nom = propre(m.name), base = place(dir, 'modeles', nom); let rel = null;
        for (const [n, data] of Object.entries(z)) { if (n.endsWith('/') || n.split(/[\\/]/).includes('..') || path.isAbsolute(n) || !/\.(gltf|glb|bin|png|jpe?g|webp|ktx2|txt)$/i.test(n)) continue; const p = pose(dir, `${base}/${n}`, data); if (/\.(gltf|glb)$/i.test(n)) rel = p; }
        if (!rel) throw new Error("L'archive ne contient pas de modèle."); const lic = m.license && (m.license.label || m.license.fullName) || 'licence à vérifier sur la page';
        return { rel, credit: `« ${m.name} » par ${m.user && (m.user.displayName || m.user.username) || '?'} (Sketchfab), ${lic} : ${m.viewerUrl || ''}` };
      }
    },
    polypizza: {
      async cherche(q) {
        const r = await demande('polypizza', `${B.polypizza}/search/${encodeURIComponent(q || 'tree')}?Limit=24`, { headers: { 'x-auth-token': cle('polypizza') } });
        return (r.results || []).map(m => ({ id: m.ID, nom: m.Title, image: m.Thumbnail, auteur: m.Creator && m.Creator.Username, licence: m.Licence, triangles: m['Tri Count'], anime: !!m.Animated }));
      },
      async importe(dir, id, signal) {
        if (!/^[\w-]+$/.test(id)) throw new Error('Modèle inconnu.'); const m = await demande('polypizza', `${B.polypizza}/model/${id}`, { headers: { 'x-auth-token': cle('polypizza') }, signal });
        return { rel: poseGlb(dir, 'modeles', m.Title, await telecharge(m.Download, signal)), credit: /cc0/i.test(m.Licence || '') ? '' : m.Attribution || `« ${m.Title} » (Poly Pizza), ${m.Licence}` };
      }
    }
  };
  async function cherche(id, q) { exige(id); if (!BIB[id]) throw new Error('Bibliothèque inconnue.'); return BIB[id].cherche(String(q || '').slice(0, 80)); }

  // ---------- Création de modèles 3D ----------
  /** Attend la fin d'une tâche : questionne le service de moins en moins souvent, sans jamais refaire la demande payante. */
  async function attend(t, lire, max = 25 * 60e3) {
    const fin = Date.now() + max; let pas = 4000, rates = 0; const k = bases.essai ? 0.02 : 1;
    for (;;) {
      if (t.arret.signal.aborted) throw new Error('Annulé.'); await dors(pas * k); let r;
      try { r = await lire(); rates = 0; } catch (e) { if (t.arret.signal.aborted) throw new Error('Annulé.'); if (e.code && e.code < 500 && e.code !== 429 || ++rates > 6) throw e; await dors((e.attente * 1000 || 5000) * k); continue; }
      if (r.pct !== undefined) avance(t, r.pct); if (r.ok) return r.ok; if (r.erreur) throw new Error(r.erreur); if (Date.now() > fin) throw new Error('Le service met trop longtemps. Le modèle est peut-être sur ton compte : regarde sur son site.'); pas = Math.min(12000, pas * 1.15);
    }
  }
  const uri = im => `data:${im.mime};base64,${im.data.toString('base64')}`;
  const GEN = {
    async meshy(t, o) {
      const h = { Authorization: 'Bearer ' + cle('meshy') }, sm = /^meshy-t/.test(o.modele), b = { ai_model: o.modele, should_texture: o.texture, target_formats: ['glb'] };
      if (o.texture) { b.texture_model = 'meshy-7'; b.enable_pbr = true; } if (o.image) b.image_url = uri(o.image); else b.prompt = o.texte.slice(0, 800);
      if (o.faces) { b.target_polycount = Math.max(100, Math.min(sm ? 15000 : 300000, o.faces)); if (!sm) b.should_remesh = true; }
      const r = await demande('meshy', `${B.meshy}/${o.image ? 'image-to-3d' : 'text-to-3d'}`, { method: 'POST', headers: h, json: b, signal: t.arret.signal }), id = r.id || r.result; if (!id) throw new Error('Meshy : réponse inattendue.');
      return attend(t, async () => { const x = await demande('meshy', `${B.meshy}/tasks/${id}`, { headers: h, signal: t.arret.signal }); if (x.status === 'SUCCEEDED') return { ok: { url: x.output.model_urls.glb, credits: x.consumed_credits } }; if (x.status === 'FAILED' || x.status === 'CANCELED') return { erreur: `Meshy : ${(x.task_error && x.task_error.message) || 'la création a échoué'}. Les crédits sont rendus.` }; return { pct: x.progress || 0 }; });
    },
    async tripo(t, o) {
      const h = { Authorization: 'Bearer ' + cle('tripo') }, b = { model: o.modele, texture: o.texture, pbr: o.texture }; if (o.faces) b.face_limit = o.faces;
      if (o.image) { const f = new FormData(); f.append('file', new Blob([o.image.data], { type: o.image.mime }), o.image.nom); b.input = (await demande('tripo', B.tripo + '/files', { method: 'POST', headers: h, body: f, signal: t.arret.signal })).data.file_token; } else b.prompt = o.texte.slice(0, 1024);
      const r = await demande('tripo', `${B.tripo}/generation/${o.image ? 'image-to-model' : 'text-to-model'}`, { method: 'POST', headers: h, json: b, signal: t.arret.signal }), id = r.data && r.data.task_id; if (!id) throw new Error('Tripo : réponse inattendue.');
      return attend(t, async () => { const x = (await demande('tripo', `${B.tripo}/tasks/${id}`, { headers: h, signal: t.arret.signal })).data; if (x.status === 'success') return { ok: { url: x.output.model_url, credits: x.credits_consumed } }; if (['failed', 'cancelled', 'banned', 'expired'].includes(x.status)) return { erreur: `Tripo : ${x.error_message || 'la création a échoué'}.` }; return { pct: x.progress || 0 }; });
    },
    async rodin(t, o) {
      const h = { Authorization: 'Bearer ' + cle('rodin') }, f = new FormData(); f.append('tier', o.modele); f.append('geometry_file_format', 'glb'); f.append('material', o.texture ? 'PBR' : 'None'); if (o.faces) f.append('quality_override', String(Math.max(500, o.faces)));
      if (o.image) f.append('images', new Blob([o.image.data], { type: o.image.mime }), o.image.nom); if (o.texte) f.append('prompt', o.texte.slice(0, 1024));
      const r = await demande('rodin', B.rodin + '/rodin', { method: 'POST', headers: h, body: f, signal: t.arret.signal }); if (r.error || !r.uuid) throw new Error(`Hyper3D Rodin : ${r.message || r.error || 'demande refusée'}.`);
      await attend(t, async () => { const x = await demande('rodin', B.rodin + '/status', { method: 'POST', headers: h, json: { subscription_key: r.jobs.subscription_key }, signal: t.arret.signal }), l = x.jobs || []; if (l.some(j => j.status === 'Failed')) return { erreur: 'Hyper3D Rodin : la création a échoué.' }; const n = l.filter(j => j.status === 'Done').length; if (l.length && n === l.length) return { ok: true }; return { pct: Math.min(95, 10 + 80 * n / (l.length || 1)) }; });
      const d = await demande('rodin', B.rodin + '/download', { method: 'POST', headers: h, json: { task_uuid: r.uuid }, signal: t.arret.signal }), g = (d.list || []).find(x => /\.glb$/i.test(x.name)); if (!g) throw new Error('Hyper3D Rodin : pas de fichier GLB.'); return { url: g.url, credits: r.consumed };
    },
    async hunyuan(t, o) {
      const appelle = (action, p) => { const s = signeTencent(cle('hunyuan', 'id'), cle('hunyuan', 'secret'), new URL(B.hunyuan).host, action, JSON.stringify(p)); return demande('hunyuan', B.hunyuan, { method: 'POST', headers: s.headers, body: s.body, signal: t.arret.signal }).then(r => { const R = r.Response || r; if (R.Error) throw new Error(`Tencent Hunyuan 3D : ${R.Error.Message || R.Error.Code}`); return R; }); };
      const p = { Model: o.modele, GenerateType: o.texture ? 'Normal' : 'Geometry', EnablePBR: !!o.texture }; if (o.faces) p.FaceCount = Math.max(3000, Math.min(1500000, o.faces)); if (o.image) p.ImageBase64 = o.image.data.toString('base64'); else p.Prompt = o.texte.slice(0, 1024);
      const j = (await appelle('SubmitHunyuanTo3DProJob', p)).JobId;
      return attend(t, async () => { const x = await appelle('QueryHunyuanTo3DProJob', { JobId: j }); if (x.Status === 'DONE') { const g = (x.ResultFile3Ds || []).find(f => /glb/i.test(f.Type || '') || /\.glb/i.test(f.Url || '')); return g ? { ok: { url: g.Url } } : { erreur: 'Tencent Hunyuan 3D : pas de fichier GLB.' }; } if (x.Status === 'FAIL') return { erreur: `Tencent Hunyuan 3D : ${x.ErrorMessage || 'la création a échoué'}.` }; return { pct: x.Status === 'RUN' ? 40 : 5 }; });
    },
    /** Un lieu entier : une image, sa profondeur, d'autres vues autour, puis un maillage avec ses textures. */
    async atlas(t, o) {
      const h = { 'WLT-Api-Key': cle('atlas') }, tache = async (nom, corps, de, a) => { const r = await demande('atlas', `${B.atlas}/tasks:${nom}`, { method: 'POST', headers: { ...h, 'Idempotency-Key': crypto.randomUUID() }, json: corps, signal: t.arret.signal }); avance(t, de); return attend(t, async () => { const x = await demande('atlas', `${B.atlas}/operations/${encodeURIComponent(r.id)}`, { headers: h, signal: t.arret.signal }); if (x.done) return x.error ? { erreur: `World Labs Atlas : ${x.error.message || 'la création a échoué'}.` } : { ok: x.response }; return { pct: Math.min(a - 1, t.pct + 1) }; }); };
      const im = o.image ? { base64: o.image.data.toString('base64') } : (r => ({ assetId: r.frames[0].imageAsset.assetId }))(await tache('atlasTextToImage', { prompt: o.texte, enhancePrompt: true, aspectRatio: '16:9' }, 2, 15));
      const base = (await tache('images2PosedRGBD', { frames: [{ imageAsset: im }], targetResolution: [1280, 720] }, 16, 30)).frames[0], garde = f => ({ imageAsset: { assetId: f.imageAsset.assetId }, camera: f.camera, depth: f.depth.depthAsset ? { depthAsset: { assetId: f.depth.depthAsset.assetId } } : f.depth });
      const vues = await tache('atlasGenerate', { contextFrames: [garde(base)], targetCameras: autour(base.camera), returnDepth: true, ...(o.texte ? { prompt: o.texte } : {}) }, 31, 60);
      const sp = await tache('posedImages2Splats', { posedFrames: [garde(base), ...vues.frames.map(garde)], ...(o.texte ? { prompt: o.texte } : {}) }, 61, 82), n = Object.keys(sp.refinedSplats || {}).sort((a, b) => parseInt(b, 10) - parseInt(a, 10))[0]; if (!n) throw new Error('World Labs Atlas : le lieu reçu est vide.');
      const m = await tache('splats2Mesh', { splatAsset: { assetId: sp.refinedSplats[n].assetId }, textureMode: 'image_texture', textureSize: 4096 }, 83, 97); return { url: m.mesh.url };
    }
  };
  /** Six vues qui tournent autour de la première, un peu décalées : la profondeur en a besoin. */
  function autour(cam) {
    const [x, y, z, w] = cam.extrinsics.quaternion, p = cam.extrinsics.position, haut = cam.extrinsics.coordinateSystem === 'rdf' ? -1 : 1;
    return [55, -55, 110, -110, 165, -165].map(deg => { const a = deg * Math.PI / 360 * haut, s = Math.sin(a), c = Math.cos(a); return { extrinsics: { ...cam.extrinsics, position: [p[0] + Math.sin(2 * a) * 0.25, p[1], p[2] + (1 - Math.cos(2 * a)) * 0.25], quaternion: [x * c - z * s, y * c + w * s, z * c + x * s, w * c - y * s] }, intrinsics: cam.intrinsics }; });
  }
  function signeTencent(id, secret, hote, action, body, quand = Math.floor(Date.now() / 1000)) {
    const service = hote.split('.')[0], jour = new Date(quand * 1000).toISOString().slice(0, 10), H = (k, s) => crypto.createHmac('sha256', k).update(s).digest(), sha = s => crypto.createHash('sha256').update(s).digest('hex'), type = 'application/json; charset=utf-8';
    const canon = `POST\n/\n\ncontent-type:${type}\nhost:${hote}\n\ncontent-type;host\n${sha(body)}`, portee = `${jour}/${service}/tc3_request`, texte = `TC3-HMAC-SHA256\n${quand}\n${portee}\n${sha(canon)}`, sig = crypto.createHmac('sha256', H(H(H('TC3' + secret, jour), service), 'tc3_request')).update(texte).digest('hex');
    return { body, headers: { 'Content-Type': type, 'X-TC-Action': action, 'X-TC-Version': '2023-09-01', 'X-TC-Region': 'ap-singapore', 'X-TC-Timestamp': String(quand), Authorization: `TC3-HMAC-SHA256 Credential=${id}/${portee}, SignedHeaders=content-type;host, Signature=${sig}` } };
  }
  const taches = new Map(); let seq = 0;
  const vue = t => ({ id: t.id, genre: t.genre, service: t.service, nom: t.nom, etat: t.etat, pct: Math.round(t.pct), rel: t.rel || '', erreur: t.erreur || '', credits: t.credits, credit: t.credit || '', placer: t.placer || null, objet: t.objet || '', dir: t.dir });
  function lance(dir, genre, service, nom, placer, travail) {
    const t = { id: 'g' + ++seq, genre, dir, service, nom, placer, etat: 'encours', pct: 0, arret: new AbortController() }; taches.set(t.id, t); avis(vue(t));
    t.fin = (async () => { try { await travail(t); t.etat = 'fini'; t.pct = 100; } catch (e) { t.etat = t.arret.signal.aborted ? 'annule' : 'erreur'; t.erreur = e.message; } avis(vue(t)); })();
    return t;
  }
  /** Télécharge un modèle d'une bibliothèque dans le projet. */
  function importe(dir, id, modele, { nom = '', placer = null } = {}) {
    exige(id); if (!BIB[id]) throw new Error('Bibliothèque inconnue.');
    return vue(lance(dir, 'import', id, String(nom || modele).slice(0, 60), placer, async t => { const r = await BIB[id].importe(dir, String(modele), t.arret.signal); if (r.credit) credite(dir, r.credit); t.rel = r.rel; t.credit = r.credit; }));
  }
  function avance(t, pct) { if (pct > t.pct) { t.pct = Math.min(99, pct); avis(vue(t)); } }
  /** Lance une création (elle utilise les crédits du compte de la personne) et rend tout de suite son numéro. */
  function genere(dir, { service, texte = '', image = '', nom = '', texture = true, faces = 0, modele, placer = null } = {}) {
    exige(service); if (!GEN[service]) throw new Error(`${SERVICES[service].nom} ne crée pas de modèles.`); texte = String(texte).trim(); if (!texte && !image) throw new Error('Décris le modèle, ou choisis une image.');
    if ([...taches.values()].filter(t => t.genre === 'ia' && t.etat === 'encours').length >= 3) throw new Error('Trois créations sont déjà en cours : attends la fin d\u2019une d\u2019elles.');
    let im = null; if (image) { const p = dansProjet(dir, image); if (!IMAGE.test(p) || !fs.existsSync(p)) throw new Error('Choisis une image PNG, JPG ou WebP du projet.'); if (fs.statSync(p).size > 20e6) throw new Error('Cette image dépasse 20 Mo.'); im = { data: fs.readFileSync(p), mime: MIME[path.extname(p).slice(1).toLowerCase()], nom: path.basename(p) }; }
    const M = SERVICES[service].modeles.map(m => m[0]), m = M.includes(modele) ? modele : S(service).modele && M.includes(S(service).modele) ? S(service).modele : M[0];
    return vue(lance(dir, 'ia', service, String(nom || texte || path.basename(image, path.extname(image))).slice(0, 48).trim(), placer, async t => {
      const r = await GEN[service](t, { texte, image: im, texture: texture !== false, faces: Math.max(0, Math.round(+faces) || 0), modele: m }); avance(t, 98);
      t.credits = r.credits; t.rel = poseGlb(dir, 'ia', t.nom, await telecharge(r.url, t.arret.signal));
    }));
  }
  const annule = id => { const t = taches.get(id); if (t && t.etat === 'encours') t.arret.abort(); return true; };
  async function etatTache(id, attente = 0) { const t = taches.get(id); if (!t) throw new Error('Création inconnue : ' + id); if (attente && t.etat === 'encours') await Promise.race([t.fin, dors(Math.min(25000, attente))]); if (t.etat === 'fini' && t.placer) for (let i = 0; i < 40 && !t.objet; i++) await dors(150); return vue(t); }
  /** Vérifie une clé sans rien dépenser : le solde du compte. */
  async function solde(id) {
    exige(id);
    if (id === 'meshy') { const r = await demande(id, B.meshy + '/balance', { headers: { Authorization: 'Bearer ' + cle(id) } }); return { ok: true, credits: r.balance }; }
    if (id === 'tripo') { const r = await demande(id, B.tripo + '/account/balance', { headers: { Authorization: 'Bearer ' + cle(id) } }); return { ok: true, credits: r.data.balance }; }
    if (id === 'rodin') { const r = await demande(id, B.rodin + '/check_balance', { headers: { Authorization: 'Bearer ' + cle(id) } }); return { ok: true, credits: r.balance }; }
    if (id === 'sketchfab') { const r = await demande(id, B.sketchfab + '/me', { headers: { Authorization: 'Token ' + cle(id) } }); return { ok: true, compte: r.displayName || r.username }; }
    if (id === 'polypizza') { await BIB.polypizza.cherche('tree'); return { ok: true }; }
    return { ok: null };      // pas de vérification gratuite chez ce service
  }
  /** L'éditeur a posé le modèle dans la scène : l'assistant l'apprend avec l'état de la tâche. */
  const place3d = (id, objet) => { const t = taches.get(id); if (t) t.objet = String(objet); };
  const depense = on => { if (on !== undefined) { lis().depense = !!on; ecris(); } return !!lis().depense; };      // les assistants IA peuvent-ils lancer des créations payantes ?
  return { SERVICES, resume, depense, place3d, regle, metCle, cherche, importe, genere, annule, etatTache, solde, liste: () => [...taches.values()].map(vue), _: { signeTencent, autour } };
};

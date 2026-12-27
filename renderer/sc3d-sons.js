// Sons de la nature : pluie, vent, mer, rivière, oiseaux et grillons suivent la scène, et le tonnerre arrive après l'éclair.
// Rien n'est enregistré : les sons sont calculés (sound-fx.js), à part, dans un fil de travail, la première fois qu'on en a besoin.
// Éteint tant que la scène ne le demande pas (nature.sound).
import { fabrique } from './sound-fx.js';

const FIL = typeof document === 'undefined';
if (FIL) self.onmessage = e => { const { id, r, n } = e.data; try { const s = fabrique(id, r); self.postMessage({ n, g: s.g, d: s.d, sr: s.sr }, [s.g.buffer, s.d.buffer]); } catch (x) { self.postMessage({ n, erreur: String(x.message || x) }); } };

const borne = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (x, a, b) => { const t = borne((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RECETTES = {
  pluie: ['pluie', {}], averse: ['pluie', { taille: 2.2, graine: 4 }], vent: ['vent', {}], tempete: ['vent', { graine: 3, brillance: .8, durete: .9 }], mer: ['mer', {}], riviere: ['riviere', {}], oiseaux: ['oiseaux', {}], grillons: ['grillons', {}],
  eclat: ['tonnerre', { graine: 2, distance: 0 }], gronde: ['tonnerre', { graine: 5, distance: .55 }], loin: ['tonnerre', { graine: 8, distance: .85 }]
};
let fil = null, numero = 0; const attente = new Map();
/** Calcule un son hors du fil de l'image ; si le navigateur refuse, on le calcule ici. */
function calcule(id, r) {
  const ici = () => { const s = fabrique(id, r); return { g: s.g, d: s.d, sr: s.sr }; };
  if (fil === false) return Promise.resolve().then(ici);
  return new Promise((ok, non) => {
    try {
      if (!fil) {
        fil = new Worker(new URL('./sc3d-sons.js', import.meta.url), { type: 'module' });
        fil.onmessage = e => { const a = attente.get(e.data.n); attente.delete(e.data.n); if (a) e.data.erreur ? a.non(new Error(e.data.erreur)) : a.ok(e.data); };
        fil.onerror = () => { fil = false; for (const a of attente.values()) a.ok(a.ici()); attente.clear(); };
      }
      attente.set(++numero, { ok, non, ici }); fil.postMessage({ id, r, n: numero });
    } catch { fil = false; ok(ici()); }
  });
}

/** Le volume voulu de chaque son, selon le temps, l'heure, l'eau et les arbres autour. Séparé pour être vérifié sans haut-parleur. */
export function melangeNature({ pluie = 0, neige = 0, vent = 0, jour = 1, vagues = 0, mer = 1e9, riviere = 1e9, arbres = false, sousEau = false }) {
  const calme = (1 - ss(vent, 8, 16)) * (1 - ss(pluie, 0.05, 0.4)) * (1 - ss(neige, 0.1, 0.6)), v = {
    pluie: ss(pluie, 0, 0.8) * 0.75, averse: ss(pluie, 1, 1.6) * 0.7,
    vent: ss(vent, 1.5, 12) * 0.55 + (arbres ? 0.08 * ss(vent, 0.5, 5) : 0), tempete: ss(vent, 12, 24) * 0.6,
    mer: Math.exp(-mer / 45) * (0.22 + 0.7 * ss(vagues, 0.15, 2.2)), riviere: Math.exp(-riviere / 16) * 0.6,
    oiseaux: arbres ? ss(jour, 0.35, 0.8) * calme * 0.5 : 0, grillons: arbres ? (1 - ss(jour, 0.05, 0.3)) * calme * 0.4 : 0
  };
  if (sousEau) for (const k in v) v[k] *= k === 'mer' || k === 'riviere' ? 0.5 : 0.18;
  return v;
}

/** Une ambiance par monde. */
class Ambiance {
  constructor() {
    const C = window.AudioContext || window.webkitAudioContext; this.ctx = new C(); const c = this.ctx;
    this.sortie = c.createGain(); this.sortie.gain.value = 0; this.voile = c.createBiquadFilter(); this.voile.type = 'lowpass'; this.voile.frequency.value = 20000;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 8; this.voile.connect(this.sortie).connect(lim).connect(c.destination);
    this.sons = {}; this.vol = {}; this.vu = performance.now();
    // Les navigateurs attendent un geste du joueur avant de laisser jouer un son
    this.geste = () => { if (c.state === 'suspended' && !this.pause) c.resume().catch(() => {}); }; for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, this.geste, { passive: true });
    // Jeu arrêté ou en pause : l'image n'appelle plus, le son s'éteint
    this.garde = setInterval(() => { if (performance.now() - this.vu > 400) this.dort(); }, 250);
  }
  dort() { if (this.pause) return; this.pause = true; this.sortie.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); setTimeout(() => { if (this.pause) this.ctx.suspend().catch(() => {}); }, 450); }
  reveille() { this.vu = performance.now(); if (!this.pause) return; this.pause = false; this.ctx.resume().catch(() => {}); }
  tampon(nom) {
    const s = this.sons[nom]; if (s) return s.b; const e = this.sons[nom] = { b: null }, [id, r] = RECETTES[nom];
    calcule(id, r).then(d => { if (this.ctx.state === 'closed') return; const b = this.ctx.createBuffer(2, d.g.length, d.sr); b.copyToChannel(d.g, 0); b.copyToChannel(d.d, 1); e.b = b; }).catch(x => console.warn('Son de la nature : ' + x.message)); return null;
  }
  regle(nom, v) {
    if (v < 0.004 && !this.vol[nom]) return; const b = this.tampon(nom); if (!b) return; let n = this.vol[nom];
    if (!n) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(this.voile); s.start(0, Math.random() * b.duration); n = this.vol[nom] = { s, g }; }
    n.g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.6);
  }
  /** Le son va à 340 m par seconde : près il claque, loin il gronde. */
  tonnerre(d, delai, sousEau) {
    const nom = d < 350 ? 'eclat' : d < 1100 ? 'gronde' : 'loin', b = this.tampon(nom); if (!b || this.pause) return false;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = 0.86 + Math.random() * 0.26; g.gain.value = (0.35 + 1.05 * Math.exp(-d / 700)) * (sousEau ? 0.3 : 1); s.connect(g).connect(this.voile); s.start(c.currentTime + borne(delai, 0, 8)); return true;
  }
  ferme() { clearInterval(this.garde); for (const e of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(e, this.geste); this.ctx.close().catch(() => {}); }
}

/** À quelle distance sont la mer et la rivière les plus proches de la caméra ? Quelques points autour d'elle suffisent. */
function eauProche(world, c, waterAt, sol) {
  let mer = 1e9, riv = 1e9, vagues = 0;
  for (const r of [0, 6, 14, 28, 55, 100]) for (let i = 0; i < (r ? 8 : 1); i++) {
    const a = i * Math.PI / 4 + r, h = waterAt(world, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, true); if (!h) continue; const s = sol(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r); if (s != null && s > h.height + 0.3) continue;   // ici, la mer passe sous la terre
    const w = h.water.userData.water, u = w && w.def, d = Math.hypot(r, c.y - h.height); if (!u) continue;
    if (d < mer) { mer = d; vagues = Math.max(0, +u.height || 0) * (w.factor || 1); }
  }
  // rivières du terrain : leur ruban suit le lit, un point sur neuf suffit
  for (const o of world.sons.rivieres || []) { const q = o.geometry.attributes.position, m = o.matrixWorld.elements; for (let i = 4; i < q.count; i += 9) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), dx = m[0] * x + m[4] * y + m[8] * z + m[12] - c.x, dy = m[1] * x + m[5] * y + m[9] * z + m[13] - c.y, dz = m[2] * x + m[6] * y + m[10] * z + m[14] - c.z; riv = Math.min(riv, Math.hypot(dx, dy, dz)); } }
  return { mer, riviere: riv, vagues };
}
/** Y a-t-il des arbres (oiseaux, grillons) et des rivières dans la scène ? */
function regarde(world, A) { A.arbres = false; A.rivieres = []; A.terrains = []; world.scene.traverseVisible(o => { if (!o.isMesh) return; if (o.userData.def && o.userData.def.kind === 'terrain') A.terrains.push(o); if (o.userData.riviere) A.rivieres.push(o); else if (o.material && o.material.alphaToCoverage) A.arbres = true; }); }

/** À chaque image du jeu. outils : { waterAt, meteo, sol } de sc3d-nature.js. */
export function majSons(world, dt, { camera, playing }, { waterAt, meteo, sol }) {
  const N = world.nature, force = N ? borne(+N.nat.sound || 0, 0, 2) : 0; let A = world.sons;
  if (!playing || !N || !camera || (!force && !A)) return;
  if (!A) { if (typeof window === 'undefined' || !(window.AudioContext || window.webkitAudioContext)) return; try { A = world.sons = new Ambiance(); } catch { return; } world.onEclair = (d, delai) => { if (+N.nat.sound) A.tonnerre(d, delai, world.underwater); }; }
  A.reveille(); A.t = (A.t || 0) - dt; if (A.t > 0) return; A.t = 0.2;
  const W = meteo[N.nat.weather] || meteo.clair, p = A.p = camera.getWorldPosition(A.p || camera.position.clone());
  A.n = (A.n || 0) + 1; if (A.n % 20 === 1) regarde(world, A); if (A.n % 3 === 1) A.eau = eauProche(world, p, waterAt, sol);
  if (N.nat.weather === 'orage') for (const k of ['eclat', 'gronde', 'loin']) A.tampon(k);   // prêts avant le premier éclair
  const v = melangeNature({ pluie: W.rain, neige: W.snow, vent: N.wind.speed * (N.gust || 1), jour: N.dayK ?? 1, ...A.eau, arbres: A.arbres, sousEau: world.underwater }); A.dernier = v;
  for (const k in v) A.regle(k, v[k]);
  const t = A.ctx.currentTime; A.sortie.gain.setTargetAtTime(force, t, 0.25); A.voile.frequency.setTargetAtTime(world.underwater ? 420 : 20000, t, 0.12);
}
export function fermeSons(world) { if (world.sons) { world.sons.ferme(); world.sons = null; world.onEclair = null; } }

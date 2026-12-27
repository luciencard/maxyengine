// Musique de MaxyEngine : compositeur (accords, thème, contre-chant, arpèges, basse, batterie, forme du morceau), table de mixage et mastering.
// Tout est calculé : les morceaux créés sont à toi, sans licence à citer.
import { SR, bruit, filtre, enveloppe, ton, modes, hasard } from './sound-fx.js';

export const SCALES = {
  majeure: [0, 2, 4, 5, 7, 9, 11], mineure: [0, 2, 3, 5, 7, 8, 10], 'mineure harmonique': [0, 2, 3, 5, 7, 8, 11], dorien: [0, 2, 3, 5, 7, 9, 10], phrygien: [0, 1, 3, 5, 7, 8, 10], lydien: [0, 2, 4, 6, 7, 9, 11], mixolydien: [0, 2, 4, 5, 7, 9, 10],
  pentatonique: [0, 2, 4, 7, 9], 'pentatonique mineure': [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10], 'hijaz (oriental)': [0, 1, 4, 5, 7, 8, 10], 'raga bhairav': [0, 1, 4, 5, 7, 8, 11],
  'japonaise (in)': [0, 1, 5, 7, 8], 'pélog (gamelan)': [0, 1, 3, 7, 8], chromatique: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
};
const PARENT = { pentatonique: 'majeure', 'pentatonique mineure': 'mineure', blues: 'dorien', 'japonaise (in)': 'phrygien', 'pélog (gamelan)': 'phrygien', chromatique: 'mineure' };

// ---------------------------------------------------------------- styles
// prog : suites d'accords (degrés, 0 = premier) pour les parties A et B ; pistes : [rôle, instrument, volume, panoramique, réverbération, écho]
const st = (nom, tempo, gamme, A, B, pistes, o = {}) => ({ nom, tempo, gamme, A, B, pistes, ...o });
export const STYLES = {
  aventure: st('Aventure', 112, 'majeure', [0, 4, 5, 3], [3, 4, 2, 5], [['theme', 'violon', .72, .1, .3], ['contre', 'cor', .5, -.3, .35], ['nappe', 'cordes', .42, 0, .4], ['arpege', 'harpe', .4, .4, .3], ['basse', 'violoncelle', .6, -.1, .15], ['batterie', 'orchestre', .6, 0, .25]], { basse: 'pulse', groove: 'marche', arp: 'montee' }),
  epique: st('Épique', 92, 'mineure', [0, 5, 2, 6], [3, 0, 5, 4], [['theme', 'cuivres', .7, 0, .35], ['contre', 'choeur', .5, .2, .5], ['nappe', 'cordes', .5, 0, .4], ['arpege', 'violoncelle', .5, -.35, .25], ['basse', 'contrebasse', .7, 0, .15], ['batterie', 'orchestre', .85, 0, .35]], { basse: 'longue', groove: 'epique', arp: 'ostinato' }),
  action: st('Action, poursuite', 148, 'mineure', [0, 0, 5, 6], [3, 5, 6, 4], [['theme', 'synthe-lead', .48, .1, .18, .2], ['contre', 'cuivres', .45, -.25, .25], ['nappe', 'cordes', .38, 0, .3], ['arpege', 'synthe-pluck', .42, .35, .15, .15], ['basse', 'synthe-basse', .7, 0, 0], ['batterie', 'batterie', .85, 0, .1]], { basse: 'croches', groove: 'rock2', arp: 'ostinato' }),
  boss: st('Combat de boss', 160, 'mineure harmonique', [0, 5, 0, 4], [3, 1, 5, 4], [['theme', 'cuivres', .62, 0, .28], ['contre', 'choeur', .55, .15, .45], ['nappe', 'cordes', .4, 0, .3], ['arpege', 'guitare-sat', .3, -.3, .1], ['basse', 'basse', .8, 0, .02], ['batterie', 'batterie', .9, 0, .12]], { basse: 'galop', groove: 'double', arp: 'ostinato' }),
  mystere: st('Mystère', 78, 'dorien', [0, 3, 0, 6], [2, 6, 3, 4], [['theme', 'celesta', .6, .15, .45, .25], ['contre', 'clarinette', .42, -.3, .4], ['nappe', 'cordes', .32, 0, .5], ['arpege', 'harpe', .36, .4, .4, .15], ['basse', 'contrebasse', .55, 0, .25], ['batterie', 'petites-perc', .28, .2, .4]], { basse: 'rare', groove: 'leger', arp: 'large' }),
  horreur: st('Horreur', 60, 'phrygien', [0, 1, 0, 1], [4, 1, 3, 0], [['theme', 'boite', .5, .2, .55, .3], ['contre', 'choeur-ooh', .4, -.3, .6], ['nappe', 'cordes', .4, 0, .6], ['basse', 'violoncelle', .6, 0, .4], ['batterie', 'orchestre', .4, 0, .6]], { basse: 'longue', groove: 'rare', rare: .45 }),
  calme: st('Calme, exploration', 76, 'majeure', [0, 3, 5, 4], [5, 3, 0, 4], [['theme', 'piano', .7, 0, .35], ['contre', 'flute', .4, .3, .4], ['nappe', 'cordes', .3, 0, .45], ['arpege', 'guitare', .4, -.35, .25], ['basse', 'contrebasse', .5, 0, .15]], { basse: 'longue', arp: 'large' }),
  village: st('Village médiéval', 104, 'mixolydien', [0, 6, 0, 4], [3, 0, 6, 4], [['theme', 'flute-bec', .55, .15, .25], ['contre', 'violon', .42, -.3, .25], ['arpege', 'luth', .5, -.2, .2], ['basse', 'violoncelle', .5, .1, .15], ['batterie', 'bodhran', .6, 0, .15]], { basse: 'danse', groove: 'danse', arp: 'danse', steps: 12 }),
  tristesse: st('Émotion, tristesse', 66, 'mineure', [0, 5, 2, 6], [3, 6, 0, 4], [['theme', 'piano', .72, 0, .4], ['contre', 'violoncelle', .5, -.25, .4], ['nappe', 'cordes', .36, 0, .5], ['arpege', 'piano', .36, .15, .35], ['basse', 'contrebasse', .45, 0, .2]], { basse: 'longue', arp: 'large', rare: .15 }),
  victoire: st('Victoire', 126, 'majeure', [0, 3, 4, 0], [5, 3, 1, 4], [['theme', 'trompette', .62, .1, .3], ['contre', 'cor', .5, -.3, .3], ['nappe', 'cuivres', .4, 0, .3], ['arpege', 'glockenspiel', .28, .4, .35], ['basse', 'tuba', .6, 0, .15], ['batterie', 'orchestre', .75, 0, .25]], { basse: 'pulse', groove: 'marche', arp: 'montee' }),
  menu: st('Menu du jeu', 90, 'lydien', [0, 1, 5, 4], [3, 4, 0, 5], [['theme', 'epiano', .6, 0, .35, .25], ['contre', 'choeur-ooh', .32, .2, .5], ['nappe', 'synthe-nappe', .38, 0, .4], ['arpege', 'synthe-pluck', .3, .4, .25, .3], ['basse', 'synthe-basse', .5, 0, 0], ['batterie', 'batterie-elec', .5, 0, .1]], { basse: 'longue', groove: 'doux', arp: 'montee' }),
  electro: st('Électro', 126, 'mineure', [0, 5, 2, 6], [5, 6, 0, 0], [['theme', 'synthe-lead', .5, 0, .2, .3], ['nappe', 'synthe-nappe', .42, 0, .3], ['arpege', 'synthe-pluck', .45, .25, .2, .3], ['basse', 'synthe-basse', .75, 0, 0], ['batterie', 'batterie-elec', .9, 0, .05]], { basse: 'contretemps', groove: 'house', arp: 'ostinato', pompe: .55 }),
  synthwave: st('Synthwave', 104, 'mineure', [0, 5, 6, 4], [3, 5, 6, 0], [['theme', 'synthe-lead', .5, .1, .28, .3], ['nappe', 'synthe-nappe', .5, 0, .35], ['arpege', 'synthe-pluck', .36, .3, .2, .3], ['basse', 'synthe-basse', .72, 0, 0], ['batterie', 'batterie-elec', .8, 0, .25]], { basse: 'croches', groove: 'rock', arp: 'montee' }),
  lofi: st('Lo-fi', 78, 'dorien', [1, 4, 0, 5], [3, 2, 1, 4], [['theme', 'epiano', .55, .1, .25, .2], ['nappe', 'epiano', .5, -.1, .2], ['arpege', 'guitare', .3, .35, .2], ['basse', 'basse', .7, 0, 0], ['batterie', 'batterie', .55, 0, .08]], { basse: 'souple', groove: 'lofi', arp: 'large', swing: .32, sept: 1, rare: .2 }),
  rock: st('Rock', 132, 'pentatonique mineure', [0, 6, 3, 0], [5, 6, 0, 4], [['theme', 'guitare-elec', .55, .2, .2, .15], ['nappe', 'guitare-sat', .36, -.3, .1], ['basse', 'basse', .78, 0, 0], ['batterie', 'batterie', .9, 0, .1]], { basse: 'croches', groove: 'rock' }),
  jazz: st('Jazz', 118, 'dorien', [1, 4, 0, 5], [3, 6, 1, 4], [['theme', 'saxophone', .58, .1, .22], ['nappe', 'piano', .45, -.25, .2], ['basse', 'contrebasse', .75, .05, .08], ['batterie', 'batterie', .5, 0, .12]], { basse: 'marche', groove: 'swing', swing: .5, sept: 1, comp: 1 }),
  oriental: st('Désert, oriental', 96, 'hijaz (oriental)', [0, 1, 0, 6], [3, 1, 6, 0], [['theme', 'ney', .55, .1, .3, .15], ['contre', 'oud', .5, -.3, .2], ['nappe', 'cordes', .3, 0, .4], ['arpege', 'saz', .36, .35, .2], ['basse', 'violoncelle', .55, 0, .15], ['batterie', 'darbouka', .75, 0, .12]], { basse: 'danse', groove: 'maqsum', arp: 'ostinato' }),
  afrique: st('Savane, percussions', 116, 'pentatonique', [0, 3, 4, 0], [5, 3, 0, 4], [['theme', 'kora', .62, .15, .2], ['contre', 'flute', .4, -.3, .25], ['arpege', 'balafon', .5, .35, .15], ['basse', 'basse', .6, 0, 0], ['batterie', 'djembe', .85, 0, .1], ['percu', 'dunun', .6, -.2, .1]], { basse: 'souple', groove: 'djembe', arp: 'ostinato' }),
  japon: st('Japon ancien', 72, 'japonaise (in)', [0, 3, 0, 4], [5, 3, 1, 0], [['theme', 'shakuhachi', .58, .1, .45], ['contre', 'koto', .5, -.3, .3], ['nappe', 'cordes', .26, 0, .5], ['arpege', 'koto', .34, .35, .3], ['basse', 'contrebasse', .45, 0, .25], ['batterie', 'taiko', .7, 0, .4]], { basse: 'rare', groove: 'taiko', arp: 'large', rare: .2 }),
  espace: st('Espace', 70, 'lydien', [0, 1, 0, 2], [5, 1, 3, 4], [['theme', 'synthe-lead', .34, 0, .55, .4], ['contre', 'choeur-ooh', .4, .25, .6], ['nappe', 'synthe-nappe', .55, 0, .55], ['arpege', 'celesta', .32, .4, .5, .4], ['basse', 'synthe-basse', .45, 0, .1]], { basse: 'longue', arp: 'large', rare: .35 }),
  retro: st('Rétro 8 bits', 150, 'majeure', [0, 3, 4, 0], [5, 1, 3, 4], [['theme', 'chiptune', .5, 0, 0], ['contre', 'chiptune', .3, .3, 0], ['arpege', 'chiptune', .28, -.3, 0], ['basse', 'chiptune', .5, 0, 0], ['batterie', 'batterie-elec', .6, 0, 0]], { basse: 'croches', groove: 'rock2', arp: 'ostinato', octBasse: 1 })
};
const ROLES = { theme: 'Thème', contre: 'Contre-chant', nappe: 'Accords', arpege: 'Arpèges', basse: 'Basse', batterie: 'Batterie', percu: 'Percussions' };
// Rythmes, sur 16 pas : lettre = force (1 à 9), ligne = élément du kit
const G = (...l) => l.map(s => { const [k, p] = s.split(':'); return [+k, p]; });
const GROOVES = {
  rock: G('0:9.....3.8.......', '1:....9..2....9..1', '2:7.4.7.4.7.4.7.4.'), rock2: G('0:9..5..8.9..5..6.', '1:....9..2....9.2.', '2:8464846484648464'), double: G('0:9.779.779.779.77', '1:....9.......9...', '7:7...7...7...7...'),
  house: G('0:9...9...9...9...', '4:....7.......7...', '2:3.5.3.5.3.5.3.5.', '3:..7...7...7...7.'), doux: G('0:8.......6..3....', '7:....5.......5...', '2:3.2.3.2.3.2.3.2.'), lofi: G('0:8..3...4.7......', '1:....7..1....7.1.', '2:5.3.5.3.5.3.5.3.'),
  swing: G('7:7...8..57...8..5', '0:4.......3.......', '1:.......2......3.', '2:....6.......6...'), marche: G('0:8.......7.......', '1:4..34.334..35345', '3:........4.......'), epique: G('0:9.....6.8...6...', '1:..5...5...5.5.55', '3:9...............'),
  leger: G('0:3...2...3...2...', '2:........2.......', '4:......2.........'), rare: G('0:7...............', '4:........3.......'), danse: G('0:8.....7.....', '1:..3.43..3.43'), maqsum: G('0:9.......8.......', '1:..7...7.....7...', '2:.3..3..3..3..3.3'),
  djembe: G('0:9.....7.8.......', '1:..67..6...67..6.', '2:....8.......8..6'), taiko: G('0:9.......6..5....', '1:....4...4...4.44', '2:8...............')
};
const DUNUN = G('0:9.......9..6....', '1:..7...7...7...7.', '3:7.77.7.77.77.7.7');

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** Un accord : ses hauteurs près d'une hauteur voulue, chaque voix bouge le moins possible depuis l'accord précédent. */
function conduit(cls, avant, centre, n) {
  const c = cls.slice(0, n), pres = (k, x) => { const b = Math.round((x - k) / 12) * 12 + k; return b; };
  if (!avant) { let x = centre; return c.map(k => { let v = pres(k, x); if (v < x - 1) v += 12; x = v + 3; return v; }).sort((a, b) => a - b); }
  let best = null, cout = 1e9; const perm = (r, l) => { if (!r.length) { const v = l.map((k, i) => pres(k, avant[i % avant.length])), s = new Set(v); let q = v.reduce((a, x, i) => a + Math.abs(x - avant[i % avant.length]), 0) + (v.length - s.size) * 9 + Math.abs(v.reduce((a, b) => a + b, 0) / v.length - centre) * .5; if (q < cout) { cout = q; best = v; } return; } r.forEach((k, i) => perm(r.filter((_, j) => j !== i), [...l, k])); }; perm(c, []);
  return best.sort((a, b) => a - b);
}
/** Forme du morceau selon sa longueur : chaque partie dit ses accords, ses pistes et sa force. */
function forme(n) {
  if (n <= 4) return [['A', n, 1]]; if (n <= 8) return [['A', 4, .8], ['A', n - 4, 1]];
  const f = n >= 32 ? [['intro', 4, .45], ['A', 4, .75], ['A', 4, .85], ['B', 4, 1], ['pause', 4, .5], ['A', 4, .9], ['B', 4, 1], ['A', 4, 1]] : n >= 16 ? [['A', 4, .7], ['A', 4, .85], ['B', 4, 1], ['A', 4, 1]] : [['A', 4, .75], ['B', 4, 1], ['A', 4, .95]];
  let r = n - f.reduce((a, x) => a + x[1], 0); for (let i = 0; r > 0; i++) { const l = Math.min(4, r); f.splice(f.length - 1, 0, [i & 1 ? 'A' : 'B', l, i & 1 ? .85 : 1]); r -= l; } return f;
}
/** Compose un morceau complet. o : { style, mesures, tonalite (0 à 11), gamme, tempo, intensite (0 à 1), graine }. */
export function compose(o = {}) {
  const S = STYLES[o.style] || STYLES.aventure, r = hasard((o.graine | 0) || (Math.random() * 1e9 | 0)), gamme = SCALES[o.gamme] ? o.gamme : S.gamme, mel = SCALES[gamme], har = SCALES[PARENT[gamme]] || (mel.length === 7 ? mel : SCALES.mineure), key = Number.isFinite(+o.tonalite) && o.tonalite !== '' && o.tonalite != null ? ((+o.tonalite % 12) + 12) % 12 : r() * 12 | 0;
  const steps = S.steps || 16, bars = clamp(Math.round(+o.mesures || 16), 1, 96), force = clamp(o.intensite == null ? .7 : +o.intensite, 0, 1), tempo = clamp(Math.round(+o.tempo || S.tempo * (.94 + .12 * r())), 40, 240);
  const song = { format: 'maxysong', version: 2, name: S.nom, tempo, bars, steps, key, scale: gamme, style: o.style, swing: S.swing || 0, pompe: S.pompe || 0, lieu: 'salle', tracks: S.pistes.map(([role, inst, volume, pan, rev, echo]) => ({ name: ROLES[role], role, inst, volume, pan, rev, echo: echo || 0, mute: false, notes: [] })) };
  const T = Object.fromEntries(song.tracks.map(t => [t.role, t])), met = (role, p, s, l, v, d = 0) => { const t = T[role]; if (t && s < bars * steps && p >= 0) t.notes.push({ p: Math.round(p), s, l: Math.max(1, Math.min(l, bars * steps - s)), v: +clamp(v, .05, 1).toFixed(2), d: +(d + (r() - .5) * .05).toFixed(3) }); };
  const classes = d => [0, 2, 4, 6].map(k => (key + har[(d + k) % har.length] + 1200) % 12), haut = (idx, base = 60) => base + key + mel[((idx % mel.length) + mel.length) % mel.length] + 12 * Math.floor(idx / mel.length);
  const proche = (idx, cls) => { for (let k = 0; k < 7; k++) for (const s of [k, -k]) if (cls.slice(0, 3).includes(((haut(idx + s) % 12) + 12) % 12)) return idx + s; return idx; };
  // Un motif de deux mesures : rythme et contour. Il revient, transposé sur chaque accord : c'est ce qui fait un thème et non des notes au hasard
  const cellules = steps === 12 ? [[4, 2, 4, 2], [6, 2, 2, 2], [2, 2, 2, 6], [6, 6], [4, 2, 6]] : [[4, 4, 8], [6, 2, 4, 4], [4, 2, 2, 8], [3, 3, 2, 8], [8, 4, 4], [6, 6, 4], [2, 2, 4, 8], [4, 4, 2, 2, 4]], lentes = steps === 12 ? [[6, 6], [12]] : [[8, 8], [12, 4], [16], [8, 6, 2]];
  const motif = () => [0, 1].map(k => { const c = (S.tempo < 80 && r() < .5) || r() < .15 ? lentes : cellules; let x = 0; return c[r() * c.length | 0].map((l, i) => { x += i ? [-2, -1, -1, 1, 1, 2, 3, -3][r() * 8 | 0] : (k ? 1 : 0); return [l, x]; }); });
  const M = { A: motif(), B: motif() }, arpF = { montee: [0, 1, 2, 3, 4, 3, 2, 1], large: [0, 2, 4, 5, 4, 2, 3, 1], ostinato: [0, 0, 2, 0, 1, 0, 2, 1], danse: [0, 2, 1, 2, 3, 2] }[S.arp || 'montee'];
  let mes = 0, prec = null, precC = null; const F = forme(bars);
  F.forEach(([part, n, niv], ip) => {
    const prog = part === 'B' ? S.B : S.A, f = niv * (.55 + .45 * force), M2 = M[part === 'B' ? 'B' : 'A'], calme = part === 'intro' || part === 'pause', dernier = ip === F.length - 1;
    for (let b = 0; b < n; b++, mes++) {
      const d = prog[b % prog.length], cls = classes(d), s0 = mes * steps, fin = b === n - 1, v0 = .5 + .35 * f, racine = 36 + ((key + har[d % har.length]) % 12);
      // accords
      prec = conduit(cls, prec, 62, S.sept ? 4 : 3);
      if (T.nappe && !(calme && T.nappe.inst === 'guitare-sat')) { if (S.comp) for (const s of r() < .5 ? [0, 6] : [2, 8, 14]) prec.forEach(p => met('nappe', p, s0 + s, 2, v0 * .7)); else prec.forEach((p, i) => met('nappe', T.nappe.inst === 'guitare-sat' ? (i < 2 ? racine + 12 + i * 7 : -1) : p, s0, steps, v0 * .8)); }
      // arpèges
      if (T.arpege && (f > .5 || calme || !T.batterie)) { const base = S.arp === 'ostinato' ? 48 : 60, tons = conduit(cls, null, base + 4, 3), tous = [...tons, ...tons.map(x => x + 12)], pas = S.arp === 'large' ? 4 : 2; for (let s = 0, i = 0; s < steps; s += pas, i++) if (S.arp !== 'ostinato' || r() < .96) met('arpege', tous[arpF[i % arpF.length] % tous.length], s0 + s, pas, v0 * (s % (steps / 4) === 0 ? .85 : .6)); }
      // basse
      const B = (p, s, l, v = 1) => met('basse', racine + p + (S.octBasse ? 12 : 0), s0 + s, l, v0 * 1.15 * v), quinte = 7, bs = calme ? 'longue' : S.basse;
      if (bs === 'longue') B(0, 0, steps); else if (bs === 'rare') { B(0, 0, steps / 2 | 0); if (r() < .5) B(quinte, steps * .75 | 0, steps / 4 | 0, .7); } else if (bs === 'pulse') { for (let s = 0; s < steps; s += 4) B(s === 8 ? quinte : 0, s, 3, s ? .8 : 1); } else if (bs === 'croches') { for (let s = 0; s < steps; s += 2) B(s === steps - 2 && r() < .6 ? 12 : 0, s, 2, s % 4 ? .75 : 1); }
      else if (bs === 'galop') { for (let s = 0; s < steps; s += 4) { B(0, s, 2); B(0, s + 2, 1, .75); B(s === 12 ? quinte : 0, s + 3, 1, .8); } } else if (bs === 'contretemps') { for (let s = 2; s < steps; s += 4) { B(0, s, 2); if (r() < .3) B(12, s + 1, 1, .7); } } else if (bs === 'danse') { B(0, 0, steps / 4 | 0); B(quinte, steps / 2 | 0, steps / 4 | 0, .85); if (r() < .5) B(12, steps * .75 | 0, 2, .7); }
      else if (bs === 'souple') { B(0, 0, 5); B(0, 6, 2, .7); B(quinte, 10, 3, .8); if (r() < .5) B(12, 14, 2, .65); } else if (bs === 'marche') { const suiv = 36 + ((key + har[(b + 1 < n ? prog[(b + 1) % prog.length] : S.A[0]) % har.length]) % 12), t = [0, cls[1], cls[2]].map((k, i) => (i ? racine + ((k - racine) % 12 + 12) % 12 : racine)); [t[0], t[1], t[2], suiv + (r() < .5 ? 1 : -1)].forEach((p, i) => met('basse', p, s0 + i * 4, 4, v0 * (i ? .9 : 1.05))); }
      // thème : le motif se pose sur l'accord ; la phrase finit sur une note tenue
      if (T.theme && part !== 'intro') {
        const m = M2[b % 2], base = proche(part === 'B' ? 5 : 3, cls); let s = 0; const repos = b % 4 === 3;
        (repos ? (steps === 12 ? [[4, 1], [8, 0]] : r() < .5 ? [[4, 1], [12, 0]] : [[4, 2], [4, 1], [8, 0]]) : m).forEach(([l, x], i, L) => { let k = base + x + (part === 'A' && ip > 1 && r() < .12 ? 1 : 0); if (s % (steps / 2) === 0 || l >= 6 || i === L.length - 1) k = proche(k, repos && i === L.length - 1 && dernier && fin ? classes(0) : cls); k = clamp(k, -2, mel.length * 2); if (!(r() < (S.rare || .04) && i) && !(calme && i % 2)) { met('theme', haut(k, 60), s0 + s, l > 4 ? l - 1 : l, v0 * (s % (steps / 2) === 0 ? 1.08 : .92)); if (r() < .1 * force && l >= 4 && i) { const t = T.theme.notes; t[t.length - 1].l = Math.max(1, l - 2); met('theme', haut(k + 1), s0 + s + l - 2, 1, v0 * .7); met('theme', haut(k), s0 + s + l - 1, 1, v0 * .7); } } s += l; });
      }
      // contre-chant : notes tenues, en tierces ou en mouvement contraire
      if (T.contre && (part === 'B' || (f > .55 && !calme) || part === 'intro')) { precC = conduit(cls, precC, 57, 3); const l = steps / 2 | 0; met('contre', precC[(b + ip) % 3] + (part === 'B' ? 12 : 0), s0, r() < .6 ? steps : l, v0 * .8); if (T.contre.notes.at(-1).l === l) met('contre', precC[(b + ip + 1) % 3] + (part === 'B' ? 12 : 0), s0 + l, l, v0 * .75); }
      // batterie : rythme, petites variations, relance en fin de partie, cymbale au début
      const g = GROOVES[S.groove]; if (T.batterie && g) {
        const br = fin && !calme && steps === 16 && !['leger', 'rare', 'swing', 'lofi', 'doux'].includes(S.groove), kit = T.batterie.inst;
        if (!(calme && ['batterie', 'batterie-elec'].includes(kit)) || part === 'pause') for (const [k, p] of g) { if (part === 'pause' && k < 2) continue; for (let s = 0; s < steps; s++) { const c = p[s % p.length]; if (c === '.' || (br && s >= 12) || (+c < 4 && r() > .35 + force * .6)) continue; met('batterie', k, s0 + s, 1, +c / 9 * (.62 + .38 * f) * (.9 + .15 * r())); } }
        if (br) { const roule = { batterie: [1, 1, 4, 5], 'batterie-elec': [1, 1, 5, 5], orchestre: [1, 1, 1, 0], taiko: [1, 1, 0, 0], djembe: [2, 1, 2, 2], darbouka: [1, 2, 1, 1] }[kit] || [1, 1, 1, 0]; for (let i = 0; i < 4; i++) { met('batterie', roule[i], s0 + 12 + i, 1, (.6 + .1 * i) * (.6 + .4 * f)); } }
        const crash = { batterie: 6, orchestre: 3, taiko: 2 }[kit]; if (b === 0 && crash != null && !calme && f > .6) met('batterie', crash, s0, 1, .55 + .3 * f);
      }
      if (T.percu) for (const [k, p] of DUNUN) for (let s = 0; s < steps; s++) if (p[s] !== '.') met('percu', k, s0 + s, 1, +p[s] / 9 * (.6 + .35 * f));
    }
  });
  for (const t of song.tracks) t.notes.sort((a, b) => a.s - b.s || a.p - b.p); return song;
}

// ---------------------------------------------------------------- instruments calculés d'avance (piano, batteries)
const memo = new Map(), garde = (k, f) => { if (!memo.has(k)) { if (memo.size > 420) memo.delete(memo.keys().next().value); memo.set(k, f()); } return memo.get(k); };
const stereo = (ctx, g, d, sr = SR) => { const b = ctx.createBuffer(2, g.length, sr); b.copyToChannel(g, 0); b.copyToChannel(d, 1); return b; };
/** Corde de piano : harmoniques un peu trop hautes (raideur), deux cordes presque accordées, marteau feutré. */
export function cordePiano(midi, couche) {
  const f = 440 * Math.pow(2, (midi - 69) / 12), s = clamp(7.5 * Math.pow(220 / f, .45), .9, 7), n = s * SR | 0, g = new Float32Array(n), d = new Float32Array(n), B = .00022 * Math.pow(f / 220, 1.35), r = hasard(midi * 31 + couche), dur = [.62, .8, 1][couche];
  for (let h = 1; h <= 34; h++) {
    const fh = f * h * Math.sqrt(1 + B * h * h); if (fh > Math.min(14500, 5200 + 5200 * couche + f)) break; const a = Math.pow(h, -1.05 - .55 * (2 - couche)) * (.25 + Math.abs(Math.sin(Math.PI * h / 7.6))) * Math.exp(-fh / (4200 + 3600 * couche)), t60 = s * 1.15 / (1 + .16 * (h - 1) + fh / 5200);
    for (const [det, gl, gr] of [[-.00022, 1, .55], [.00026, .55, 1]]) { const w = Math.PI * 2 * fh * (1 + det * (.7 + .6 * r())) / SR, k = 2 * Math.cos(w), dl = Math.exp(-6.9 / (t60 * SR)), dv = Math.exp(-6.9 / (t60 * .24 * SR)); let ph = r() * .6, y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w), e1 = .62 * a, e2 = .38 * a; for (let i = 0; i < n; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; const e = e1 + e2; if (e < 1e-6) break; g[i] += y * e * gl; d[i] += y * e * gr; e1 *= dv; e2 *= dl; } }
  }
  const m = filtre(enveloppe(bruit(.05, r), t => Math.exp(-t * 130)), 'bande', 380 + 900 * dur, .7), at = SR * .0022 | 0; for (let i = 0; i < n; i++) { const e = i < at ? i / at : 1; g[i] = g[i] * e + (m[i] || 0) * .22 * dur; d[i] = d[i] * e + (m[i] || 0) * .2 * dur; } const q = SR * .05 | 0; for (let i = 0; i < q; i++) { g[n - 1 - i] *= i / q; d[n - 1 - i] *= i / q; }
  let mx = 1e-9; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(g[i]), Math.abs(d[i])); const kk = (.5 + .25 * couche) / mx; for (let i = 0; i < n; i++) { g[i] *= kk; d[i] *= kk; } return [g, d];
}
const cloche = (r, s, n, f0, f1, dec, v = 1) => modes(enveloppe(bruit(.004, r), t => Math.exp(-t * 900)), Array.from({ length: n }, (_, i) => { const f = f0 * Math.pow(f1 / f0, (i + r()) / n); return [f, dec * (.35 + .9 * r()) * Math.pow(3000 / (f + 1500), .3), (.4 + r()) * v]; }), s);
const NN = (d, v) => { let m = 1e-9; for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] *= v / m; return d; };
const somme = (s, ...l) => { const o = new Float32Array(s * SR | 0); for (const [b, v] of l) for (let i = 0; i < b.length && i < o.length; i++) o[i] += b[i] * v; const q = Math.min(o.length, SR * .01 | 0); for (let i = 0; i < q; i++) o[o.length - 1 - i] *= i / q; return NN(o, .95); };
const ex = (a, d) => t => (t < a ? t / a : Math.exp(-6.9 * (t - a) / d)), peau = (r, s, f0, f1, vit, d) => enveloppe(ton(s, t => f1 + (f0 - f1) * Math.exp(-t * vit), r), ex(.0012, d));
const KITS = {
  rock: [r => somme(.5, [peau(r, .5, 155, 52, 38, .38), 1.1], [NN(filtre(enveloppe(bruit(.03, r), ex(.0003, .018)), 'bande', 3600, .8), 1), .32], [peau(r, .2, 320, 90, 90, .06), .4]),
    r => somme(.42, [peau(r, .3, 250, 188, 60, .16), .75], [peau(r, .3, 420, 335, 60, .10), .35], [NN(filtre(enveloppe(bruit(.4, r), ex(.0006, .24)), 'bande', 4300, .5), 1), .8], [NN(filtre(enveloppe(bruit(.02, r), ex(.0002, .012)), 'haut', 3000), 1), .5]),
    r => somme(.12, [NN(filtre(cloche(r, .12, 46, 3800, 15500, .05), 'haut', 6500), 1), 1], [NN(filtre(enveloppe(bruit(.08, r), ex(.0004, .045)), 'haut', 8200), 1), .5]), r => somme(.7, [NN(filtre(cloche(r, .7, 60, 3300, 15000, .5), 'haut', 5200), 1), 1], [NN(filtre(enveloppe(bruit(.6, r), ex(.002, .5)), 'haut', 7800), 1), .32]),
    r => somme(.55, [peau(r, .55, 245, 168, 26, .4), 1], [NN(filtre(enveloppe(bruit(.04, r), ex(.0004, .03)), 'bande', 2300, .7), 1), .22]), r => somme(.75, [peau(r, .75, 150, 92, 20, .6), 1], [NN(filtre(enveloppe(bruit(.04, r), ex(.0004, .03)), 'bande', 1700, .7), 1), .22]),
    r => somme(2.6, [NN(filtre(cloche(r, 2.6, 110, 420, 15500, 1.9), 'haut', 900), 1), 1], [NN(filtre(enveloppe(bruit(1.6, r), ex(.002, 1.1)), 'haut', 5200), 1), .5]), r => somme(1.6, [NN(filtre(cloche(r, 1.6, 60, 700, 13000, 1.1), 'haut', 1800), 1), .8], [cloche(r, 1.6, 5, 2800, 6500, 1), 14], [NN(filtre(enveloppe(bruit(.02, r), ex(.0002, .01)), 'haut', 5000), 1), .4]),
    r => { const l = []; for (const a of [0, .011, .023, .031]) { const b = new Float32Array(.3 * SR | 0), c = filtre(enveloppe(bruit(.2, r), ex(.0004, a > .03 ? .15 : .018)), 'bande', 1500, 1.1); c.forEach((x, i) => { if (i + (a * SR | 0) < b.length) b[i + (a * SR | 0)] = x; }); l.push([b, 1]); } return somme(.3, ...l); }],
  808: [r => { const d = peau(r, 1.1, 150, 47, 42, 1); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 2.2); return somme(1.1, [d, 1], [NN(filtre(enveloppe(bruit(.01, r), ex(.0002, .006)), 'bas', 5000), 1), .25]); },
    r => somme(.32, [peau(r, .25, 240, 180, 60, .14), .7], [NN(filtre(enveloppe(bruit(.3, r), ex(.0004, .2)), 'haut', 1800), 1), .75]), r => somme(.08, [NN(filtre(enveloppe(bruit(.08, r), ex(.0002, .045)), 'haut', 8800), 1), 1]), r => somme(.45, [NN(filtre(enveloppe(bruit(.45, r), ex(.0004, .38)), 'haut', 8000), 1), 1]), null,
    r => somme(.6, [peau(r, .6, 190, 95, 18, .45), 1]), r => somme(.5, [NN(filtre(enveloppe(ton(.5, 562, r, 'carre'), ex(.0004, .3)), 'bande', 900, 1.4), 1), .7], [NN(filtre(enveloppe(ton(.5, 845, r, 'carre'), ex(.0004, .3)), 'bande', 1300, 1.4), 1), .7]), r => somme(.08, [peau(r, .08, 1750, 1650, 40, .035), 1], [NN(filtre(enveloppe(bruit(.05, r), ex(.0002, .02)), 'bande', 3200, 1), 1), .5])],
  orchestre: [r => somme(2.4, [peau(r, 2.4, 78, 43, 9, 2), 1], [peau(r, 1, 135, 88, 14, .7), .5], [NN(filtre(enveloppe(bruit(.5, r, 'rose'), ex(.002, .35)), 'bas', 520), 1), .5]), r => somme(.4, [peau(r, .3, 230, 195, 50, .16), .55], [NN(filtre(enveloppe(bruit(.35, r), ex(.0006, .2)), 'bande', 3600, .45), 1), .9]),
    r => somme(1.5, [modes(enveloppe(bruit(.006, r), t => Math.exp(-t * 500)), [[98, 1.4, 1], [147, 1.1, .7], [196, .9, .5], [243, .6, .35], [294, .5, .25]], 1.5), 40], [NN(filtre(enveloppe(bruit(.08, r), ex(.001, .05)), 'bas', 900), 1), .3]), r => somme(3, [NN(filtre(cloche(r, 3, 120, 350, 15000, 2.2), 'haut', 700), 1), 1], [NN(filtre(enveloppe(bruit(2, r), ex(.004, 1.6)), 'haut', 4200), 1), .55]), r => somme(3.4, [NN(cloche(r, 3.4, 50, 85, 2600, 3), 1), 1])]
};
KITS[808][4] = KITS.rock[8];
export const ORCHESTRE = ['Grosse caisse', 'Caisse claire', 'Timbale', 'Cymbales', 'Gong'];
/** Percussion calculée, ou null quand ce kit garde sa recette. Trois prises par son : la même frappe n'est jamais deux fois identique. */
export function percussion(ctx, kit, k, prise = 0) { const l = KITS[kit]; if (!l) return null; const i = ((k % l.length) + l.length) % l.length; return garde(`d${kit}/${i}/${prise % 3}/${ctx.sampleRate}`, () => { const a = l[i](hasard(i * 97 + 13 + prise % 3 * 1009)), large = i === 3 || i > 5, b = large ? l[i](hasard(i * 97 + 14 + prise % 3 * 1009)) : a; return stereo(ctx, a, b); }); }
export const piano = (ctx, midi, vel) => { const c = vel < .45 ? 0 : vel < .75 ? 1 : 2; return garde(`p${midi}/${c}`, () => stereo(ctx, ...cordePiano(midi, c))); };

// ---------------------------------------------------------------- table de mixage
export const LIEUX_MUSIQUE = { studio: ['Studio', .5, 8500], salle: ['Salle de concert', 1.9, 6500], cathedrale: ['Cathédrale', 4.6, 5200], plaque: ['Plaque (moderne)', 1.4, 11000] };
function impulsion(ctx, lieu) {
  const [, rt, doux] = LIEUX_MUSIQUE[lieu] || LIEUX_MUSIQUE.salle, n = Math.ceil(ctx.sampleRate * rt * 1.15), b = ctx.createBuffer(2, n, ctx.sampleRate), r = hasard(71);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; const pre = ctx.sampleRate * .012 | 0; for (let i = pre; i < n; i++) { const t = i / ctx.sampleRate, k = 1 - Math.exp(-2 * Math.PI * doux * Math.exp(-t * 1.6 / rt) / ctx.sampleRate); lp += k * ((r() * 2 - 1) - lp); d[i] = lp * Math.exp(-6.9 * t / rt) * Math.min(1, (i - pre) / (ctx.sampleRate * .02)); } for (let q = 0; q < 9; q++) { const i = pre * .4 + r() * ctx.sampleRate * .055 | 0; d[i] += (r() < .5 ? -1 : 1) * .5 * Math.exp(-i / ctx.sampleRate * 22); } }
  return b;
}
/** Branche toutes les pistes : timbre, place gauche-droite, réverbération commune, écho au tempo, puis compression et limiteur. */
export function table(ctx, dest, song, { maitre = true } = {}) {
  const bus = ctx.createGain(), noeuds = [bus]; let fin = bus;
  if (maitre) { const c = ctx.createDynamicsCompressor(); c.threshold.value = -17; c.ratio.value = 2.2; c.knee.value = 14; c.attack.value = .02; c.release.value = .2; const l = ctx.createDynamicsCompressor(); l.threshold.value = -3; l.ratio.value = 20; l.knee.value = 0; l.attack.value = .002; l.release.value = .09; bus.connect(c); c.connect(l); fin = l; noeuds.push(c, l); } fin.connect(dest);
  const rev = ctx.createConvolver(); rev.buffer = impulsion(ctx, song.lieu); const rg = ctx.createGain(); rg.gain.value = 1.1; const rh = ctx.createBiquadFilter(); rh.type = 'highpass'; rh.frequency.value = 180; rh.connect(rev); rev.connect(rg); rg.connect(bus);
  const del = ctx.createDelay(2), fb = ctx.createGain(), dl = ctx.createBiquadFilter(), pg = ctx.createStereoPanner(); del.delayTime.value = Math.min(1.9, 60 / song.tempo * .75); fb.gain.value = .38; dl.type = 'lowpass'; dl.frequency.value = 3200; pg.pan.value = .35; del.connect(dl); dl.connect(fb); fb.connect(del); dl.connect(pg); pg.connect(bus); pg.connect(rh); noeuds.push(rev, rg, rh, del, fb, dl, pg);
  const solo = song.tracks.some(t => t.solo);
  const pistes = song.tracks.map(t => {
    const e = ctx.createGain(), lo = ctx.createBiquadFilter(), hi = ctx.createBiquadFilter(), v = ctx.createGain(), p = ctx.createStereoPanner(), sr = ctx.createGain(), sd = ctx.createGain(); lo.type = 'lowshelf'; lo.frequency.value = 180; hi.type = 'highshelf'; hi.frequency.value = 4500; e.connect(lo); lo.connect(hi); hi.connect(v); v.connect(p); p.connect(bus); p.connect(sr); sr.connect(rh); p.connect(sd); sd.connect(del); noeuds.push(e, lo, hi, v, p, sr, sd);
    const x = { e, v, regle() { const s = song.tracks.some(q => q.solo), T = ctx.currentTime; v.gain.setTargetAtTime(t.mute || (s && !t.solo) ? 0 : (t.volume ?? .8), T, .01); p.pan.value = t.pan || 0; sr.gain.value = (t.rev || 0) * .9; sd.gain.value = (t.echo || 0) * .8; lo.gain.value = t.grave || 0; hi.gain.value = t.aigu || 0; } }; x.regle(); v.gain.value = t.mute || (solo && !t.solo) ? 0 : (t.volume ?? .8); return x;
  });
  return { pistes, bus, regle: () => pistes.forEach(p => p.regle()), coupe: () => noeuds.forEach(n => { try { n.disconnect(); } catch { /* déjà coupé */ } }) };
}
/** Volume ressenti (LUFS, mesure K simplifiée : oreille peu sensible au grave, plus à l'aigu). */
export function volumeRessenti(canaux, sr = SR) {
  let tot = []; const bl = sr * .4 | 0; const cs = canaux.map(c => filtre(filtre(c, 'haut', 60, .5), 'haut', 38, .5));
  for (let a = 0; a + bl <= cs[0].length; a += bl >> 1) { let e = 0; for (const c of cs) { let s = 0; for (let i = a; i < a + bl; i++) s += c[i] * c[i]; e += s / bl; } tot.push(e); } if (!tot.length) return -70;
  const L = e => -.691 + 10 * Math.log10(e + 1e-12), moy = l => l.reduce((a, b) => a + b, 0) / (l.length || 1); tot = tot.filter(e => L(e) > -70); if (!tot.length) return -70; const seuil = L(moy(tot)) - 10; return L(moy(tot.filter(e => L(e) > seuil)));
}
/** Amène un rendu au volume voulu sans écraser les crêtes : limiteur doux à anticipation. */
export function maitrise(canaux, cible = -15, plafond = .93, sr = SR) {
  const k = Math.pow(10, (clamp(cible, -40, -6) - volumeRessenti(canaux, sr)) / 20), n = canaux[0].length, reg = Math.min(k, 12), av = sr * .004 | 0, g = new Float32Array(n), rel = 1 - Math.exp(-1 / (sr * .08));
  for (let i = 0; i < n; i++) { let m = 0; for (const c of canaux) m = Math.max(m, Math.abs(c[i])); m *= reg; g[i] = m > plafond ? plafond / m : 1; }
  let mn = 1; const f = new Float32Array(n), file = []; for (let i = 0; i < n + av; i++) { if (i < n) { while (file.length && g[file[file.length - 1]] >= g[i]) file.pop(); file.push(i); } while (file.length && file[0] < i - av) file.shift(); const v = file.length ? g[file[0]] : 1; mn = v < mn ? v : mn + (v - mn) * rel; if (i >= av) f[i - av] = mn; }
  return canaux.map(c => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = clamp(c[i] * reg * f[i], -plafond, plafond); return o; });
}

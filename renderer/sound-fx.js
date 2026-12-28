// Bruitages réalistes de MaxyEngine, calculés et non enregistrés : chaque son est fait de couches (choc, corps, débris, traîne),
// de vrais modes de vibration pour le bois, le métal et le verre, puis d'une distance et d'un lieu. Aucun échantillon : les sons créés sont à toi, sans licence à citer.
// Ce fichier ne dépend ni de la page ni du navigateur : il tourne aussi dans l'application (outil MCP) et dans les essais.
export const SR = 44100;
const TAU = Math.PI * 2, borne = (x, a, b) => Math.min(b, Math.max(a, x)), melange = (a, b, k) => a + (b - a) * k;
export function hasard(graine) { let a = (graine | 0) || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- outils
const tampon = s => new Float32Array(Math.max(1, Math.round(s * SR)));
/** Bruit blanc, rose (naturel) ou brun (grave). */
export function bruit(s, r, couleur = 'blanc') {
  const d = tampon(s); let a = 0, b = 0, c = 0, e = 0;
  for (let i = 0; i < d.length; i++) {
    const w = r() * 2 - 1;
    if (couleur === 'rose') { a = 0.99765 * a + w * 0.0990460; b = 0.96300 * b + w * 0.2965164; c = 0.57000 * c + w * 1.0526913; d[i] = (a + b + c + w * 0.1848) * 0.22; }
    else if (couleur === 'brun') { e = (e + 0.02 * w) / 1.02; d[i] = e * 3.5; } else d[i] = w;
  }
  return d;
}
/** Filtre à état variable : la fréquence peut changer à chaque instant (nombre ou fonction du temps en secondes). */
export function filtre(d, type, f, q = 0.7) {
  const o = new Float32Array(d.length), fn = typeof f === 'function'; let s1 = 0, s2 = 0, g = 0, a1 = 0, a2 = 0, a3 = 0; const k = 1 / q;
  const regle = v => { g = Math.tan(Math.PI * borne(v, 12, SR * 0.46) / SR); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }; regle(fn ? f(0) : f);
  for (let i = 0; i < d.length; i++) {
    if (fn && (i & 15) === 0) regle(f(i / SR));
    const v3 = d[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    o[i] = type === 'bas' ? v2 : type === 'haut' ? d[i] - k * v1 - v2 : v1 * k;
  }
  return o;
}
export function enveloppe(d, f) { for (let i = 0; i < d.length; i++) d[i] *= f(i / SR); return d; }
/** Attaque puis chute naturelle ; chute : temps pour perdre 60 dB. */
const chute = (att, dec, tenue = 0) => t => (t < att ? t / att : t < att + tenue ? 1 : Math.exp(-6.9 * (t - att - tenue) / dec));
export function ton(s, f, r, forme = 'sin', phase = 0) {
  const d = tampon(s), fn = typeof f === 'function'; let p = phase;
  for (let i = 0; i < d.length; i++) { const v = fn ? f(i / SR) : f; p += v / SR; const x = p - Math.floor(p); d[i] = forme === 'sin' ? Math.sin(TAU * x) : forme === 'tri' ? 1 - 4 * Math.abs(x - 0.5) : forme === 'carre' ? (x < 0.5 ? 1 : -1) - poly(x, v / SR) + poly((x + 0.5) % 1, v / SR) : 1 - 2 * x + poly(x, v / SR) - 0; }
  return d;
}
const poly = (t, dt) => (t < dt ? (t /= dt, t + t - t * t - 1) * -1 : t > 1 - dt ? (t = (t - 1) / dt, t * t + t + t + 1) * -1 : 0);      // coins adoucis : pas de repliement
/** Modes de vibration d'un objet frappé : [fréquence, durée, force]. C'est la forme et la matière qui se font entendre. */
export function modes(exc, liste, s) {
  const o = tampon(s);
  for (const [f, dec, a] of liste) {
    if (f > SR * 0.45 || f < 15) continue; const r = Math.exp(-6.9 / (dec * SR)), w = TAU * f / SR, b1 = 2 * r * Math.cos(w), b2 = -r * r, g = a * Math.sin(w); let y1 = 0, y2 = 0;
    for (let i = 0; i < o.length; i++) { const y = (i < exc.length ? exc[i] * g : 0) + b1 * y1 + b2 * y2; y2 = y1; y1 = y; o[i] += y; }
  }
  return o;
}
const coup = (r, ms, dur) => { const d = bruit(ms / 1000 * 3, r); return filtre(enveloppe(d, t => Math.exp(-t * 3000 / ms)), 'bas', 700 + 15000 * dur, 0.6); };
const sature = (d, k) => { const n = Math.tanh(k); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k) / n; return d; };
const niveau = (d, v) => { let m = 1e-9; for (const x of d) m = Math.max(m, Math.abs(x)); const k = v / m; for (let i = 0; i < d.length; i++) d[i] *= k; return d; };

/** Une prise de son : deux canaux où l'on pose des couches. */
class Prise {
  constructor(s) { this.g = tampon(s); this.d = tampon(s); }
  pose(b, { a = 0, v = 1, pan = 0, large = 0 } = {}) {
    const n = Math.round(a * SR), l = Math.cos((pan + 1) * Math.PI / 4) * v, r = Math.sin((pan + 1) * Math.PI / 4) * v, w = Math.round(large * 0.012 * SR);
    for (let i = Math.max(0, -n); i < b.length; i++) { const j = i + n; if (j < this.g.length) this.g[j] += b[i] * l; if (j + w < this.d.length) this.d[j + w] += b[i] * r; }
    return this;
  }
}
// Lieux : taille des échos (s), durée de la réverbération (s), part de réverbération, douceur des aigus
export const LIEUX = { sec: null, piece: [0.35, 0.45, 0.22, 7000], salle: [0.8, 1.3, 0.28, 6000], grotte: [1.5, 3.2, 0.42, 3600], cathedrale: [2, 5, 0.4, 4800], dehors: [2.6, 1.1, 0.13, 3000], ville: [2.2, 1.6, 0.22, 4200] };
export const LIEUX_NOMS = { sec: 'Aucun (son sec)', piece: 'Petite pièce', salle: 'Grande salle', grotte: 'Grotte', cathedrale: 'Cathédrale', dehors: 'Plein air', ville: 'Rue, bâtiments' };
/** Réverbération : seize échos qui se mélangent, l'aigu s'éteint avant le grave. */
export function reverbere(g, d, lieu, dosage = 1) {
  const L = LIEUX[lieu]; if (!L || dosage <= 0) return [g, d]; const [taille, rt, part, doux] = L, N = 16, n = g.length;
  const base = [1033, 1187, 1303, 1427, 1553, 1657, 1789, 1907, 2039, 2153, 2293, 2411, 2539, 2663, 2789, 2903], len = base.map(b => Math.max(32, Math.round(b * (0.35 + taille * 0.65)))), lig = len.map(l => new Float32Array(l)), pos = new Int32Array(N), lp = new Float32Array(N), gn = len.map(l => Math.pow(10, -3 * l / SR / rt)), c = 1 - Math.exp(-TAU * doux / SR), pre = Math.round((0.004 + 0.012 * taille) * SR), og = new Float32Array(n), od = new Float32Array(n), v = new Float32Array(N);
  let hg = 0, hd = 0;
  for (let i = 0; i < n; i++) {
    const xg = i >= pre ? g[i - pre] : 0, xd = i >= pre ? d[i - pre] : 0; let som = 0, sg = 0, sd = 0;
    for (let k = 0; k < N; k++) { const y = lig[k][pos[k]]; lp[k] += c * (y - lp[k]); v[k] = lp[k] * gn[k]; som += v[k]; if (k & 1) sd += (k & 2 ? -1 : 1) * y; else sg += (k & 2 ? -1 : 1) * y; }
    som *= 2 / N; for (let k = 0; k < N; k++) { lig[k][pos[k]] = v[k] - som + (k & 1 ? xd : xg) * (k & 2 ? -0.36 : 0.36); if (++pos[k] >= len[k]) pos[k] = 0; }
    hg += 0.012 * (sg - hg); hd += 0.012 * (sd - hd); og[i] = g[i] * (1 - part * 0.35 * dosage) + (sg - hg) * part * dosage; od[i] = d[i] * (1 - part * 0.35 * dosage) + (sd - hd) * part * dosage;
  }
  return [og, od];
}
/** Boucle sans couture : la fin se fond dans le début, à puissance égale. */
export function boucle(p, s) {
  const n = Math.round(s * SR), x = p.g.length - n;
  return [p.g, p.d].map(b => { const o = b.slice(0, n); for (let i = 0; i < x && i < n; i++) { const k = i / x; o[i] = b[i] * Math.sqrt(k) + b[n + i] * Math.sqrt(1 - k); } return o; });
}

// ---------------------------------------------------------------- matières
const MAT = {
  bois: { m: [[1, .16, 1], [2.57, .10, .7], [4.2, .07, .5], [6.1, .05, .35], [8.7, .035, .25], [11.9, .025, .18]], f: 210, ms: 3.2, dur: .30 },
  metal: { m: [[1, 1.5, .8], [1.52, 1.3, .6], [2.76, 1.1, .8], [3.61, .9, .5], [5.40, .8, .6], [6.93, .6, .45], [8.93, .5, .4], [11.3, .4, .3], [13.8, .3, .25], [17.1, .22, .2]], f: 420, ms: 1.2, dur: .85 },
  pierre: { m: [[1, .07, 1], [1.83, .06, .8], [2.91, .045, .7], [4.4, .03, .6], [6.7, .022, .45]], f: 640, ms: 1.6, dur: .7 },
  verre: { m: [[1, .5, .7], [2.32, .42, .8], [4.25, .32, .7], [6.63, .25, .55], [9.38, .18, .4], [12.2, .12, .3]], f: 1250, ms: .8, dur: 1 },
  creux: { m: [[1, .30, 1], [1.59, .24, .7], [2.14, .2, .5], [2.65, .16, .4], [3.6, .1, .3]], f: 120, ms: 4, dur: .22 }
};
function frappe(c, mat, s = 1, f = 0) {
  const M = MAT[mat], b = (f || M.f) / Math.pow(c.taille, 0.9), r = c.r;
  return niveau(modes(coup(r, M.ms * (1.6 - c.durete), M.dur * (0.4 + c.brillance)), M.m.map(([h, d, a], i) => [b * h * (1 + (r() - .5) * .035), d * Math.pow(c.taille, .5) * s, a * (0.55 + 0.9 * r()) * Math.pow(0.55 + c.brillance * .75, i * .5)]), Math.max(...M.m.map(x => x[1])) * s * 1.5 * Math.pow(c.taille, .5) + .05), 1);
}
// Une foule de petits chocs : débris, gravier, éclats, gouttes
function grains(p, c, { n, a = 0, sur, fait, v = .3, serre = 1.7, large = .8 }) { for (let i = 0; i < n; i++) { const u = Math.pow(c.r(), serre); p.pose(fait(u, i), { a: a + u * sur, v: v * (1 - u * .75) * (.3 + c.r()), pan: (c.r() * 2 - 1) * large }); } }
const grain = (c, f, ms, q = 3) => { const s = ms / 1000; return filtre(enveloppe(bruit(s * 3, c.r), t => Math.exp(-t / s * 3)), 'bande', f, q); };
const lent = (r, vit, a = 0, b = 1) => { const T = Array.from({ length: 64 }, r); return t => { const x = t * vit, i = Math.floor(x), k = x - i, s = k * k * (3 - 2 * k); return a + (b - a) * melange(T[i & 63], T[(i + 1) & 63], s); }; };

function deflagration(p, c, v = 1) {
  const T = c.taille, r = c.r, L = .5 + T * .9;
  p.pose(filtre(enveloppe(bruit(.05, r), t => Math.exp(-t * 220)), 'haut', 900, .7), { v: 1.1 * v * c.durete });
  p.pose(sature(enveloppe(ton(L, t => (95 / Math.sqrt(T)) * Math.exp(-t * 7 / T) + 27, r), chute(.002, L * .9)), 2.4), { v: 1.25 * v });
  p.pose(sature(filtre(enveloppe(bruit(L * 1.6, r, 'rose'), chute(.003, L * 1.3)), 'bas', t => 180 + (3200 + 6500 * c.brillance) * Math.exp(-t * 6.5 / T), .8), 3), { v: 1.15 * v, large: .5 });
  p.pose(filtre(enveloppe(bruit(L * 2.6, r, 'brun'), t => (1 - Math.exp(-t * 14)) * Math.exp(-t * 2.6 / T)), 'bas', 240, .7), { v: 1.5 * v, large: 1 });
}
function tir(p, c, { a = 0, v = 1, grave = 130 } = {}) {
  const r = c.r;
  p.pose(enveloppe(bruit(.012, r), t => Math.exp(-t * 700)), { a, v: 1.3 * v });
  p.pose(sature(filtre(enveloppe(bruit(.22 * c.taille + .06, r), chute(.0006, .16 * c.taille + .03)), 'bas', t => 700 + 9500 * Math.exp(-t * 55), .8), 4), { a, v: 1.0 * v });
  p.pose(sature(enveloppe(ton(.2 * c.taille + .05, t => grave * Math.exp(-t * 22) + 48, r), chute(.0008, .17 * c.taille)), 2), { a, v: 1.1 * v });
  p.pose(filtre(enveloppe(bruit(.9 * c.taille + .2, r, 'rose'), t => (1 - Math.exp(-t * 60)) * Math.exp(-t * 7 / c.taille)), 'bas', 1500, .6), { a: a + .012, v: .55 * v, large: 1 });
}
function pas(p, c, sol, a = 0, v = 1) {
  const r = c.r, T = c.taille, talon = (f, k) => p.pose(enveloppe(ton(.12, t => f * Math.exp(-t * 18) + 40, r), chute(.002, .09)), { a, v: k * v });
  const frotte = (f, q, n, ms, sur, k) => grains(p, c, { n: Math.round(n * T), a, sur, fait: () => grain(c, f * (.6 + r() * .9), ms * (.5 + r()), q), v: k * v, serre: 1.2, large: .35 });
  if (sol === 'herbe') { talon(85, .55); frotte(3600, 1, 26, 7, .15, .34); p.pose(filtre(enveloppe(bruit(.2, r, 'rose'), t => Math.sin(Math.min(1, t / .19) * Math.PI) ** 2), 'bande', 2300, .8), { a, v: .30 * v }); }
  else if (sol === 'gravier') { talon(95, .5); frotte(2600, 5, 46, 5, .17, .75); }
  else if (sol === 'sable') { talon(75, .5); p.pose(filtre(enveloppe(bruit(.24, r), t => Math.sin(Math.min(1, t / .23) * Math.PI) ** 1.4), 'bande', 1700, .7), { a, v: .55 * v }); frotte(3800, 1.5, 18, 4, .2, .22); }
  else if (sol === 'neige') { talon(70, .4); frotte(1500, 6, 60, 6, .24, .62); p.pose(filtre(enveloppe(bruit(.26, r), t => Math.sin(Math.min(1, t / .25) * Math.PI)), 'bande', t => 900 + 900 * t * 4, 1.4), { a, v: .4 * v }); }
  else if (sol === 'eau') { talon(80, .35); eclabousse(p, c, a, .7 * v, .35); }
  else if (sol === 'boue') { talon(70, .55); p.pose(filtre(enveloppe(bruit(.24, r, 'rose'), t => Math.sin(Math.min(1, t / .22) * Math.PI)), 'bande', t => 380 + 1500 * t * 4, 3), { a, v: .9 * v }); bulles(p, c, a + .06, 7, .16, .25 * v); }
  else { const M = { bois: ['creux', 1, 135], metal: ['metal', .35, 190], pierre: ['pierre', 1, 420] }[sol] || ['pierre', 1, 420]; talon(sol === 'bois' ? 105 : 90, .6); p.pose(frappe({ ...c, taille: 1 }, M[0], M[1], M[2] * (.9 + r() * .2)), { a, v: (sol === 'metal' ? .4 : .55) * v }); p.pose(frappe({ ...c, taille: 1, durete: .3 }, M[0], M[1], M[2] * 1.25), { a: a + .055 + r() * .03, v: .25 * v }); p.pose(grain(c, 2600, 12, 1), { a, v: .4 * v }); }
}
function bulles(p, c, a, n, sur, v) { for (let i = 0; i < n; i++) { const f = 380 + 1500 * c.r() ** 2, d = .018 + .05 * c.r(); p.pose(enveloppe(ton(d * 2, t => f * (1 + t / d * .55), c.r), t => Math.min(1, t * 900) * Math.exp(-t * 5 / d)), { a: a + c.r() * sur, v: v * (.3 + c.r()), pan: c.r() * 1.4 - .7 }); } }
function eclabousse(p, c, a, v, s) {
  p.pose(filtre(enveloppe(bruit(s * 2, c.r), t => Math.min(1, t * 90) * Math.exp(-t * 5.5 / s)), 'bande', t => 1100 + 2600 * Math.exp(-t * 6), .6), { a, v: .8 * v, large: .8 });
  p.pose(filtre(enveloppe(bruit(s * 2.4, c.r), t => (1 - Math.exp(-t * 25)) * Math.exp(-t * 4 / s)), 'haut', 3500, .7), { a: a + .02, v: .28 * v, large: 1 }); bulles(p, c, a + .04, Math.round(26 * s / .35), s * 1.6, .32 * v);
}
// Moteur à explosion : une impulsion par cylindre, l'échappement résonne
function moteur(p, c, s, { tr, cyl, res, rug, f2 = 0 }) {
  const r = c.r, d = tampon(s), jeu = Array.from({ length: cyl }, () => .8 + .4 * r()), va = lent(r, 5, .985, 1.015); let ph = 0, k = 0, e = 0;
  for (let i = 0; i < d.length; i++) { ph += tr(i / SR) / 60 * cyl / 2 / SR * va(i / SR); if (ph >= 1) { ph -= 1; k = (k + 1) % cyl; e = 1; } d[i] = Math.exp(-ph * 7) * jeu[k] * (1 + .35 * (r() * 2 - 1)) - .14; }
  const o = tampon(s); for (const [f, q, v] of res) { const b = filtre(d, 'bande', f, q); for (let i = 0; i < o.length; i++) o[i] += b[i] * v; } const bas = filtre(d, 'bas', 180, .8); for (let i = 0; i < o.length; i++) o[i] += bas[i] * 1.2;
  p.pose(sature(niveau(o, 1), 1.6), { v: .9 }); p.pose(filtre(bruit(s, r, 'rose'), 'bande', 900 + f2, .7), { v: rug, large: 1 });
}

// ---------------------------------------------------------------- les sons
// f(prise, réglages) ; d : durée en secondes, b : boucle, t : traîne laissée au lieu
const S = (nom, famille, d, f, o = {}) => ({ nom, famille, d, f, ...o });
export const SONS = {
  explosion: S('Explosion', 'Armes et explosions', 2.6, (p, c) => { deflagration(p, c); grains(p, c, { n: 46 * c.taille | 0, a: .12, sur: 1.6 * c.taille, fait: () => frappe({ ...c, taille: .5 + c.r(), durete: .8 }, c.r() < .6 ? 'pierre' : 'bois', .7), v: .13, serre: 1.4 }); }),
  explosionLoin: S('Explosion lointaine', 'Armes et explosions', 4, (p, c) => { p.pose(filtre(enveloppe(bruit(3.8, c.r, 'brun'), t => (1 - Math.exp(-t * 9)) * Math.exp(-t * 1.7) * (1 + .5 * Math.sin(t * 9 + 2 * Math.sin(t * 3)))), 'bas', t => 90 + 340 * Math.exp(-t * 2), .7), { v: 1.6, large: 1 }); p.pose(enveloppe(ton(1.6, t => 48 * Math.exp(-t) + 24, c.r), chute(.03, 1.5)), { v: .8 }); }, { lieu: 'dehors' }),
  pistolet: S('Coup de pistolet', 'Armes et explosions', 1.2, (p, c) => { tir(p, c); p.pose(frappe({ ...c, taille: .5 }, 'metal', .12), { a: .035, v: .12 }); }, { lieu: 'ville' }),
  fusil: S('Coup de fusil', 'Armes et explosions', 2, (p, c) => tir(p, { ...c, taille: c.taille * 1.8 }, { grave: 105 }), { lieu: 'dehors' }),
  rafale: S('Rafale automatique', 'Armes et explosions', 1.6, (p, c) => { const n = 9; for (let i = 0; i < n; i++) { tir(p, { ...c, taille: c.taille * .8 }, { a: i * .092 + c.r() * .004, v: .75 + .2 * c.r(), grave: 120 }); p.pose(frappe({ ...c, taille: .4 }, 'metal', .1), { a: i * .092 + .04, v: .1, pan: .3 }); } }, { lieu: 'ville' }),
  rechargement: S('Rechargement', 'Armes et explosions', 1.3, (p, c) => { for (const [a, m, v, t] of [[0, 'metal', .5, .35], [.05, 'pierre', .5, .6], [.52, 'metal', .55, .5], [.56, 'creux', .7, .55], [.9, 'metal', .7, .4], [.985, 'metal', .8, .33]]) p.pose(frappe({ ...c, taille: t * c.taille }, m, .16), { a, v }); p.pose(filtre(enveloppe(bruit(.14, c.r), t => Math.sin(t / .14 * Math.PI)), 'bande', 3800, 2), { a: .82, v: .3 }); }),
  epee: S('Épée dégainée', 'Armes et explosions', 1.5, (p, c) => { p.pose(filtre(enveloppe(bruit(.42, c.r), t => Math.sin(Math.min(1, t / .4) * Math.PI) ** .7), 'bande', t => 2600 + 5200 * t / .42, 4), { v: .6 }); const m = modes(filtre(enveloppe(bruit(.4, c.r), t => t / .4), 'haut', 2500), [[2350, 1.3, 1], [3610, 1.1, .8], [5230, .9, .7], [7480, .6, .5], [9900, .4, .3]].map(x => [x[0] / c.taille, x[1], x[2]]), 1.45); p.pose(niveau(m, .7), { v: 1, large: .4 }); }),
  lames: S('Choc de lames', 'Armes et explosions', 1.6, (p, c) => { p.pose(grain(c, 5200, 8, 1), { v: .9 }); for (const [f, v, pan] of [[880, .7, -.3], [1130, .6, .3]]) p.pose(frappe({ ...c, brillance: .9 }, 'metal', .75, f), { v, pan }); }, { lieu: 'piece' }),
  fleche: S('Flèche tirée', 'Armes et explosions', .9, (p, c) => { p.pose(enveloppe(ton(.25, t => 190 - 60 * t, c.r, 'tri'), t => Math.exp(-t * 22) * (1 + .6 * Math.sin(t * 380))), { v: .6 }); p.pose(filtre(enveloppe(bruit(.5, c.r), t => Math.min(1, t * 40) * Math.exp(-t * 8)), 'bande', t => 3800 - 3400 * t, 2.2), { a: .03, v: .7 }); }),
  whoosh: S('Mouvement rapide (whoosh)', 'Armes et explosions', .6, (p, c) => p.pose(filtre(enveloppe(bruit(.5 * c.taille + .05, c.r, 'rose'), t => Math.sin(Math.min(1, t / (.5 * c.taille)) * Math.PI) ** 2.2), 'bande', t => (300 + 2300 * Math.sin(Math.min(1, t / (.5 * c.taille)) * Math.PI)) * (.6 + c.brillance), 1.6), { v: 2.2, large: .5 })),

  coupPoing: S('Coup de poing', 'Chocs', .5, (p, c) => { p.pose(sature(enveloppe(ton(.2, t => 150 * Math.exp(-t * 25) + 45, c.r), chute(.001, .16)), 2), { v: 1 }); p.pose(filtre(enveloppe(bruit(.12, c.r), chute(.001, .07)), 'bande', 900 + 1500 * c.durete, .7), { v: 1.1 }); p.pose(grain(c, 3400, 9, 1), { v: .5 }); }),
  chocBois: S('Choc sur du bois', 'Chocs', .7, (p, c) => { p.pose(frappe(c, 'bois'), { v: .9 }); p.pose(frappe(c, 'creux', .5), { v: .45 }); }, { lieu: 'piece' }),
  chocMetal: S('Choc sur du métal', 'Chocs', 2, (p, c) => { p.pose(frappe(c, 'metal'), { v: .9 }); p.pose(grain(c, 4000, 5, 1), { v: .5 }); }, { lieu: 'salle' }),
  chocPierre: S('Choc sur de la pierre', 'Chocs', .9, (p, c) => { p.pose(frappe(c, 'pierre'), { v: 1 }); p.pose(enveloppe(ton(.15, t => 90 * Math.exp(-t * 12) + 45, c.r), chute(.001, .12)), { v: .5 * c.taille }); grains(p, c, { n: 14, a: .03, sur: .45, fait: () => frappe({ ...c, taille: .25 + .3 * c.r() }, 'pierre', .6), v: .22 }); }),
  verreBrise: S('Verre brisé', 'Chocs', 1.7, (p, c) => { p.pose(grain(c, 6000, 14, .8), { v: 1 }); p.pose(frappe(c, 'verre', .5, 900), { v: .6 }); grains(p, c, { n: 60 * c.taille | 0, a: .015, sur: 1.05, fait: () => frappe({ ...c, taille: .28 + .7 * c.r() }, 'verre', .5), v: .34, serre: 2.1 }); }, { lieu: 'piece' }),
  caisse: S('Caisse qui se casse', 'Chocs', 1.3, (p, c) => { p.pose(frappe(c, 'creux', .8), { v: .9 }); grains(p, c, { n: 24, sur: .5, fait: () => frappe({ ...c, taille: .5 + c.r(), durete: .9 }, 'bois', .8), v: .5, serre: 1.8 }); grains(p, c, { n: 30, sur: .35, fait: () => grain(c, 1800 + 3000 * c.r(), 6, 2), v: .4 }); }),
  plouf: S('Plongeon dans l\'eau', 'Chocs', 1.8, (p, c) => { p.pose(enveloppe(ton(.4, t => 130 * Math.exp(-t * 6) + 45, c.r), chute(.004, .35)), { v: .7 * c.taille }); eclabousse(p, c, 0, 1, .5 * c.taille); }),
  eboulement: S('Éboulement', 'Chocs', 3.4, (p, c) => { p.pose(filtre(enveloppe(bruit(3.2, c.r, 'brun'), t => Math.min(1, t * 3) * Math.exp(-t * 1.3)), 'bas', 200), { v: 1.5, large: 1 }); grains(p, c, { n: 110, sur: 2.6, fait: () => frappe({ ...c, taille: .5 + 2.2 * c.r() ** 2 }, 'pierre', .9), v: .4, serre: 1.4 }); }, { lieu: 'dehors' }),

  ...Object.fromEntries([['herbe', 'Pas dans l\'herbe'], ['gravier', 'Pas sur du gravier'], ['sable', 'Pas sur du sable'], ['neige', 'Pas dans la neige'], ['boue', 'Pas dans la boue'], ['eau', 'Pas dans l\'eau'], ['bois', 'Pas sur du bois'], ['pierre', 'Pas sur de la pierre'], ['metal', 'Pas sur du métal']].map(([k, n]) => ['pas' + k[0].toUpperCase() + k.slice(1), S(n, 'Pas', k === 'eau' ? .8 : .5, (p, c) => pas(p, c, k))])),
  course: S('Course sur la terre (boucle)', 'Pas', 1.2, (p, c, s) => { for (let i = 0; i * .3 < s; i++) pas(p, { ...c, taille: c.taille * (.9 + .2 * c.r()) }, i % 3 ? 'herbe' : 'gravier', i * .3 + .02, .8 + .2 * (i & 1)); }, { b: true }),

  pluie: S('Pluie (boucle)', 'Nature et temps', 6, (p, c, s) => { p.pose(filtre(filtre(bruit(s, c.r, 'rose'), 'haut', 700), 'bas', 9000), { v: .42, large: .1 }); p.pose(filtre(bruit(s, c.r, 'rose'), 'bande', 4200, .5), { v: .34, large: 1, pan: .3 }); const n = s * 90 * c.taille | 0; for (let i = 0; i < n; i++) p.pose(grain(c, 1500 + 6500 * c.r(), 1.5 + 4 * c.r(), 4), { a: c.r() * s, v: .10 + .3 * c.r() ** 4, pan: c.r() * 2 - 1 }); bulles(p, c, 0, s * 22 | 0, s, .05); }, { b: true }),
  tonnerre: S('Coup de tonnerre', 'Nature et temps', 6.5, (p, c) => { const r = c.r; if (c.distance < .6) for (let i = 0; i < 9; i++) p.pose(sature(filtre(enveloppe(bruit(.35, r), t => Math.exp(-t * 16)), 'haut', 500), 3), { a: r() * .3, v: .55 * r(), pan: r() - .5 }); for (let i = 0; i < 15; i++) { const d = .8 + 1.8 * r(), a = r() ** 1.5 * 3.2; p.pose(filtre(enveloppe(bruit(d * 1.6, r, 'brun'), t => Math.min(1, t * 10) * Math.exp(-t * 3.4 / d)), 'bas', t => 110 + (260 + 700 * Math.exp(-a)) * Math.exp(-t * 3), .8), { a, v: 1.5 * Math.exp(-a * .42), pan: r() * 1.2 - .6 }); } }, { lieu: 'dehors' }),
  vent: S('Vent (boucle)', 'Nature et temps', 9, (p, c, s) => { const g = [lent(c.r, .55, .1, 1), lent(c.r, .4, .1, 1), lent(c.r, 1.3, .5, 1)]; [-.7, .7].forEach((pan, i) => p.pose(enveloppe(filtre(bruit(s, c.r, 'rose'), 'bande', t => 190 + 720 * g[i](t) * (.5 + c.brillance), 1.6), t => g[i](t) * g[2](t)), { v: 1.7, pan })); p.pose(enveloppe(filtre(bruit(s, c.r, 'rose'), 'bande', t => 700 + 900 * g[0](t), 14), t => g[0](t) ** 3), { v: 1.1 * c.durete, pan: .2 }); p.pose(filtre(bruit(s, c.r, 'brun'), 'bas', 160), { v: .7, large: 1 }); }, { b: true }),
  mer: S('Vagues de la mer (boucle)', 'Nature et temps', 12, (p, c, s) => { p.pose(filtre(bruit(s, c.r, 'brun'), 'bas', 380), { v: .55, large: 1 }); for (let i = -1; i * 4 < s; i++) { const a = i * 4 + c.r() * .8, d = 5.2, pan = c.r() * 1.2 - .6; p.pose(filtre(enveloppe(bruit(d, c.r, 'rose'), t => (t < 1.7 ? (t / 1.7) ** 2.4 : Math.exp(-(t - 1.7) * 1.15))), 'bas', t => 350 + 5200 * Math.exp(-(((t - 1.8) / .9) ** 2)), .7), { a, v: 1.25 * c.taille, pan }); p.pose(filtre(enveloppe(bruit(d, c.r), t => (t < 1.9 ? 0 : (1 - Math.exp(-(t - 1.9) * 6)) * Math.exp(-(t - 1.9) * 1.1))), 'haut', 3600), { a, v: .16, pan: -pan }); } }, { b: true }),
  riviere: S('Rivière (boucle)', 'Nature et temps', 6, (p, c, s) => { p.pose(filtre(bruit(s, c.r, 'rose'), 'bande', 620, .5), { v: .75, large: 1 }); p.pose(filtre(bruit(s, c.r, 'rose'), 'bande', 2400, .6), { v: .30, pan: .4 }); bulles(p, c, 0, s * 130 * c.taille | 0, s, .26); }, { b: true }),
  feu: S('Feu de camp (boucle)', 'Nature et temps', 7, (p, c, s) => { const g = lent(c.r, 6, .4, 1); p.pose(enveloppe(filtre(bruit(s, c.r, 'brun'), 'bas', 420), g), { v: 1, large: 1 }); p.pose(enveloppe(filtre(bruit(s, c.r, 'rose'), 'bande', 1100, .6), t => g(t + 3) ** 2), { v: .34 }); const n = s * 15 * c.taille | 0; for (let i = 0; i < n; i++) p.pose(c.r() < .3 ? frappe({ ...c, taille: .35 + .3 * c.r() }, 'bois', .4) : grain(c, 1800 + 5200 * c.r(), 1 + 3 * c.r(), 2.5), { a: c.r() * s, v: .12 + .8 * c.r() ** 5, pan: c.r() - .5 }); }, { b: true }),
  oiseaux: S('Oiseaux (boucle)', 'Nature et temps', 10, (p, c, s) => { const r = c.r; p.pose(filtre(bruit(s, r, 'rose'), 'bande', 700, .4), { v: .05, large: 1 }); for (let k = 0; k < 7; k++) { const f0 = 2100 + 3300 * r(), pan = r() * 1.8 - .9, loin = .25 + .75 * r(), n = 2 + r() * 6 | 0, pas = .09 + .12 * r(), g = 700 + 1500 * r(), tr = r() < .4 ? 26 + 20 * r() : 0, sens = r() < .5 ? 1 : -1; for (let q = 0; q < 2 + r() * 2; q++) { const a = r() * (s - 1.6); for (let i = 0; i < n; i++) { const d = pas * (.55 + .4 * r()); p.pose(enveloppe(ton(d, t => f0 + sens * g * (t / d - .5) + 300 * Math.sin(i * 1.7) + (tr ? 260 * Math.sin(TAU * tr * t) : 0), r), t => Math.sin(t / d * Math.PI) ** 1.3), { a: a + i * pas, v: .3 * loin, pan }); } } } }, { b: true, lieu: 'dehors' }),
  grillons: S('Nuit, grillons (boucle)', 'Nature et temps', 8, (p, c, s) => { for (let k = 0; k < 6; k++) { const f = 3900 + 1100 * c.r(), pan = c.r() * 1.8 - .9, per = .42 + .5 * c.r(), n = 3 + (c.r() * 3 | 0), v = .05 + .14 * c.r(); for (let a = c.r() * per; a < s - .2; a += per * (.97 + .06 * c.r())) for (let i = 0; i < n; i++) p.pose(enveloppe(ton(.026, f, c.r), t => Math.sin(t / .026 * Math.PI)), { a: a + i * .036, v, pan }); } p.pose(filtre(bruit(s, c.r, 'rose'), 'bande', 420, .4), { v: .06, large: 1 }); }, { b: true }),

  moteurVoiture: S('Moteur de voiture (boucle)', 'Machines', 4, (p, c, s) => moteur(p, c, s, { tr: () => 1100 + 3800 * c.force, cyl: 4, res: [[210 / c.taille, 3, 1.2], [470, 3, .8], [980, 2.5, .5], [2100, 2, .3 * c.brillance]], rug: .1 }), { b: true }),
  moteurDemarre: S('Moteur qui démarre', 'Machines', 3.6, (p, c, s) => { for (let i = 0; i < 9; i++) p.pose(filtre(enveloppe(bruit(.09, c.r), t => Math.sin(t / .09 * Math.PI)), 'bande', 480 + 60 * (i % 2), 3), { a: i * .1, v: .8 }); const q = new Prise(s - .85); moteur(q, c, s - .85, { tr: t => 700 + 2600 * Math.exp(-((t - .45) ** 2) / .08) + 250, cyl: 4, res: [[210, 3, 1.2], [470, 3, .8], [980, 2, .5]], rug: .1 }); p.pose(enveloppe(q.g, t => Math.min(1, t * 6) * Math.min(1, (s - .85 - t) * 2)), { a: .85, v: 1.2 }); }),
  avionHelice: S('Avion à hélice (boucle)', 'Machines', 4, (p, c, s) => { moteur(p, c, s, { tr: () => 1500 + 1100 * c.force, cyl: 6, res: [[130, 2.5, 1.4], [290, 3, 1], [620, 2, .5]], rug: .22, f2: -300 }); const f = 2 * (1500 + 1100 * c.force) / 60; p.pose(enveloppe(filtre(bruit(s, c.r, 'rose'), 'bande', 420, .8), t => (.5 + .5 * Math.sin(TAU * f * t)) ** 2), { v: .9, large: 1 }); }, { b: true }),
  reacteur: S('Réacteur d\'avion (boucle)', 'Machines', 5, (p, c, s) => { p.pose(filtre(bruit(s, c.r, 'rose'), 'bas', 900 + 3200 * c.force, .6), { v: .9, large: .1 }); p.pose(filtre(bruit(s, c.r, 'brun'), 'bas', 260), { v: 1.1, large: 1 }); const w = lent(c.r, 1, .997, 1.003), f = 1500 + 2400 * c.force; for (const [k, v] of [[1, .07], [1.5, .03], [2.02, .035]]) p.pose(ton(s, t => f * k * w(t), c.r), { v: v * (.4 + c.brillance), pan: k - 1.5 }); }, { b: true }),
  helicoptere: S('Hélicoptère (boucle)', 'Machines', 4, (p, c, s) => { const f = 11 + 3 * c.force; for (let i = -1; i / f < s; i++) p.pose(sature(filtre(enveloppe(bruit(.09, c.r, 'rose'), t => Math.sin(Math.min(1, t / .075) * Math.PI) ** 2), 'bas', 520), 2), { a: i / f, v: 1.1, pan: i & 1 ? .15 : -.15 }); p.pose(filtre(bruit(s, c.r, 'rose'), 'bande', 1500, .6), { v: .2, large: 1 }); p.pose(ton(s, 1240, c.r, 'tri'), { v: .025 }); }, { b: true }),
  porteGrince: S('Porte qui grince', 'Machines', 1.9, (p, c) => { const r = c.r, d = tampon(1.6), v = lent(r, 4, .4, 1); let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / SR; ph += (55 + 120 * v(t) * Math.sin(Math.min(1, t / 1.6) * Math.PI)) / SR; if (ph >= 1) { ph -= 1; d[i] = .6 + .4 * r(); } } const m = modes(d, [[480, .05, 1], [830, .06, .9], [1290, .05, .8], [2050, .04, .6], [3100, .03, .4]].map(x => [x[0] / c.taille, x[1], x[2]]), 1.7); p.pose(niveau(m, .7)); p.pose(frappe(c, 'creux', .6), { a: 1.55, v: .5 }); }, { lieu: 'piece' }),
  porteClaque: S('Porte qui claque', 'Machines', 1, (p, c) => { p.pose(frappe({ ...c, taille: 1.5 * c.taille }, 'creux', 1), { v: 1 }); p.pose(sature(enveloppe(ton(.25, t => 95 * Math.exp(-t * 14) + 42, c.r), chute(.001, .2)), 2), { v: .9 }); p.pose(frappe({ ...c, taille: .5 }, 'metal', .15), { a: .03, v: .25 }); }, { lieu: 'salle' }),
  interrupteur: S('Interrupteur', 'Machines', .25, (p, c) => { p.pose(frappe({ ...c, taille: .45 }, 'pierre', .5), { v: .7 }); p.pose(frappe({ ...c, taille: .33 }, 'bois', .5), { a: .028, v: .8 }); }),
  alarme: S('Alarme (boucle)', 'Machines', 2, (p, c, s) => { const f = t => (t % 1 < .5 ? 760 : 960); p.pose(filtre(ton(s, f, c.r, 'carre'), 'bas', 1800 + 4000 * c.brillance), { v: .5 }); }, { b: true, lieu: 'ville', x: .02 }),

  uiClic: S('Clic doux', 'Interface', .12, (p, c) => { p.pose(enveloppe(ton(.05, t => 1500 * Math.exp(-t * 30) + 500, c.r), chute(.0008, .035)), { v: .8 }); p.pose(grain(c, 5000, 3, 1), { v: .3 }); }),
  uiValide: S('Valider', 'Interface', .7, (p, c) => { [[660, 0], [990, .085]].forEach(([f, a]) => { for (const [h, v, d] of [[1, .6, .45], [2, .18, .25], [3.01, .08, .14]]) p.pose(enveloppe(ton(.6, f * h, c.r), chute(.003, d)), { a, v }); }); }, { lieu: 'piece' }),
  uiErreur: S('Erreur', 'Interface', .5, (p, c) => { [[233, 0], [185, .13]].forEach(([f, a]) => p.pose(filtre(enveloppe(ton(.24, f, c.r, 'carre'), chute(.004, .22)), 'bas', 1500), { a, v: .55 })); }),
  uiAlerte: S('Notification', 'Interface', 1.1, (p, c) => { [[1318.5, 0], [1760, .1], [2217.5, .2]].forEach(([f, a], i) => p.pose(modes(coup(c.r, 1, .5), [[f, .8, 1], [f * 2.76, .3, .3], [f * 5.4, .12, .12]], 1), { a, v: 2.2, pan: (i - 1) * .3 })); }, { lieu: 'salle' }),
  piece: S('Pièce ramassée', 'Interface', .9, (p, c) => { [[1975, 0], [2637, .07]].forEach(([f, a]) => p.pose(niveau(modes(coup(c.r, .7, .9), [[f, .5, 1], [f * 1.51, .25, .35], [f * 2.76, .2, .4], [f * 4.1, .1, .2]], .8), .7), { a, v: a ? 1 : .6 })); }, { lieu: 'piece' }),
  niveauGagne: S('Réussite', 'Interface', 2, (p, c) => { [523.25, 659.26, 783.99, 1046.5].forEach((f, i) => { for (const [h, v] of [[1, .4], [2, .16], [3, .07], [.5, .14]]) p.pose(enveloppe(ton(1.3, f * h, c.r, 'tri'), chute(.005, i === 3 ? 1.3 : .5)), { a: i * .11, v, pan: (i - 1.5) * .25 }); }); grains(p, c, { n: 14, a: .33, sur: .8, fait: () => enveloppe(ton(.3, 2093 * Math.pow(2, [0, 4, 7, 12][c.r() * 4 | 0] / 12), c.r), chute(.002, .25)), v: .12 }); }, { lieu: 'salle' }),

  sort: S('Sort magique', 'Magie et science-fiction', 1.8, (p, c) => { p.pose(filtre(enveloppe(bruit(1.2, c.r), t => Math.min(1, t * 4) * Math.exp(-t * 3)), 'bande', t => 900 + 4800 * t, 5), { v: .6, large: 1 }); grains(p, c, { n: 34, sur: 1.1, serre: 1, fait: () => modes(coup(c.r, .6, .9), [[1400 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14][c.r() * 7 | 0] / 12), .5, 1]], .6), v: 2.6 }); p.pose(enveloppe(ton(1.3, t => 220 + 330 * t, c.r, 'tri'), t => Math.sin(Math.min(1, t / 1.3) * Math.PI) * (.7 + .3 * Math.sin(t * 60))), { v: .26 }); }, { lieu: 'cathedrale' }),
  teleport: S('Téléportation', 'Magie et science-fiction', 1.6, (p, c) => { for (const k of [1, 1.5, 2.01]) p.pose(enveloppe(ton(.8, t => 120 * k * Math.exp(t * 3.6), c.r, 'tri'), t => (t / .8) ** 1.6 * (t > .78 ? (.8 - t) / .02 : 1)), { v: .3, pan: k - 1.5 }); p.pose(filtre(enveloppe(bruit(.8, c.r), t => (t / .8) ** 2.5 * (t > .78 ? (.8 - t) / .02 : 1)), 'bande', t => 400 + 7000 * (t / .8) ** 2, 2), { v: .8 }); p.pose(sature(enveloppe(ton(.5, t => 200 * Math.exp(-t * 14) + 40, c.r), chute(.001, .45)), 2), { a: .8, v: .9 }); }, { lieu: 'salle' }),
  laser: S('Tir laser', 'Magie et science-fiction', .7, (p, c) => { p.pose(sature(enveloppe(ton(.4, t => 2600 / c.taille * Math.exp(-t * 17) + 130, c.r, 'scie'), chute(.0008, .28)), 2), { v: .6 }); p.pose(filtre(enveloppe(bruit(.2, c.r), chute(.0005, .09)), 'haut', 1800), { v: .55 }); p.pose(enveloppe(ton(.25, t => 160 * Math.exp(-t * 14) + 45, c.r), chute(.001, .2)), { v: .7 }); }, { lieu: 'ville' }),
  bouclier: S('Bouclier d\'énergie (boucle)', 'Magie et science-fiction', 4, (p, c, s) => { const w = lent(c.r, 3, .6, 1); for (const [f, v, pan] of [[82.5, .5, 0], [83, .5, .4], [165.25, .3, -.4], [330.5, .14, .2], [495, .09, -.2]]) p.pose(enveloppe(filtre(ton(s, f / c.taille, c.r, 'scie'), 'bas', t => 300 + 900 * w(t)), w), { v: v * .6, pan }); p.pose(filtre(bruit(s, c.r), 'bande', 5200, 3), { v: .05, large: 1 }); }, { b: true }),
  bonus: S('Bonus', 'Magie et science-fiction', 1.1, (p, c) => { [392, 523.25, 659.26, 783.99, 1046.5, 1318.5].forEach((f, i) => p.pose(filtre(enveloppe(ton(.5, f, c.r, 'carre'), chute(.002, i === 5 ? .6 : .2)), 'bas', 3400), { a: i * .055, v: .3, pan: (i - 2.5) * .2 })); }, { lieu: 'piece' }),

  rugissement: S('Rugissement', 'Créatures', 2.4, (p, c) => { const r = c.r, d = tampon(2.1), va = lent(r, 14, .85, 1.15); let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / SR, f = (62 + 70 * Math.sin(Math.min(1, t / 2.1) * Math.PI)) / c.taille * va(t); ph += f / SR; if (ph >= 1) ph -= 1; d[i] = (1 - 2 * ph) * (.7 + .6 * r()) + (r() * 2 - 1) * .5; } const env = t => Math.min(1, t * 7) * Math.min(1, Math.max(0, 2.05 - t) * 2.4) * (.75 + .25 * Math.sin(t * 170)); for (const [f, q, v] of [[290, 3, 1.3], [640, 4, 1], [1250, 4, .6], [2600, 3, .3]]) p.pose(sature(enveloppe(filtre(d, 'bande', t => f / Math.pow(c.taille, .6) * (.75 + .5 * Math.sin(Math.min(1, t / 2.1) * Math.PI)), q), env), 2), { v, large: .3 }); p.pose(enveloppe(filtre(d, 'bas', 130), env), { v: 1 }); }, { lieu: 'grotte' }),
  coeur: S('Battement de cœur (boucle)', 'Créatures', 1, (p, c, s) => { for (let k = 0; k < s; k++) for (const [a, f, v] of [[.05, 62, 1], [.34, 74, .72]]) p.pose(enveloppe(ton(.22, t => f * Math.exp(-t * 6) + 26, c.r), chute(.008, .17)), { a: a + k, v }); }, { b: true, x: .03 }),
  fantome: S('Souffle de fantôme', 'Créatures', 3.6, (p, c) => { const w = lent(c.r, 2, .92, 1.08); for (const [f, v, pan] of [[310, .8, -.4], [620, .5, .4], [935, .3, 0]]) p.pose(enveloppe(filtre(bruit(3.4, c.r), 'bande', t => f / c.taille * w(t) * (1 + .22 * Math.sin(t * 1.9)), 26), t => Math.sin(Math.min(1, t / 3.3) * Math.PI) ** 1.5), { v: v * 2.6, pan }); }, { lieu: 'cathedrale' })
};
export const FAMILLES_SONS = [...new Set(Object.values(SONS).map(s => s.famille))];
/** Réglages communs : 1 (ou 0,5) est la valeur naturelle. */
export const REGLAGES = { taille: 1, durete: .6, brillance: .5, force: .5, distance: 0, duree: 1, lieu: null, espace: 1, graine: 1, hauteur: 0, volume: 1 };

/** Fabrique un son. Renvoie { g, d, sr, duree, boucle } (deux canaux, niveau déjà réglé). */
export function fabrique(id, reglages = {}) {
  const S0 = SONS[id]; if (!S0) throw new Error('Son inconnu : ' + id + '. Sons : ' + Object.keys(SONS).join(', '));
  const o = { ...REGLAGES, ...reglages }, nb = (v, a, b, d) => (Number.isFinite(+v) ? borne(+v, a, b) : d), c = { r: hasard(nb(o.graine, 1, 1e9, 1) * 7919 + id.length * 131), taille: nb(o.taille, .3, 3, 1), durete: nb(o.durete, 0, 1, .6), brillance: nb(o.brillance, 0, 1, .5), force: nb(o.force, 0, 1, .5), distance: nb(o.distance, 0, 1, 0) };
  const lieu = o.lieu && o.lieu in LIEUX ? o.lieu : S0.lieu || 'sec', L = LIEUX[lieu], fond = S0.b ? (S0.x || .8) : 0, duree = nb(o.duree, .3, 3, 1), utile = S0.b ? S0.d * (id === 'coeur' || id === 'alarme' || id === 'course' ? Math.max(1, Math.round(duree)) : duree) : S0.d * Math.max(1, c.taille ** .7), s = utile + fond + (S0.b ? 0 : L ? Math.min(3.5, L[1] * .8) : .05);
  const p = new Prise(s); S0.f(p, c, s);
  let G = p.g, D = p.d;
  if (c.distance > 0) { const f = 16000 * Math.pow(.05, c.distance); G = filtre(filtre(G, 'bas', f, .6), 'haut', 30 + 60 * c.distance); D = filtre(filtre(D, 'bas', f, .6), 'haut', 30 + 60 * c.distance); }
  [G, D] = reverbere(G, D, lieu === 'sec' && c.distance > .3 ? 'dehors' : lieu, nb(o.espace, 0, 2, 1) * (1 + c.distance * 1.5));
  if (S0.b) [G, D] = boucle({ g: G, d: D }, utile);
  if (nb(o.hauteur, -24, 24, 0) || (!S0.b && duree !== 1)) { const v = Math.pow(2, nb(o.hauteur, -24, 24, 0) / 12) / (S0.b ? 1 : duree); [G, D] = [G, D].map(b => { const q = new Float32Array(Math.floor(b.length / v)); for (let i = 0; i < q.length; i++) { const x = i * v, k = x | 0; q[i] = b[k] + ((b[k + 1] ?? b[k]) - b[k]) * (x - k); } return q; }); }
  // niveau : même force ressentie d'un son à l'autre, jamais d'écrêtage
  let m = 1e-9, e = 0; const w = Math.min(G.length, SR * .25 | 0); let som = 0; for (let i = 0; i < G.length; i++) { G[i] = Number.isFinite(G[i]) ? G[i] : 0; D[i] = Number.isFinite(D[i]) ? D[i] : 0; m = Math.max(m, Math.abs(G[i]), Math.abs(D[i])); som += G[i] ** 2 + D[i] ** 2; if (i >= w) som -= G[i - w] ** 2 + D[i - w] ** 2; e = Math.max(e, som); }
  const rms = Math.sqrt(Math.max(1e-12, e) / (2 * w)), k = Math.min(1.9 / m, (S0.b ? .13 : .2) / rms) * nb(o.volume, .05, 2, 1) * (1 - .55 * c.distance);
  for (const b of [G, D]) { for (let i = 0; i < b.length; i++) { const x = b[i] * k, a = Math.abs(x); b[i] = a < .7 ? x : Math.sign(x) * (.7 + .27 * Math.tanh((a - .7) / .27)); } if (!S0.b) { const n = Math.min(b.length, SR * .02 | 0); for (let i = 0; i < n; i++) b[b.length - 1 - i] *= i / n; } }
  // le silence de la fin est coupé
  if (!S0.b) { let f = G.length; while (f > SR * .05 && Math.abs(G[f - 1]) < .0008 && Math.abs(D[f - 1]) < .0008) f--; G = G.slice(0, f); D = D.slice(0, f); }
  return { g: G, d: D, sr: SR, duree: G.length / SR, boucle: !!S0.b };
}

/** Fichier WAV (16 ou 24 bits) à partir de canaux ; boucle : les logiciels et moteurs qui lisent les points de boucle les trouvent. */
export function wav(canaux, sr = SR, bits = 16, enBoucle = false) {
  const n = canaux[0].length, nc = canaux.length, o = bits / 8, data = n * nc * o, smpl = enBoucle ? 68 : 0, u = new Uint8Array(44 + data + (data & 1) + smpl), v = new DataView(u.buffer), t = (p, s) => { for (let i = 0; i < s.length; i++) u[p + i] = s.charCodeAt(i); };
  t(0, 'RIFF'); v.setUint32(4, u.length - 8, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nc * o, true); v.setUint16(32, nc * o, true); v.setUint16(34, bits, true); t(36, 'data'); v.setUint32(40, data, true);
  let p = 44; for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { const x = borne(canaux[c][i], -1, 1); if (bits === 24) { const q = Math.round(x * 8388607); u[p] = q & 255; u[p + 1] = (q >> 8) & 255; u[p + 2] = (q >> 16) & 255; } else v.setInt16(p, Math.round(x * 32767 + (bits === 16 ? Math.random() - .5 : 0)) | 0, true); p += o; }
  if (enBoucle) { p += data & 1; t(p, 'smpl'); v.setUint32(p + 4, 60, true); v.setUint32(p + 16, Math.round(1e9 / sr), true); v.setUint32(p + 20, 60, true); v.setUint32(p + 36, 1, true); v.setUint32(p + 52, 0, true); v.setUint32(p + 56, n - 1, true); }
  return u;
}

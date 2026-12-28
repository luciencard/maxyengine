// Cinématiques (sans fenêtre) : node tools/test-cine.mjs
import * as c from '../renderer/maxy-cine.js';

let ok = 0, bad = 0;
const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'ok  ' : 'RATÉ') + ' ' + name + (info ? ' : ' + info : '')); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const throws = f => { try { f(); return ''; } catch (e) { return e.message; } };

// ---------- Fichiers ----------
const neuf = c.newCine();
t('une nouvelle cinématique se relit sans changement', JSON.stringify(c.parseCine(JSON.stringify(neuf))) === JSON.stringify(c.parseCine(neuf)) && c.parseCine(neuf).tracks.length === 2);
t('fichier abîmé : erreur claire', /abîmé/.test(throws(() => c.parseCine('{ pas du json'))));
t('autre fichier JSON refusé', !!throws(() => c.parseCine('{"nodes":[]}')) && !!throws(() => c.parseCine('null')) && !!throws(() => c.parseCine('[]')));
t('version plus récente refusée', /récente/.test(throws(() => c.parseCine({ version: 99, tracks: [] }))));
const sale = c.parseCine({ duration: 'x', tracks: [null, { type: 'inconnue' }, { type: 'camera', keys: [{ t: 2, p: [0, 1, 'a'] }, { t: 3, p: [1, 2, 3], q: [0, 0, 0, 0], ease: 'bidon' }, { t: 1, p: [0, 0, 0] }, { t: -1, p: [0, 0, 0] }, null] }, { type: 'son', items: [{ t: 0 }, { t: 1, file: 'a.wav', volume: 99 }] }, { type: 'texte', items: 'non' }] });
t('clés et pistes abîmées laissées de côté, le reste est gardé', sale.tracks.length === 3 && sale.duration === 8 && sale.tracks[0].keys.length === 2 && sale.tracks[0].keys[0].t === 1 && sale.tracks[0].keys[1].q[3] === 1 && sale.tracks[1].items.length === 1 && sale.tracks[1].items[0].volume === 2 && sale.tracks[2].items.length === 0);
t('noms de fichiers', c.cinePath('Intro') === 'assets/cinematiques/Intro.cine' && c.cinePath('Intro.cine') === 'assets/cinematiques/Intro.cine' && c.cinePath('a/b.cine') === 'a/b.cine');

// ---------- Valeurs entre deux clés ----------
const K = (ease, ...v) => v.map(([at, x]) => ({ t: at, v: x, ease })), S = (k, at) => c.sampleKeys(k, at, x => x.v);
t('avant la première et après la dernière clé', S(K('lineaire', [1, 5], [2, 9]), 0) === 5 && S(K('lineaire', [1, 5], [2, 9]), 50) === 9 && S([], 1) === undefined);
t('linéaire', near(S(K('lineaire', [0, 0], [2, 10]), 0.5), 2.5));
t('coupe : la valeur ne bouge pas avant la clé suivante', S(K('coupe', [0, 1], [2, 10]), 1.999) === 1 && S(K('coupe', [0, 1], [2, 10]), 2) === 10);
t('départ lent, arrivée lente, douce', S(K('depart', [0, 0], [1, 1]), 0.3) < 0.3 && S(K('arrivee', [0, 0], [1, 1]), 0.3) > 0.3 && near(S(K('douce', [0, 0], [1, 1]), 0.5), 0.5));
const fl = K('fluide', [0, 0], [1, 4], [3, 6], [4, 0]);
t('fluide : passe exactement par chaque clé', fl.every(k => near(S(fl, k.t), k.v)));
let saut = 0; const v = at => (S(fl, at + 1e-4) - S(fl, at - 1e-4)) / 2e-4;
for (const k of [1, 3]) saut = Math.max(saut, Math.abs(v(k - 3e-4) - v(k + 3e-4)));
t('fluide : la vitesse ne saute pas aux clés', saut < 0.05, saut.toFixed(4));
t('fluide : départ et arrivée arrêtés', Math.abs(v(2e-4)) < 0.05 && Math.abs(v(4 - 2e-4)) < 0.05);
t('deux clés au même instant', Number.isFinite(S(K('fluide', [0, 0], [1, 5], [1, 9], [2, 0]), 1)));

// ---------- Caméra ----------
const cine = c.parseCine({ duration: 10, tracks: [
  { type: 'camera', keys: [{ t: 0, p: [0, 1, 0], q: [0, 0, 0, 1], fov: 60 }, { t: 4, p: [10, 1, 0], q: [0, -0.7071, 0, -0.7071], fov: 30 }] },
  { type: 'objet', name: 'Porte', keys: [{ t: 1, rotation: [0, 0, 0] }, { t: 2, rotation: [0, 90, 0], visible: false }] },
  { type: 'fondu', color: '#ffffff', keys: [{ t: 0, v: 1, ease: 'lineaire' }, { t: 1, v: 0 }] },
  { type: 'texte', items: [{ t: 2, d: 3, text: 'Bonjour', style: 'titre' }] },
  { type: 'son', items: [{ t: 0, file: 'vent.wav' }, { t: 5, file: 'porte.wav' }] },
  { type: 'message', items: [{ t: 5, name: 'ouvre' }, { t: 9, name: 'fin' }] }
] });
const q = c.sampleCine(cine, 2).camera.q;
t('la caméra tourne par le plus court et le quaternion reste unitaire', near(Math.hypot(...q), 1, 1e-9) && near(Math.abs(q[1]), Math.sin(Math.PI / 8), 0.02), q.map(x => x.toFixed(3)).join(' '));
t('position et champ de vision', near(c.sampleCine(cine, 2).camera.p[0], 5) && near(c.sampleCine(cine, 2).camera.fov, 45));
const s15 = c.sampleCine(cine, 1.5);
t('objet : seulement ses propriétés posées, visibilité par palier', near(s15.objects.Porte.rotation[1], 45) && !s15.objects.Porte.position && c.sampleCine(cine, 2.5).objects.Porte.visible === false);
t('fondu', near(c.sampleCine(cine, 0.25).fade.v, 0.75) && c.sampleCine(cine, 0).fade.color === '#ffffff' && c.sampleCine(cine, 9).fade.v === 0);
t('texte : présent pendant sa durée, avec apparition', !c.sampleCine(cine, 1.9).texts.length && c.sampleCine(cine, 3.5).texts[0].alpha === 1 && c.sampleCine(cine, 2.1).texts[0].alpha < 0.5 && !c.sampleCine(cine, 5).texts.length);
const portee = c.parseCine({ tracks: [{ type: 'camera', shake: 1, keys: [{ t: 0, p: [0, 0, 0] }] }] }), a1 = c.sampleCine(portee, 1.234).camera, a2 = c.sampleCine(portee, 1.234).camera;
t('caméra portée : bouge, et toujours pareil au même instant', Math.hypot(...a1.p) > 0.001 && Math.hypot(...a1.p) < 0.2 && JSON.stringify(a1) === JSON.stringify(a2) && near(Math.hypot(...a1.q), 1, 1e-9));
const plate = c.parseCine({ tracks: [{ type: 'camera', keys: [{ t: 0, x: 0, y: 0, zoom: 1 }, { t: 2, x: 100, y: 50, zoom: 2, ease: 'lineaire' }] }] });
t('caméra 2D', near(c.sampleCine(plate, 1).camera.zoom, 1.5) && c.sampleCine(plate, 2).camera.x === 100);

// ---------- Déclenchements et saut dans le temps ----------
t('ce qui est à 0 part au lancement', c.eventsBetween(cine, -1, 0).map(e => e.file).join() === 'vent.wav');
let n = 0; for (let at = -1; at < 10;) { const to = at < 0 ? 0 : Math.min(10, at + 0.0167); n += c.eventsBetween(cine, at, to).length; at = to; if (at >= 10) break; }
t('image par image : chaque déclenchement une seule fois', n === 4, String(n));
t('saut dans le temps : rien n\'est oublié, dans l\'ordre', c.eventsBetween(cine, 4, 10).map(e => e.type + e.t).join() === 'son5,message5,message9');
cine.tracks[4].off = true;
t('une piste coupée ne joue pas', !c.eventsBetween(cine, -1, 10).some(e => e.type === 'son') && !c.soundFiles(cine).length);

console.log(`\n${ok} réussis, ${bad} ratés`);
process.exit(bad ? 1 : 0);

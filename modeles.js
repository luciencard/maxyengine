// Modèles « jouables » de l'écran Nouveau projet : ils utilisent la bibliothèque du moteur (modèles Kenney, CC0).
// Chaque modèle renvoie ses fichiers, et `copie` : les éléments de la bibliothèque à copier dans assets/bibliotheque/.
'use strict';
const fs = require('fs'), path = require('path');

module.exports = function modeles({ obj, sprite, scene, env, natureEnv, camera, id, SVG }) {
  const LIB = 'assets/bibliotheque/';
  const r3 = v => Math.round(v * 1000) / 1000, rad = Math.PI / 180;
  /** Un projet 3D : `use` note les modèles utilisés, `poser` les place par leur centre (beaucoup de modèles ont leur origine dans un coin). */
  function atelier() {
    const copie = new Set(), noms = new Map(), objets = [];
    const nom = n => { const k = (noms.get(n) || 0) + 1; noms.set(n, k); return k > 1 ? `${n} ${k}` : n; };
    const lib = f => { copie.add(f); return LIB + f; };
    const ajoute = (kind, n, extra) => { const o = obj(kind, nom(n), extra); objets.push(o); return o; };
    const modele = (n, fichier, pos, { rot = 0, k = 1, centre = [0, 0], ...extra } = {}) => {
      const c = Math.cos(rot * rad), s = Math.sin(rot * rad), sc = Array.isArray(k) ? k : [k, k, k], x = centre[0] * sc[0], z = centre[1] * sc[2];
      return ajoute('model', n, { model: lib('modeles/' + fichier), position: [r3(pos[0] - (c * x + s * z)), r3(pos[1]), r3(pos[2] - (c * z - s * x))], rotation: [0, rot, 0], scale: sc, ...extra });
    };
    return { copie, objets, lib, ajoute, modele };
  }
  const post = (extra = {}) => ({ enabled: true, bloom: 0.25, bloomLimit: 1, ao: 0.7, aoRadius: 0.6, vignette: 0.12, contrast: 1.04, saturation: 1.06, sharp: 0.35, ...extra });
  /** Une caméra placée en `p` qui regarde le point `c` (angles d'Euler XYZ, comme dans les scènes). */
  const vise = (p, c) => {
    const n = v => { const l = Math.hypot(...v); return v.map(k => k / l); }, X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const z = n([p[0] - c[0], p[1] - c[1], p[2] - c[2]]), x = n(X([0, 1, 0], z)), y = X(z, x), ry = Math.asin(Math.max(-1, Math.min(1, z[0])));
    return camera(p, [Math.atan2(-z[1], z[2]), ry, Math.atan2(-y[0], x[0])].map(a => r3(a / rad)));
  };
  let graine = 1; const hasard = (a = 0, b = 1) => a + (b - a) * ((graine = (graine * 16807) % 2147483647) / 2147483647);

  // ---------- Course de karts ----------
  function karts() {
    const A = atelier(), E = 10; graine = 9;
    // Le circuit : D tout droit, R virage à droite, L virage à gauche ; une unité = une largeur de route (10 m)
    const plan = 'DDDDDDDDRDDRDDLDRDDDRDDDDDDR', points = [], cases = new Set();
    let x = 0, z = 0, h = 0;
    const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], sol = -0.08;
    const route = (f, cx, cz, rot, centre) => A.modele('Route', 'racing-kit/' + f + '.gltf', [cx * E, sol, cz * E], { rot, k: E, centre, collider: false });
    [...plan].forEach((p, i) => {
      const [dx, dz] = DIR[h];
      if (p === 'D') {
        const cx = x + dx * 0.5, cz = z + dz * 0.5;
        route('roadStraight', cx, cz, h % 2 ? 0 : 90, [-1.25, -1.82]);
        points.push([x, z], [cx, cz]); x += dx; z += dz;
      } else {
        const droite = p === 'R', n = (h + (droite ? 1 : 3)) % 4, [ex, ez] = DIR[n], cx = x + dx + ex * 0.5, cz = z + dz + ez * 0.5;
        route('roadCornerLarge', cx, cz, KART_VIRAGE - 90 * (droite ? h : (h + 1) % 4), [6.98, 0.38]);
        const ox = x + ex * 1.5, oz = z + ez * 1.5;      // centre du virage
        for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI / 2; points.push([ox - ex * 1.5 * Math.cos(a) + dx * 1.5 * Math.sin(a), oz - ez * 1.5 * Math.cos(a) + dz * 1.5 * Math.sin(a)]); }
        x += dx * 1.5 + ex * 1.5; z += dz * 1.5 + ez * 1.5; h = n;
      }
    });
    const trace = points.map(([a, b]) => [r3(a * E), r3(b * E)]);
    const loin = (px, pz, d) => trace.every(([a, b]) => Math.hypot(a - px, b - pz) > d);
    A.ajoute('plane', 'Herbe', { position: [40, 0, 40], scale: [420, 1, 420], mesh: { color: '#6fae4e', roughness: 0.95 } });
    A.modele('Départ', 'racing-kit/overhead.gltf', [35, 0, 0], { rot: 90, k: [11, 11, 11], centre: [-7.58, -0.765], collider: false });
    for (const [i, px] of [10, 21, 32, 43, 54, 65].entries()) A.modele('Tribune', `racing-kit/${i % 3 === 1 ? 'grandStandCovered' : 'grandStand'}.gltf`, [px, 0, -13], { rot: 180, k: 10, centre: i % 3 === 1 ? [4.71, 3.63] : [5.91, 3.64] });
    for (const px of [-2, 4, 10, 60, 66, 72]) A.modele('Barrière', `racing-kit/${px % 4 ? 'barrierRed' : 'barrierWhite'}.gltf`, [px, 0, 6.6], { k: 12, centre: px % 4 ? [3.075, -1.89] : [3.445, -1.89] });
    for (const [px, pz, rot] of [[46, 12, 0], [57, 12, 0]]) A.modele('Stand', 'racing-kit/tent.gltf', [px, 0, pz], { rot, k: 9, centre: [9.12, -2] });
    A.modele('Panneau', 'racing-kit/billboard.gltf', [104, 0, 14], { rot: 90, k: 12, centre: [5.17, -3.63] });
    A.modele('Panneau', 'racing-kit/billboard.gltf', [-24, 0, 52], { rot: -90, k: 12, centre: [5.17, -3.63] });
    for (let i = 0; i < 70; i++) { const px = hasard(-90, 170), pz = hasard(-80, 160), g = i % 3; if (loin(px, pz, 13) && pz > -90 && !(pz < -4 && pz > -24 && px > 0 && px < 74)) A.modele('Arbre', `racing-kit/${g ? 'treeLarge' : 'treeSmall'}.gltf`, [px, 0, pz], { rot: Math.round(hasard(0, 360)), k: r3(hasard(4.5, 8)), centre: g ? [1.965, 3.255] : [2.575, 3.245], collider: false }); }
    const RIVAUX = [['Rival rouge', 'kart-oodi', 27, 2.4, 17.2], ['Rival vert', 'kart-ooli', 21, -2.4, 16.4], ['Rival violet', 'kart-oozi', 15, 2.4, 15.6]];
    for (const [n, f, px, pz] of RIVAUX) A.modele(n, `car-kit/${f}.glb`, [px, 0, pz], { rot: 90, k: 1.9, collider: false, script: 'scripts/Rival.js' });
    A.modele('Kart', 'car-kit/kart-oobi.glb', [9, 0.4, -2.4], { rot: 90, k: 1.9, script: 'scripts/Kart.js', rigidbody: { enabled: true, gravity: 1, bounce: 0, mass: 6 } });
    A.objets.push(vise([-1, 4.5, -2.4], [20, 1, -1]));
    return {
      copie: [...A.copie],
      files: {
        'scripts/Circuit.js': `// Le tracé du circuit : une liste de points [x, z], dans l'ordre de la course.\nexport const TOURS = 3;\nexport const TRACE = ${JSON.stringify(trace)};\n`,
        'scripts/Kart.js': `import { TRACE, TOURS } from './Circuit.js';

// Flèches ou ZQSD pour conduire, espace pour le frein à main, R pour revenir sur la route.
export default class Kart extends Maxy.Script {
  start() {
    this.vehicle({ wheels: false, power: 11, grip: 2.6, maxSpeed: 27 });
    this.point = 0; this.tour = 0; this.temps = 0; this.attente = 3; this.fini = false;
    Maxy.vars.depart = 0; Maxy.vars.tour = 1; Maxy.vars.temps = 0; Maxy.vars.vitesse = 0;
  }
  update(dt) {
    if (this.attente > 0) {                       // compte à rebours
      this.attente -= dt; this.drive(0, 0, 1);
      Maxy.vars.compte = Math.max(0, Math.ceil(this.attente));
      if (this.attente <= 0) Maxy.vars.depart = 1;
      return;
    }
    if (this.fini) { this.drive(0, 0, 0.6); return; }
    this.temps += dt;
    this.drive(Maxy.axis('vertical'), -Maxy.axis('horizontal'), 0, Maxy.key('Space'));
    if (Maxy.keyPressed('r') || this.y < -3) this.replacer();
    // Les points du circuit se passent dans l'ordre : couper à travers l'herbe ne compte pas
    const [x, z] = TRACE[(this.point + 1) % TRACE.length];
    if (Math.hypot(this.x - x, this.z - z) < 9) {
      this.point++;
      if (this.point % TRACE.length === 0) { this.tour++; if (this.tour >= TOURS) { this.fini = true; Maxy.send('arrivée'); } }
    }
    Maxy.vars.tour = Math.min(TOURS, this.tour + 1);
    Maxy.vars.temps = this.temps.toFixed(1);
    Maxy.vars.vitesse = Math.round(Math.abs(this.vehicleSpeed) * 3.6);
  }
  replacer() {
    const n = TRACE.length, [x, z] = TRACE[this.point % n], [a, b] = TRACE[(this.point + 1) % n];
    this.position.set(x, 1, z); this.object3D.rotation.set(0, Math.atan2(a - x, b - z), 0);
  }
}
`,
        'scripts/Rival.js': `import { TRACE } from './Circuit.js';

// Un adversaire : il suit le tracé du circuit, chacun à sa vitesse et sur son côté de la route.
const PILOTES = ${JSON.stringify(Object.fromEntries(RIVAUX.map(([n, , px, pz, v]) => [n, { depart: px, cote: pz, vitesse: v }])))};
export default class Rival extends Maxy.Script {
  start() {
    this.pilote = PILOTES[this.name];
    this.cumul = [0];
    TRACE.forEach(([x, z], i) => { const [a, b] = TRACE[(i + 1) % TRACE.length]; this.cumul.push(this.cumul[i] + Math.hypot(a - x, b - z)); });
    this.longueur = this.cumul[TRACE.length]; this.parcouru = this.pilote.depart; this.allure = 0;
  }
  point(d) {
    d = ((d % this.longueur) + this.longueur) % this.longueur;
    let i = 0; while (this.cumul[i + 1] <= d) i++;
    const k = (d - this.cumul[i]) / (this.cumul[i + 1] - this.cumul[i]), [x, z] = TRACE[i], [a, b] = TRACE[(i + 1) % TRACE.length];
    return [x + (a - x) * k, z + (b - z) * k];
  }
  update(dt) {
    if (!Number(Maxy.vars.depart)) return;
    this.allure = Math.min(this.pilote.vitesse, this.allure + dt * 8);
    this.parcouru += this.allure * dt;
    const [x, z] = this.point(this.parcouru), [a, b] = this.point(this.parcouru + 3), angle = Math.atan2(a - x, b - z);
    this.position.set(x - Math.cos(angle) * -this.pilote.cote, 0, z + Math.sin(angle) * -this.pilote.cote);
    this.object3D.rotation.set(0, angle, 0);
  }
}
`,
        'scripts/Course.mc': 'when app run\nset [compte v] to (3)\nset [tour v] to (1)\nset [temps v] to (0)\nset [vitesse v] to (0)\nset [depart v] to (0)\nset [fini v] to (0)\ncamera follow [Kart] distance (7) height (3)\nwait (0.3) seconds\nrepeat until <(depart) = (1)>\n    show message (compte)\nend\nrepeat until <(fini) = (1)>\n    show message (join (join (join [Tour ] (tour)) [ / 3 · ]) (join (join (temps) [ s · ]) (join (vitesse) [ km/h])))\n    wait (0.1) seconds\nend\n\nwhen I receive [arrivée v]\nset [fini v] to (1)\nwait (0.2) seconds\nshow message (join [Arrivée ! Ton temps : ] (join (temps) [ s]))\n',
        'scenes/Main.scene': scene('3d', { environment: natureEnv(14.5, { ambient: 0.5, physics: 'rapier', nature: { azimuth: 200 }, post: post({ contrast: 1.12, saturation: 1.3, exposure: 0.88 }) }), worldScript: 'scripts/Course.mc', objects: A.objets })
      }
    };
  }

  // ---------- Troisième personne ----------
  function aventure() {
    const A = atelier(), K = 2, B = 'platformer-kit/'; graine = 4;
    const bloc = (f, x, y, z, large = 1, rot = 0) => A.modele('Bloc', B + f + '.glb', [x, y - K, z], { rot, k: K, centre: large === 2 ? [1, -1] : [0.5, -0.5] });
    // Îlot de départ, puis un chemin de blocs qui monte jusqu'au drapeau
    for (const x of [-4, 0, 4]) for (const z of [4, 0, -4]) bloc('blockLarge', x, 0, z, 2);
    const chemin = [[0, 0.7, -8.6], [3.2, 1.5, -11.4], [6.6, 2.3, -13.6], [10.4, 3, -14.6], [13.8, 3.8, -12]];
    chemin.forEach(([x, y, z], i) => bloc(i % 2 ? 'blockHexagon' : 'block', x, y, z));
    for (const x of [16.6, 20.6]) for (const z of [-8, -12]) bloc('blockLarge', x, 4.6, z, 2);
    const deco = (f, n, x, y, z, k, centre, extra = {}) => A.modele(n, B + f + '.glb', [x, y, z], { rot: Math.round(hasard(0, 360)), k, centre, collider: false, ...extra });
    for (const [x, y, z, k] of [[-5, 0, -4.6, 2.2], [-4.6, 0, 2.6, 1.8], [5.2, 0, 4.6, 2], [21.4, 4.6, -12.6, 2.3], [17.2, 4.6, -13, 1.7]]) deco('tree', 'Arbre', x, y, z, k, [0.5, -0.5], { collider: true });
    for (const [x, z] of [[-2.8, 4.8], [2.8, -5], [4.9, 1], [-5.2, -1.4]]) deco('flowers', 'Fleurs', x, 0, z, 1.6, [0.54, -0.5]);
    for (const [x, z] of [[4.8, -2.6], [-3.4, -5.2]]) deco('rocks', 'Rochers', x, 0, z, 1.8, [0.525, -0.49]);
    deco('mushrooms', 'Champignons', -2.4, 0, -4.9, 1.7, [0.5, -0.5]);
    for (const [x, z, r] of [[3.4, 3, 12], [4.2, 2.1, 40]]) A.modele('Caisse', B + 'crate.glb', [x, 0, z], { rot: r, k: 2, centre: [0.5, -0.5] });
    const pieces = [[0, 1.4, -8.6], [6.6, 3, -13.6], [13.8, 4.5, -12], [-4.4, 0.7, 0.2], [18.6, 5.3, -10]];
    pieces.forEach(([x, y, z], i) => {
      A.objets.push(obj('empty', `Pièce ${i + 1}`, { position: [x, y, z], script: 'scripts/Pièce.mc', collider: true }));
    });
    A.modele('Drapeau', B + 'flag.glb', [21.2, 4.6, -7.4], { k: 2.6, centre: [0.5, -0.66], collider: false });
    A.modele('Joueur', 'mini-characters/character-male-a.glb', [0, 0.05, 3.2], { rot: 180, k: 2.4, script: 'scripts/Joueur.mc', rigidbody: { enabled: true, gravity: 1, bounce: 0 } });
    A.ajoute('water', 'Mer', { position: [0, -2.6, 0], collider: false, water: { size: 500, detail: 'normal', waves: true, height: 0.25, length: 14, speed: 0.8, direction: 30, choppiness: 0.3, deep: '#0f5f86', shallow: '#39b6c4', foam: true, opacity: 0.94, floating: false, splashes: true, reactive: false, horizon: true, reflections: true } });
    A.objets.push(camera([0, 4.2, 10.5], [-16, 0, 0]));
    // Chaque pièce est un modèle « coinGold » qui tourne : son origine est recentrée par un objet vide
    A.objets.filter(o => /^Pièce/.test(o.name)).forEach((p, i) => { p.kind = 'model'; p.model = A.lib('modeles/' + B + 'coinGold.glb'); p.scale = [2.2, 2.2, 2.2]; p.position = [r3(p.position[0] - 1.1), r3(p.position[1] - 0.44), r3(p.position[2] + 1.1)]; p.collider = false; });
    return {
      copie: [...A.copie, 'sons/interface-sounds/pluck_001.ogg', 'sons/interface-sounds/confirmation_002.ogg'],
      files: {
        'scripts/Monde.mc': 'when app run\nset [pièces v] to (0)\nshow message [Ramasse les 5 pièces. Flèches ou ZQSD pour bouger, espace pour sauter.]\nwait (6) seconds\nif <(pièces) = (0)> then\n    hide message\nend\n\nwhen I receive [gagné v]\nplay sound file [assets/bibliotheque/sons/interface-sounds/confirmation_002.ogg]\nshow message [Bravo, tu as ramassé les 5 pièces !]\n',
        'scripts/Joueur.mc': 'when app run\nturn physics [on v]\ncamera follow [myself] distance (6.5) height (3)\nforever\n    rotate by x: (0) y: ((axis [horizontal v]) * (-3)) z: (0) degrees\n    move forward ((axis [vertical v]) * (0.09))\n    animation speed (([abs v] of (axis [vertical v])) * (4)) airborne <not <on ground?>> idle [idle] walk [walk] run [sprint] jump [jump]\n    if <key (space v) pressed?> then\n        jump with force (7)\n    end\n    if <([y position v] of object [myself]) < (-4)> then\n        set position to x: (0) y: (1) z: (3)\n        set velocity to x: (0) y: (0) z: (0)\n    end\nend\n',
        'scripts/Pièce.mc': 'when app run\nshow object [myself]\nwait until <(distance to object [Joueur]) < (2.1)>\nhide object [myself]\nplay sound file [assets/bibliotheque/sons/interface-sounds/pluck_001.ogg]\nchange [pièces v] by (1)\nshow message (join (pièces) [ / 5 pièces])\nif <(pièces) = (5)> then\n    broadcast [gagné v]\nend\n',
        'scenes/Main.scene': scene('3d', { environment: natureEnv(10, { ambient: 0.6, nature: { azimuth: 140 }, post: post({ contrast: 1.1, saturation: 1.22, exposure: 0.92 }) }), worldScript: 'scripts/Monde.mc', objects: A.objets })
      }
    };
  }

  // ---------- Première personne ----------
  function fps() {
    const A = atelier(), P = 'images/prototype-textures/';
    const mat = (f, sx, sz, extra = {}) => ({ color: '#ffffff', texture: A.lib(P + f), tile: 2, roughness: 0.85, ...extra });
    const SOL = 'Dark/texture_01.png', MUR = 'Light/texture_02.png', ORANGE = 'Orange/texture_01.png', VERT = 'Green/texture_03.png';
    const boite = (n, pos, taille, f) => A.ajoute('cube', n, { position: pos, scale: taille, mesh: mat(f) });
    boite('Sol', [0, -0.25, -8], [32, 0.5, 40], SOL);
    boite('Mur du fond', [0, 2, -28.2], [32, 4, 0.5], MUR); boite('Mur avant', [0, 2, 12.2], [32, 4, 0.5], MUR);
    boite('Mur de gauche', [-16.2, 2, -8], [0.5, 4, 40], MUR); boite('Mur de droite', [16.2, 2, -8], [0.5, 4, 40], MUR);
    boite('Plateforme', [-9, 1, -18], [10, 2, 8], ORANGE); boite('Muret', [5, 0.6, -6], [5, 1.2, 0.8], ORANGE); boite('Muret', [-5, 0.6, -10], [5, 1.2, 0.8], ORANGE);
    boite('Tour', [10.5, 1.5, -16], [4, 3, 4], VERT); boite('Pilier', [2.4, 1.6, -17], [1.6, 3.2, 1.6], VERT);
    for (let i = 0; i < 4; i++) boite('Marche', [-3.3 + 0, 0.25 * (i + 1) - 0.0, -21.4 + i * 1], [1.4, 0.5 * (i + 1), 1], ORANGE);
    const caisse = (x, z, r, y = 0) => A.modele('Caisse', 'blaster-kit/crate-medium.glb', [x, y + 0.05, z], { rot: r, k: 2.4 });
    for (const [x, z, r, y] of [[7, -9.5, 20, 0], [8.4, -9, 95, 0], [7.6, -9.3, 50, 0.85], [-11.5, -5, 10, 0], [-12, -7.4, 80, 0], [12.5, -2, 30, 0]]) caisse(x, z, r, y);
    const cibles = [[-9, 3.6, -18], [2.4, 4.4, -17], [10.5, 4.3, -16], [0, 1.6, -24], [6.5, 2.4, -26], [-12.5, 1.6, -11]];
    cibles.forEach(p => A.modele('Cible', 'blaster-kit/target-large.glb', p, { rot: 90, k: 4.2, script: 'scripts/Cible.js' }));
    A.modele('Pistolet', 'blaster-kit/blaster-a.glb', [0.35, 1.3, 7.2], { rot: 180, k: 0.75, collider: false, script: 'scripts/Pistolet.js' });
    A.ajoute('capsule', 'Joueur', { position: [0, 1, 8], rotation: [0, 180, 0], script: 'scripts/Joueur.mc', rigidbody: { enabled: true }, mesh: { color: '#4c97ff', opacity: 0, castShadow: false } });
    A.objets.push(camera([0, 1.65, 8], [0, 0, 0]));
    return {
      copie: [...A.copie, 'sons/sci-fi-sounds/laserSmall_000.ogg', 'sons/sci-fi-sounds/impactMetal_000.ogg'],
      files: {
        'scripts/Monde.mc': 'when app run\nset [cibles v] to (0)\nshow message [Clique pour viser à la souris, puis tire sur les 6 cibles.]\n\nwhen stage clicked\nlock mouse pointer\n',
        'scripts/Joueur.mc': 'when app run\nturn physics [on v]\nfirst person camera on [myself] eye height (0.65)\nforever\n    move forward ((axis [vertical v]) * (0.09))\n    move sideways ((axis [horizontal v]) * (0.075))\n    if <key (space v) pressed?> then\n        jump with force (5)\n    end\nend\n',
        'scripts/Pistolet.js': `// Le pistolet suit la caméra, recule quand on tire, et touche la cible qui est au centre de l'écran.
export default class Pistolet extends Maxy.Script {
  start() { this.recul = 0; this.enfonce = false; this.rayon = new Maxy.THREE.Raycaster(); }
  update(dt) {
    const T = Maxy.THREE, cam = Maxy.world.camera, clic = Maxy.mouse.down;
    if (clic && !this.enfonce) this.tirer(cam);
    this.enfonce = clic;
    this.recul = Math.max(0, this.recul - dt * 6);
    const d = new T.Vector3(0.26, -0.2 + this.recul * 0.02, -0.62 + this.recul * 0.1).applyQuaternion(cam.quaternion);
    this.object3D.position.copy(cam.position).add(d);
    this.object3D.quaternion.copy(cam.quaternion).multiply(new T.Quaternion().setFromEuler(new T.Euler(this.recul * 0.12, 0, 0)));
  }
  tirer(cam) {
    this.recul = 1; Maxy.send('tir');
    this.rayon.setFromCamera(new Maxy.THREE.Vector2(0, 0), cam);
    let monde = this.object3D; while (monde.parent) monde = monde.parent;
    const vu = this.rayon.intersectObjects(monde.children, true).find(t => { let o = t.object; while (o) { if (o === this.object3D || !o.visible) return false; o = o.parent; } return t.object.isMesh && t.distance > 0.8; });
    let o = vu && vu.object; while (o && !(o.userData.def && /^Cible/.test(o.userData.def.name))) o = o.parent;
    if (o) Maxy.send('touché', o.userData.def.name);
  }
}
`,
        'scripts/Cible.js': `export default class Cible extends Maxy.Script {
  start() { this.base = this.y; this.phase = this.x; }
  update(dt) { this.phase += dt; this.y = this.base + Math.sin(this.phase * 1.4) * 0.25; }
  onMessage(message, nom) {
    if (message !== 'touché' || nom !== this.name) return;
    Maxy.vars.cibles = Number(Maxy.vars.cibles) + 1;
    Maxy.send('point');
    this.destroy();
  }
}
`,
        'scripts/Score.mc': 'when I receive [tir v]\nplay sound file [assets/bibliotheque/sons/sci-fi-sounds/laserSmall_000.ogg]\n\nwhen I receive [point v]\nplay sound file [assets/bibliotheque/sons/sci-fi-sounds/impactMetal_000.ogg]\nshow message (join (cibles) [ / 6 cibles])\nif <(cibles) = (6)> then\n    show message [Bravo, toutes les cibles sont touchées !]\nend\n',
        'scenes/Main.scene': scene('3d', { environment: natureEnv(15, { ambient: 0.7, nature: { azimuth: 215 }, post: post() }), worldScript: 'scripts/Monde.mc', objects: [...A.objets, obj('empty', 'Score', { script: 'scripts/Score.mc' })] })
      }
    };
  }

  // ---------- 3D haute qualité : une petite terrasse au bord d'un lac, tous les réglages d'image activés ----------
  function qualite() {
    const A = atelier(); graine = 21;
    const pose = (n, f, x, z, k, centre = [0, 0], extra = {}) => A.modele(n, f, [x, 0, z], { rot: Math.round(hasard(0, 360)), k, centre, ...extra });
    A.ajoute('cube', 'Terrasse', { position: [0, -0.15, 0], scale: [14, 0.3, 14], mesh: { color: '#b9b4aa', roughness: 0.55 } });
    A.ajoute('cube', 'Socle', { position: [0, 0.35, 0], scale: [9, 0.7, 2.2], mesh: { color: '#8f8a80', roughness: 0.7 } });
    // Une rangée de sphères montre comment une matière réagit à la lumière : du mat au miroir, puis du métal
    const MAT = [['#d8443c', 0, 0.9], ['#d8443c', 0, 0.35], ['#e8e8ea', 1, 0.05], ['#e0b050', 1, 0.22], ['#b8683c', 1, 0.4]];
    MAT.forEach(([color, metalness, roughness], i) => A.ajoute('sphere', 'Matière', { position: [-3.4 + i * 1.7, 1.4, 0], scale: [1.4, 1.4, 1.4], mesh: { color, metalness, roughness } }));
    A.ajoute('cube', 'Lampe chaude', { position: [-5.6, 1.1, -4.6], scale: [0.35, 2.2, 0.35], mesh: { color: '#ffd9a0', emission: 4, emissionColor: '#ffb060' } });
    A.ajoute('cube', 'Lampe froide', { position: [5.6, 1.1, -4.6], scale: [0.35, 2.2, 0.35], mesh: { color: '#a0d0ff', emission: 4, emissionColor: '#60a8ff' } });
    A.ajoute('water', 'Lac', { position: [0, -0.55, 0], collider: false, water: { size: 600, detail: 'ultra', waves: true, height: 0.12, length: 9, speed: 0.6, direction: 40, choppiness: 0.25, deep: '#0d3f56', shallow: '#2f8f98', foam: true, opacity: 0.92, floating: true, splashes: true, reactive: true, horizon: true, reflections: true } });
    for (const [x, z, s, e] of [[-13, -15, 3, 'pin'], [-18, -21, 8, 'pin'], [14, -18, 5, 'bouleau'], [20, -24, 11, 'pin'], [-24, -12, 14, 'bouleau']]) {
      A.ajoute('rock', 'Îlot', { position: [x, -1.1, z], rock: { style: 'falaise', seed: s, size: 5.5, color: '#7d776c', breakable: false } });
      A.ajoute('tree', 'Arbre', { position: [x, 3.3, z], tree: { species: e, seed: s, height: r3(hasard(6, 9)) } });
    }
    for (const [x, z, s] of [[-6.6, 4.8, 23], [6.9, 5.2, 31], [7.4, -2, 41]]) A.ajoute('rock', 'Galet', { position: [x, 0.1, z], rock: { style: 'galet', seed: s, size: 0.9, color: '#8d857a', breakable: false } });
    A.objets.push(vise([4.6, 2.5, 7.4], [-0.6, 1.2, -1.5]));
    return {
      copie: [],
      files: { 'scenes/Main.scene': scene('3d', { environment: natureEnv(18.4, { ambient: 0.5, physics: 'rapier', nature: { azimuth: 196, wind: 2 }, post: post({ bloom: 0.45, ao: 0.9, vignette: 0.2, smooth: 1, adapt: 0.3, shafts: 0.3 }) }), worldScript: '', objects: A.objets }) }
    };
  }

  // ---------- 2D : cartes de tuiles ----------
  const TUILES = () => fs.readFileSync(path.join(__dirname, 'renderer', 'tuiles', 'base.png'));
  const SOLIDES = [0, 1, 2, 3, 4, 5, 7, 9, 11, 12, 15];
  /** Une carte dessinée en texte : un caractère par tuile. */
  const carte = (nom, plan, codes, size, extra = {}) => {
    const cols = plan[0].length, cells = [];
    for (const l of plan) { if (l.length !== cols) throw new Error(`Carte ${nom} : ligne de ${l.length} au lieu de ${cols}`); for (const c of l) cells.push(codes[c] ?? -1); }
    return { id: id(), name: nom, kind: 'tilemap', x: -240, y: 180, visible: true, tileset: 'assets/Tuiles.png', tile: 32, size, cols, rows: plan.length, cells, solid: SOLIDES.slice(), shadows: true, script: '', ...extra };
  };
  const PIECE = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><circle cx="11" cy="11" r="9.5" fill="#ffc933" stroke="#c98a12" stroke-width="2"/><circle cx="11" cy="11" r="5.5" fill="none" stroke="#fff0b0" stroke-width="2"/></svg>';
  const HEROS = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="30" viewBox="0 0 24 30"><rect x="6" y="23" width="5" height="6" rx="2" fill="#2b2f45"/><rect x="13" y="23" width="5" height="6" rx="2" fill="#2b2f45"/><rect x="4" y="12" width="16" height="13" rx="5" fill="#e5534b"/><circle cx="12" cy="9" r="8" fill="#ffd9b0"/><path d="M4 8a8 8 0 0 1 16 0l-3-2-10 0z" fill="#5a3420"/><circle cx="12.5" cy="10" r="1.4" fill="#2b2f45"/><circle cx="17" cy="10" r="1.4" fill="#2b2f45"/></svg>';
  const DRAPEAU = '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="58" viewBox="0 0 34 58"><rect x="4" y="2" width="4" height="56" rx="2" fill="#e8e2d6"/><path d="M8 5 L32 13 L8 22 Z" fill="#35b36b"/></svg>';
  const CIEL = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5aa9e6"/><stop offset="1" stop-color="#cdeafc"/></linearGradient></defs><rect width="480" height="360" fill="url(#c)"/><g fill="#fff" opacity=".85"><ellipse cx="95" cy="70" rx="42" ry="13"/><ellipse cx="118" cy="60" rx="26" ry="15"/><ellipse cx="350" cy="105" rx="46" ry="13"/><ellipse cx="330" cy="95" rx="24" ry="14"/></g><path d="M0 285 Q70 205 150 262 T300 238 T480 270 V360 H0Z" fill="#9fd0c2"/><path d="M0 318 Q90 255 190 300 T370 285 T480 305 V360 H0Z" fill="#7cbf96"/></svg>';
  function plateforme() {
    const plan = ['....................', '....................', '....................', '...............HH...', '....................', '...........HH.......', '.......BB...........', '..............BB....', '...HHH..............', '..........TT........', '.....C...GTT...C....', 'HHHHHHH..HHH..HHHHHH', 'TTTTTTT..TTT..TTTTTT', 'TTTTTTTPPTTTPPTTTTTT', 'TTTTTTTTTTTTTTTTTTTT'];
    const pieces = [[-140, 25], [-60, 58], [36, 82], [132, 128], [108, 36]];
    return {
      copie: ['sons/interface-sounds/pluck_001.ogg'],
      files: {
        'assets/Tuiles.png': TUILES(), 'assets/Ciel.svg': CIEL, 'assets/Héros.svg': HEROS, 'assets/Pièce.svg': PIECE, 'assets/Drapeau.svg': DRAPEAU,
        'scripts/Scène.mc': 'when app run\nset [pièces v] to (0)\n',
        'scripts/Héros.mc': 'when app run\nset rotation style [left-right v]\ngo to x: (-205) y: (-60)\nset [vy v] to (0)\nset [sol v] to (0)\nforever\n    if <key (right arrow v) pressed?> then\n        point in direction (90)\n        change x by (3)\n        if <touching solid tiles of [Niveau]?> then\n            change x by (-3)\n        end\n    end\n    if <key (left arrow v) pressed?> then\n        point in direction (-90)\n        change x by (-3)\n        if <touching solid tiles of [Niveau]?> then\n            change x by (3)\n        end\n    end\n    change [vy v] by (-0.8)\n    change y by (vy)\n    set [sol v] to (0)\n    if <touching solid tiles of [Niveau]?> then\n        if <(vy) < (0)> then\n            set [sol v] to (1)\n            repeat until <not <touching solid tiles of [Niveau]?>>\n                change y by (1)\n            end\n        else\n            repeat until <not <touching solid tiles of [Niveau]?>>\n                change y by (-1)\n            end\n        end\n        set [vy v] to (0)\n    end\n    if <<key (up arrow v) pressed?> and <(sol) = (1)>> then\n        set [vy v] to (11.5)\n    end\n    if <(tile at x: (x position) y: ((y position) - (12)) of [Niveau]) = (13)> then\n        go to x: (-205) y: (-60)\n        set [vy v] to (0)\n    end\nend\n',
        'scripts/Pièce.mc': 'when app run\nshow\nwait until <touching (Héros v)?>\nstart sound (pluck_001 v)\nchange [pièces v] by (1)\nhide\n',
        'scripts/Drapeau.mc': 'when app run\nwait until <touching (Héros v)?>\nsay (join (pièces) [ / 5])\n',
        'scenes/Main.scene': scene('2d', {
          stage: { backdrops: ['assets/Ciel.svg'], script: 'scripts/Scène.mc' },
          objects: [carte('Niveau', plan, { H: 0, T: 1, B: 4, P: 13, C: 15, G: 15 }, 24),
            sprite('Drapeau', { x: 216, y: -67, costumes: ['assets/Drapeau.svg'] }),
            ...pieces.map(([x, y], i) => sprite(i ? `Pièce ${i + 1}` : 'Pièce', { x, y, costumes: ['assets/Pièce.svg'], sounds: [LIB + 'sons/interface-sounds/pluck_001.ogg'], script: 'scripts/Pièce.mc' })),
            sprite('Héros', { x: -205, y: -69, costumes: ['assets/Héros.svg'], rotationStyle: 'left-right' })]
        })
      }
    };
  }
  const HAUT = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><ellipse cx="12" cy="13" rx="10" ry="8" fill="#3f6fd1"/><circle cx="12" cy="11" r="6.5" fill="#ffd9b0"/><path d="M5.5 11a6.5 6.5 0 0 1 13 0z" fill="#5a3420"/></svg>';
  const COFFRE = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="20" viewBox="0 0 24 20"><rect x="1" y="2" width="22" height="17" rx="3" fill="#a5672b" stroke="#5e3512" stroke-width="2"/><path d="M1 9h22" stroke="#5e3512" stroke-width="2"/><rect x="9.500" y="6.500" width="5" height="6" rx="1" fill="#ffcf4a" stroke="#8a5c10"/></svg>';
  const FANTOME = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="26" viewBox="0 0 24 26"><path d="M2 25V12a10 10 0 0 1 20 0v13l-4-3-3 3-3-3-3 3-3-3z" fill="#c9f2ff"/><circle cx="8.500" cy="12" r="2" fill="#20304a"/><circle cx="15.500" cy="12" r="2" fill="#20304a"/></svg>';
  function donjon() {
    const plan = ['RRRRRRRRRRRRRRRRRRRR', 'R.....R......R.....R', 'R.....R......R.....R', 'R.....R......R.....R', 'R............R.....R', 'R.....R............R', 'RRR.RRR......R.....R', 'R.....RRR..RRRRR.RRR', 'R.....R............R', 'R.....R............R', 'R..................R', 'R.....R....RR......R', 'R.....R....RR......R', 'R.....R............R', 'RRRRRRRRRRRRRRRRRRRR'];
    const sol = plan.map(l => l.replace(/./g, 'S')), P = (c, r) => [-240 + c * 24 + 12, 180 - r * 24 - 12];
    const coffres = [[2, 2], [17, 2], [2, 12], [17, 12]], torches = [[9, 1], [4, 9], [15, 9], [15, 4]];
    const lampe = (name, c, r, radius, extra) => ({ id: id(), name, kind: 'light2d', x: P(c, r)[0], y: P(c, r)[1], visible: true, color: '#ffb060', radius, intensity: 1, glow: 0.35, flicker: 0.4, follow: '', shadows: true, ...extra });
    return {
      copie: ['sons/interface-sounds/pluck_001.ogg'],
      files: {
        'assets/Tuiles.png': TUILES(), 'assets/Fond.svg': SVG.fondEspace, 'assets/Héros.svg': HAUT, 'assets/Coffre.svg': COFFRE, 'assets/Fantôme.svg': FANTOME,
        'scripts/Scène.mc': 'when app run\nset [coffres v] to (0)\n',
        'scripts/Héros.mc': 'when app run\ngo to x: (-36) y: (-12)\nforever\n    change x by ((axis [horizontal v]) * (2.4))\n    if <touching solid tiles of [Murs]?> then\n        change x by ((axis [horizontal v]) * (-2.4))\n    end\n    change y by ((axis [vertical v]) * (2.4))\n    if <touching solid tiles of [Murs]?> then\n        change y by ((axis [vertical v]) * (-2.4))\n    end\nend\n'.replace(/\(axis \[horizontal v\]\)/g, '(sensx)').replace(/\(axis \[vertical v\]\)/g, '(sensy)').replace('forever\n', 'forever\n    set [sensx v] to (0)\n    set [sensy v] to (0)\n    if <key (right arrow v) pressed?> then\n        set [sensx v] to (1)\n    end\n    if <key (left arrow v) pressed?> then\n        set [sensx v] to (-1)\n    end\n    if <key (up arrow v) pressed?> then\n        set [sensy v] to (1)\n    end\n    if <key (down arrow v) pressed?> then\n        set [sensy v] to (-1)\n    end\n') + '\nwhen I receive [attrapé v]\ngo to x: (-36) y: (-12)\n',
        'scripts/Coffre.mc': 'when app run\nshow\nwait until <touching (Héros v)?>\nstart sound (pluck_001 v)\nchange [coffres v] by (1)\nsay (join (coffres) [ / 4]) for (1) seconds\nhide\n',
        'scripts/Fantôme.mc': 'when app run\nforever\n    point towards (Héros v)\n    move (0.9) steps\n    if <touching (Héros v)?> then\n        broadcast [attrapé v]\n        go to x: (180) y: (130)\n        wait (1) seconds\n    end\nend\n',
        'scenes/Main.scene': scene('2d', {
          stage: { backdrops: ['assets/Fond.svg'], script: 'scripts/Scène.mc', lighting: { enabled: true, ambient: '#1c2340', darkness: 0.82 } },
          objects: [carte('Sol', sol, { S: 11 }, 24, { solid: [], shadows: false }), carte('Murs', plan, { R: 2 }, 24),
            ...coffres.map(([c, r], i) => sprite(i ? `Coffre ${i + 1}` : 'Coffre', { x: P(c, r)[0], y: P(c, r)[1], costumes: ['assets/Coffre.svg'], sounds: [LIB + 'sons/interface-sounds/pluck_001.ogg'], script: 'scripts/Coffre.mc' })),
            sprite('Fantôme', { x: 180, y: 130, size: 100, costumes: ['assets/Fantôme.svg'], rotationStyle: "don't rotate" }),
            sprite('Héros', { x: -36, y: -12, size: 85, costumes: ['assets/Héros.svg'], rotationStyle: "don't rotate" }),
            ...torches.map(([c, r], i) => lampe(`Torche ${i + 1}`, c, r, 120)), lampe('Lanterne', 8, 7, 105, { follow: 'Héros', color: '#ffe2b0', flicker: 0.12 })]
        })
      }
    };
  }

  return { karts, aventure, fps, qualite, plateforme, donjon };
};
const KART_VIRAGE = 90; // le modèle du virage relie l’ouest au nord : un quart de tour pour relier l’ouest au sud

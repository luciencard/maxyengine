// Écrit les projets d'exemple du pack « Projets réalistes » : tools/packs/projets/<nom>/{projet.json, fichiers/}
// Les modèles, matières et ciels (Poly Haven, CC0) sont ajoutés par packs.py d'après projet.json.
'use strict';
const fs = require('fs'), path = require('path'), T = require('../../templates.js');
const OUT = path.join(__dirname, 'projets');
let n = 0; const id = () => 'p' + (++n).toString(36).padStart(4, '0');
const r2 = v => Math.round(v * 1000) / 1000;

function project(slug, name, description, env, make) {
  n = 0;
  const use = { matieres: {}, modeles: {}, ciels: {} }, objects = [], count = {};
  const push = (kind, label, extra) => { const k = count[label] = (count[label] || 0) + 1; const o = { id: id(), name: k > 1 ? `${label} ${k}` : label, kind, parent: null, active: true, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], script: '', collider: true, rigidbody: { enabled: false, gravity: 1, bounce: 0 }, ...extra }; objects.push(o); return o; };
  const mat = (m, tile, more = {}) => { use.matieres[m] = '2k'; const d = `assets/matieres/${m}/`; return { color: '#ffffff', texture: d + 'couleur.jpg', normalMap: d + 'relief.jpg', roughnessMap: d + 'rugosite.jpg', tile, opacity: 1, metalness: 0, roughness: 1, castShadow: true, receiveShadow: true, ...more }; };
  make({
    box: (label, pos, scale, m, tile, more) => push('cube', label, { position: pos, scale, mesh: m ? mat(m, tile, more) : { color: '#ffffff', texture: '', opacity: 1, metalness: 0, roughness: 0.8, castShadow: true, receiveShadow: true, ...more } }),
    plane: (label, pos, scale, m, tile, more) => push('plane', label, { position: pos, scale, collider: false, mesh: mat(m, tile, more) }),
    model: (label, slug2, pos, rotY = 0, s = 1, more = {}) => { use.modeles[slug2] = more.res || '1k'; const { res, ...rest } = more; return push('model', label, { model: `assets/modeles/${slug2}.glb`, position: pos.map(r2), rotation: [0, r2(rotY), 0], scale: Array.isArray(s) ? s : [s, s, s], ...rest }); },
    light: (label, pos, light) => push('light', label, { position: pos, collider: false, light: { type: 'point', color: '#ffd9a8', intensity: 6, range: 7, shadows: false, ...light } }),
    add: push
  });
  use.ciels[env.sky] = env.res || '2k';
  push('capsule', 'Joueur', { position: env.start, rotation: [0, env.look, 0], scale: [0.5, 0.85, 0.5], script: 'scripts/Joueur.mc', rigidbody: { enabled: true, gravity: 1, bounce: 0 }, mesh: { color: '#ffffff', texture: '', opacity: 0, metalness: 0, roughness: 1, castShadow: false, receiveShadow: false } });
  push('camera', 'Caméra', { position: env.camera, rotation: env.cameraRot, collider: false, camera: { fov: env.fov || 60, main: true } });
  const move = T.build('3d', 'monde').files['scripts/Joueur.mc'].split('\n').filter(l => !/terrain height/.test(l)).join('\n').replace('eye height (1.6)', 'eye height (0.75)').replace('(0.09)', '(0.05)').replace('(0.07)', '(0.04)').replace('(5.5)', '(4)');
  const dir = path.join(OUT, slug, 'fichiers'); fs.rmSync(dir, { recursive: true, force: true });
  const write = (rel, s) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof s === 'string' ? s : JSON.stringify(s, null, 1)); };
  write('project.maxycode', { format: 'scratchcode', version: 2, engine: '2.36', name, type: '3d', template: slug, mainScene: 'scenes/Main.scene', settings: { title: name } });
  write('scenes/Main.scene', { format: 'scratchcode-scene', version: 1, type: '3d', environment: { skyTop: '#5d9fe8', skyBottom: '#dcecfb', ambient: 0.4, sun: { color: '#fff6e5', intensity: env.sun ?? 1.6, direction: [-0.6, -1, -0.4], shadows: true }, fog: { enabled: false, color: '#dcecfb', near: 40, far: 160, ...env.fog }, gravity: 9.81, hdri: `assets/ciels/${env.sky}.hdr`, hdriIntensity: env.power ?? 1, hdriRotation: env.rotation || 0, hdriBlur: env.blur || 0 }, worldScript: 'scripts/Monde.mc', objects });
  write('scripts/Joueur.mc', move);
  write('scripts/Monde.mc', 'when app run\nshow message [Clique pour regarder autour de toi. ZQSD ou flèches : marcher, espace : sauter.]\nwait (6) seconds\nhide message\n\nwhen stage clicked\nlock mouse pointer\n');
  write('MAXYCODE.md', T.guide('3d')); write('CLAUDE.md', T.assistant());
  fs.writeFileSync(path.join(OUT, slug, 'projet.json'), JSON.stringify({ name, description, contenus: use }, null, 1));
  console.log(slug, objects.length, 'objets');
}
let seed = 5; const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);

project('salon', 'Salon', 'Une pièce à vivre avec parquet, canapé, plantes et soleil par la baie vitrée.', { sky: 'park_bench', rotation: 298, power: 1.5, sun: 2.8, start: [2.9, 0.95, 2.1], look: 232, camera: [3.3, 1.55, 2.5], cameraRot: [-6, 52, 0], fov: 62 }, s => {
  s.box('Parquet', [0, -0.05, 0], [8, 0.1, 6], 'laminate_floor_02', 2.2);
  s.box('Plafond', [0, 2.95, 0], [8, 0.1, 6], null, 0, { color: '#f4f1ea', roughness: 0.95 }); s.box('Toit', [0, 3.32, 0], [9, 0.76, 7], null, 0, { color: '#8a8580' }); s.box('Façade de droite', [4.35, 1.45, 0], [0.5, 2.9, 7], 'beige_wall_001', 2); s.box('Façade avant', [0, 1.45, 3.35], [9, 2.9, 0.5], 'beige_wall_001', 2); s.box('Façade du fond', [0, 1.45, -3.35], [9, 2.9, 0.5], 'beige_wall_001', 2);
  s.box('Mur du fond', [0, 1.45, -3.05], [8.2, 2.9, 0.1], 'beige_wall_001', 2);
  s.box('Mur de droite', [4.05, 1.45, 0], [0.1, 2.9, 6], 'beige_wall_001', 2);
  s.box('Mur avant', [0, 1.45, 3.05], [8.2, 2.9, 0.1], 'beige_wall_001', 2);
  // Baie vitrée à gauche : allège, linteau, montants
  s.box('Allège', [-4.05, 0.2, 0], [0.1, 0.4, 6], 'beige_wall_001', 2); s.box('Linteau', [-4.05, 2.7, 0], [0.1, 0.5, 6], 'beige_wall_001', 2);
  for (const z of [-2.8, 2.8]) s.box('Pan de mur', [-4.05, 1.45, z], [0.1, 2.1, 0.4], 'beige_wall_001', 2);
  for (const z of [-2.6, -1.3, 0, 1.3, 2.6]) s.box('Montant', [-4.02, 1.42, z], [0.06, 2.06, 0.05], null, 0, { color: '#24262a', roughness: 0.5, metalness: 0.6 });
  for (const y of [0.42, 2.44]) s.box('Traverse', [-4.02, y, 0], [0.07, 0.05, 5.25], null, 0, { color: '#24262a', roughness: 0.5, metalness: 0.6 });
  for (const [p, sc] of [[[0, 0.05, -2.985], [8, 0.1, 0.03]], [[3.985, 0.05, 0], [0.03, 0.1, 6]]]) s.box('Plinthe', p, sc, null, 0, { color: '#efece6', roughness: 0.6 });
  s.box('Tapis', [-0.6, 0.012, -0.55], [3.2, 0.024, 2.2], 'poly_wool_herringbone', 0.9);
  s.model('Canapé', 'sofa_03', [-0.6, 0.02, -2.1], 0); s.model('Fauteuil', 'mid_century_lounge_chair', [1.75, 0.02, -0.9], -62);
  s.model('Table basse', 'coffee_table_round_01', [-0.6, 0.02, -0.5], 0); s.model('Vase', 'ceramic_vase_02', [-0.75, 0.49, -0.45], 0); s.model('Livres', 'book_encyclopedia_set_01', [2.95, 0.68, -2.72], 0);
  s.model('Plante', 'potted_plant_01', [-3.3, 0, -2.4], 20); s.model('Petite plante', 'potted_plant_02', [3.45, 0, -0.4], 0); s.model('Buffet', 'modern_wooden_cabinet', [2.6, 0, -2.68], 0);
  s.model('Cadre', 'fancy_picture_frame_01', [-0.95, 1.72, -2.985], 0, 1.3); s.model('Petit cadre', 'hanging_picture_frame_02', [0.2, 1.7, -2.985], 0, 0.9); s.model('Buste', 'marble_bust_01', [2.1, 0.68, -2.66], 15); s.model('Suspension', 'modern_ceiling_lamp_01', [-0.6, 1.9, -0.5], 0);
  s.light('Lampe', [-0.6, 1.95, -0.5], { intensity: 2.5, range: 6, shadows: true }); s.light('Lumière renvoyée par le sol', [-1.6, 0.35, 0.6], { color: '#ffe6c8', intensity: 7, range: 12 }); s.light('Lumière renvoyée par le mur', [2.6, 1.3, 1.2], { color: '#ffe2c0', intensity: 4, range: 10 });
});

project('ruelle', 'Ruelle', 'Une ruelle de briques en fin de journée : voiture bâchée, barils, climatiseurs, escalier de secours.', { sky: 'table_mountain_1_puresky', rotation: 339, power: 1.3, sun: 2.6, start: [0.4, 1, 8], look: 180, camera: [0.9, 1.6, 8.6], cameraRot: [-1, 4, 0], fov: 58, fog: { enabled: true, color: '#c9a58a', near: 18, far: 70 } }, s => {
  s.box('Chaussée', [0, -0.1, -8], [5, 0.2, 44], 'asphalt_02', 3);
  for (const x of [-3.1, 3.1]) s.box('Trottoir', [x, -0.02, -8], [1.4, 0.3, 44], 'concrete_pavement_02', 1.8);
  s.box('Immeuble de briques', [-5.8, 4.5, -8], [4, 9.4, 44], 'factory_brick', 2.4); s.box('Immeuble enduit', [5.8, 4, -13], [4, 8.4, 22], 'damaged_plaster', 2.6); s.box('Atelier', [5.8, 3, 5.5], [4, 6.4, 14.6], 'red_brick_03', 2); s.box('Mur du bout', [0, 3.5, -30.3], [10, 7.4, 0.6], 'plastered_stone_wall', 3);
  s.model('Voiture bâchée', 'covered_car', [1.35, 0, -2.6], 0); s.model('Baril rouillé', 'Barrel_01', [-3.2, 0.13, 1.6], 30); s.model('Baril bleu', 'Barrel_02', [-2.75, 0.13, 0.95], 80); s.model('Baril', 'barrel_03', [-3.3, 0.13, 0.5], 10);
  s.model('Poubelles', 'metal_trash_can', [3.2, 0.13, 3.4], -90); s.model('Coffret', 'utility_box_02', [-3.45, 0.13, -2.2], 90); s.model('Coffret gris', 'utility_box_01', [-3.45, 0.13, -3.4], 90);
  s.model('Caisse', 'wooden_crate_02', [-3.1, 0.13, 4.2], 80); s.model('Petite caisse', 'wooden_crate_01', [-3.1, 0.63, 4.25], 96); s.model('Carton', 'cardboard_box_01', [-2.7, 0.13, 3.2], 20); s.model('Carton ouvert', 'cardboard_box_01', [3.0, 0.13, 5.2], -50);
  s.model('Pneu', 'old_tyre', [2.9, 0.43, 1.5], 70); s.model('Borne incendie', 'fire_hydrant', [-2.75, 0.13, -6], 90); s.model('Plaque d\'égout', 'water_manhole_cover', [-0.6, 0.02, 2.8], 10);
  s.model('Climatiseur', 'exterior_aircon_unit', [-3.6, 3.1, -1], 90); s.model('Climatiseur', 'exterior_aircon_unit', [3.6, 2.9, -6.4], -90); s.model('Rideau métallique', 'rollershutter_window_01', [-3.75, 1.2, -9.5], 90); s.model('Rideau métallique', 'rollershutter_window_02', [3.72, 1.1, 6.6], -90);
  s.model('Escalier de secours', 'modular_fire_escape', [3.7, 3.78, -12], -90); s.model('Lampadaire', 'street_lamp_01', [-2.6, 0.13, -12], 90); s.model('Caméra de surveillance', 'security_camera_01', [-3.65, 3.2, 4], 90); s.model('Barrière', 'concrete_road_barrier', [0.2, 0, -20], 8); s.model('Barrière', 'concrete_road_barrier', [-1.5, 0, -20.4], -4);
  s.light('Lumière du lampadaire', [-2.0, 3.6, -12], { color: '#ffc98a', intensity: 14, range: 12 }); s.light('Lueur de l\'atelier', [3.1, 2.4, 6.6], { color: '#ffb066', intensity: 4, range: 6 });
});

project('canyon', 'Canyon', 'Un passage entre des falaises scannées, au soleil de fin d\'après-midi. Rochers, plantes grasses et arbres carquois.', { sky: 'lonely_road_afternoon', rotation: 0, power: 1, sun: 3, start: [0.6, 1, 13], look: 180, camera: [0.8, 1.6, 13.6], cameraRot: [2, 4, 0], fov: 58, fog: { enabled: true, color: '#c8ab8c', near: 25, far: 150 } }, s => {
  s.box('Sol', [0, -0.1, 0], [160, 0.2, 160], 'rocky_trail', 3, { color: '#ffd9ae' });
  const cliff = (slug, x, z, rot, k, y = -0.6) => s.model('Falaise', slug, [x, y, z], rot, k);
  cliff('namaqualand_cliff_02', -13, -2, 70, 1.25); cliff('namaqualand_cliff_02', 13.5, -9, -80, 1.35); cliff('namaqualand_cliff_01', -11, -19, 40, 1.7); cliff('namaqualand_cliff_01', 12, 8, -110, 1.3); cliff('namaqualand_cliff_02', 3, -36, 8, 2); cliff('namaqualand_cliff_01', -14, 13, 100, 1.4); cliff('namaqualand_cliff_02', -24, -32, 30, 2.1);
  s.model('Gros rocher', 'namaqualand_boulder_03', [-3.4, -0.1, 4.2], 30, 1.3); s.model('Rocher', 'namaqualand_boulder_02', [3.8, -0.05, 6], 120, 1.1); s.model('Rocher', 'namaqualand_boulder_04', [4.9, -0.1, -2.5], 200, 1.4); s.model('Rocher', 'namaqualand_boulder_05', [-2.2, 0, 8.2], 75, 1); s.model('Rocher', 'namaqualand_boulder_06', [1.9, 0, 8.9], 10, 0.8); s.model('Rocher', 'namaqualand_boulder_02', [-5, 0, -8], 250, 1.8); s.model('Rocher', 'boulder_01', [1.2, -0.05, -9], 160, 1.5); s.model('Rocher', 'namaqualand_boulder_03', [6.2, -0.2, -16], 310, 2);
  s.model('Tronc mort', 'dead_quiver_trunk', [-1.9, 0.22, 5.9], 0, 1.2, { rotation: [0, 35, 88] }); s.model('Arbre carquois', 'quiver_tree_02', [-5.2, 0, 1], 0, 1.9); s.model('Arbre carquois', 'quiver_tree_01', [5.8, 0, 2.6], 140, 1.4);
  for (let i = 0; i < 16; i++) s.model('Pierres', i % 2 ? 'namaqualand_stones_01' : 'namaqualand_rocks_01', [rnd(-6, 6), 0, rnd(-16, 11)], rnd(0, 360), rnd(1, 2), { collider: false });
  for (let i = 0; i < 5; i++) { const x = rnd(1.6, 7) * (i % 2 ? 1 : -1); s.model('Buisson', 'cheiridopsis_succulent', [x, 0, rnd(-18, 10)], rnd(0, 360), rnd(0.5, 0.9), { collider: false }); }
});

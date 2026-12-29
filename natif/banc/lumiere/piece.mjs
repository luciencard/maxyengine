// La pièce témoin pour mesurer l'éclairage : quatre murs, une fenêtre, un mur rouge et un mur vert dont la couleur doit déteindre sur le reste.
//   node natif/banc/lumiere/piece.mjs     écrit piece.json (Blender, Godot) et le projet MaxyEngine dans projet/
// Repère de MaxyEngine : Y vers le haut. Tout est mat, pour comparer la lumière et pas les reflets.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url)), BLANC = '#d0d0d0', ROUGE = '#c03028', VERT = '#30a040', B = (nom, x, y, z, l, h, p, couleur = BLANC, ry = 0) => ({ nom, forme: 'cube', position: [x, y, z], taille: [l, h, p], couleur, ry });
const objets = [
  B('Sol', 0, -0.1, 0, 8.4, 0.2, 8.4), B('Plafond', 0, 3.7, 0, 8.4, 0.2, 8.4), B('Fond', 0, 1.8, -4.1, 8.4, 3.6, 0.2), B('Devant', 0, 1.8, 4.1, 8.4, 3.6, 0.2), B('Gauche', -4.1, 1.8, 0, 0.2, 3.6, 8, ROUGE),
  B('Droite bas', 4.1, 0.5, 0, 0.2, 1, 8, VERT), B('Droite haut', 4.1, 3.4, 0, 0.2, 0.4, 8, VERT), B('Droite avant', 4.1, 2.1, 2.75, 0.2, 2.2, 2.5, VERT), B('Droite arrière', 4.1, 2.1, -3.25, 0.2, 2.2, 1.5, VERT),
  B('Grande boîte', -1.5, 1, -1.8, 1.4, 2, 1.4, BLANC, 20), B('Petite boîte', 1.1, 0.45, -0.9, 0.9, 0.9, 0.9, BLANC, -15), { nom: 'Boule', forme: 'sphere', position: [-0.2, 0.45, 0.6], taille: [0.9, 0.9, 0.9], couleur: BLANC, ry: 0 },
];
const piece = { camera: { position: [0, 1.7, 3.7], rotation: [-6, 0, 0], fov: 65 }, soleil: { direction: [-1, -0.8, -0.25], couleur: '#fff6e5', irradiance: 8 }, ciel: '#8fb4e0', objets };
fs.writeFileSync(path.join(ICI, 'piece.json'), JSON.stringify(piece, null, 1) + '\n');
const o = (id, kind, plus) => ({ id, name: id, kind, active: true, parent: null, script: '', collider: false, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], ...plus });
const scene = { format: 'scratchcode-scene', version: 1, type: '3d', environment: { skyTop: piece.ciel, skyBottom: piece.ciel, ambient: 0.55, sun: { color: piece.soleil.couleur, intensity: piece.soleil.irradiance / 2.5, direction: piece.soleil.direction, shadows: true } },
  objects: [o('Caméra', 'camera', { position: piece.camera.position, rotation: piece.camera.rotation, camera: { fov: piece.camera.fov, main: true } }), ...objets.map(x => o(x.nom, x.forme, { position: x.position, rotation: [0, x.ry, 0], scale: x.taille, mesh: { color: x.couleur, roughness: 1, metalness: 0, castShadow: true, receiveShadow: true } }))] };
fs.mkdirSync(path.join(ICI, 'projet', 'scenes'), { recursive: true });
fs.writeFileSync(path.join(ICI, 'projet', 'project.maxycode'), JSON.stringify({ format: 'scratchcode', version: 2, name: 'Pièce témoin', type: '3d', mainScene: 'scenes/Main.scene' }, null, 1) + '\n');
fs.writeFileSync(path.join(ICI, 'projet', 'scenes', 'Main.scene'), JSON.stringify(scene, null, 1) + '\n'); console.log(`${objets.length} objets`);
